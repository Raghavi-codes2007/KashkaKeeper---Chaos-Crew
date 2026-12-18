"""Staff allocation, workload tracking, assignment lifecycle, and SLA metrics."""

from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException, status

from backend.core.security import get_current_user, require_roles, validate_uuid
from backend.database import get_db_cursor
from backend.models.schemas import StaffAssignRequest, StaffAssignmentStatusUpdate
from backend.routers.maintenance import sync_classroom_maintenance_status
from backend.services.notification_service import emit_notification

router = APIRouter(prefix="/staff", tags=["Staff Allocation"])


@router.get("/workload")
def get_staff_workload(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    """Return staff & maintenance members with live open/in-progress/resolved counts and SLA."""
    with get_db_cursor(commit=False) as cur:
        cur.execute(
            """
            SELECT
                u.id::text,
                u.name,
                u.email,
                u.role,
                u.department,
                COUNT(m.id) FILTER (WHERE m.status = 'Open')::int AS open_count,
                COUNT(m.id) FILTER (WHERE m.status = 'In Progress')::int AS in_progress_count,
                COUNT(m.id) FILTER (WHERE m.status = 'Resolved')::int AS resolved_count,
                COUNT(m.id) FILTER (WHERE m.status != 'Resolved')::int AS active_load,
                COALESCE(
                    ROUND(
                        AVG(EXTRACT(EPOCH FROM (m.updated_at - m.created_at)) / 3600.0)
                        FILTER (WHERE m.status = 'Resolved')::numeric,
                        1
                    ),
                    0
                )::float AS avg_resolution_hours
            FROM users_roles u
            LEFT JOIN maintenance_issues m ON m.assigned_staff_id = u.id
            WHERE u.role IN ('Maintenance', 'Staff', 'Admin')
            GROUP BY u.id, u.name, u.email, u.role, u.department
            ORDER BY active_load DESC, u.name ASC
            """
        )
        staff_list = [dict(r) for r in cur.fetchall()]

        cur.execute(
            """
            SELECT
                sa.id::text,
                sa.staff_id::text,
                sa.issue_id::text,
                sa.assigned_by::text,
                sa.notes,
                sa.status,
                sa.assigned_at,
                stf.name AS staff_name,
                stf.role AS staff_role,
                ab.name AS assigned_by_name,
                m.title AS issue_title,
                m.priority AS issue_priority,
                m.status AS issue_status,
                c.building,
                c.room_number
            FROM staff_assignments sa
            JOIN users_roles stf ON stf.id = sa.staff_id
            JOIN users_roles ab ON ab.id = sa.assigned_by
            JOIN maintenance_issues m ON m.id = sa.issue_id
            JOIN buildings_floors_classrooms c ON c.id = m.classroom_id
            ORDER BY sa.assigned_at DESC
            LIMIT 40
            """
        )
        assignments = []
        for r in cur.fetchall():
            item = dict(r)
            item["assigned_at"] = item["assigned_at"].isoformat()
            assignments.append(item)

    return {"staff": staff_list, "assignments": assignments}


@router.post("/assign", status_code=status.HTTP_201_CREATED)
def assign_staff_to_issue(
    payload: StaffAssignRequest,
    current_user: Dict[str, Any] = Depends(require_roles("Admin", "Staff", "Maintenance")),
) -> Dict[str, Any]:
    """Assign or reassign a staff member to a maintenance issue."""
    issue_id = validate_uuid(payload.issue_id, "issue_id")
    staff_id = validate_uuid(payload.staff_id, "staff_id")
    with get_db_cursor(commit=True) as cur:
        cur.execute(
            """
            SELECT id::text, name, role FROM users_roles
            WHERE id = %s::uuid AND role IN ('Maintenance', 'Staff', 'Admin')
            """,
            (staff_id,),
        )
        staff_user = cur.fetchone()
        if not staff_user:
            raise HTTPException(
                status_code=404,
                detail="Selected staff member not found or does not hold a Maintenance/Staff/Admin role.",
            )

        cur.execute(
            """
            SELECT m.id::text, m.title, m.reported_by::text, m.status, c.building, c.room_number
            FROM maintenance_issues m
            JOIN buildings_floors_classrooms c ON c.id = m.classroom_id
            WHERE m.id = %s::uuid
            """,
            (issue_id,),
        )
        issue = cur.fetchone()
        if not issue:
            raise HTTPException(status_code=404, detail="Maintenance issue not found.")

        cur.execute(
            """
            UPDATE staff_assignments
            SET status = 'Reassigned'
            WHERE issue_id = %s::uuid AND status IN ('Assigned', 'In Progress')
            """,
            (issue_id,),
        )

        cur.execute(
            """
            INSERT INTO staff_assignments (staff_id, issue_id, assigned_by, notes, status)
            VALUES (%s::uuid, %s::uuid, %s::uuid, %s, 'Assigned')
            RETURNING id::text, staff_id::text, issue_id::text, assigned_by::text, notes, status, assigned_at
            """,
            (staff_id, issue_id, current_user["id"], payload.notes.strip()),
        )
        assignment = dict(cur.fetchone())

        next_issue_status = "In Progress" if issue["status"] == "Open" else issue["status"]
        cur.execute(
            """
            UPDATE maintenance_issues
            SET assigned_staff_id = %s::uuid, status = %s, updated_at = NOW()
            WHERE id = %s::uuid
            """,
            (staff_id, next_issue_status, issue_id),
        )

    assignment["assigned_at"] = assignment["assigned_at"].isoformat()

    emit_notification(
        user_id=staff_id,
        notif_type="staff_assigned",
        title="Maintenance Task Assigned",
        message=f"Assigned '{issue['title']}' in {issue['building']} {issue['room_number']}.",
        related_id=issue_id,
    )
    if issue["reported_by"] != current_user["id"]:
        emit_notification(
            user_id=issue["reported_by"],
            notif_type="maintenance_assigned",
            title="Technician Assigned to Your Issue",
            message=f"{staff_user['name']} is now handling '{issue['title']}' ({issue['building']} {issue['room_number']}).",
            related_id=issue_id,
        )

    return {"assignment": assignment}


@router.patch("/assignments/{assignment_id}")
def update_assignment_status(
    assignment_id: str,
    payload: StaffAssignmentStatusUpdate,
    current_user: Dict[str, Any] = Depends(require_roles("Admin", "Staff", "Maintenance")),
) -> Dict[str, Any]:
    """Update assignment progress and synchronize linked maintenance issue status."""
    assignment_id = validate_uuid(assignment_id, "assignment_id")
    with get_db_cursor(commit=True) as cur:
        cur.execute(
            """
            SELECT sa.id::text, sa.issue_id::text, sa.staff_id::text, sa.notes,
                   m.classroom_id::text, m.reported_by::text, m.title AS issue_title,
                   m.status AS issue_status, c.building, c.room_number
            FROM staff_assignments sa
            JOIN maintenance_issues m ON m.id = sa.issue_id
            JOIN buildings_floors_classrooms c ON c.id = m.classroom_id
            WHERE sa.id = %s::uuid
            """,
            (assignment_id,),
        )
        existing = cur.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Staff assignment not found.")

        new_notes = payload.notes.strip() if payload.notes is not None else existing["notes"]
        cur.execute(
            """
            UPDATE staff_assignments
            SET status = %s, notes = %s
            WHERE id = %s::uuid
            RETURNING id::text, staff_id::text, issue_id::text, assigned_by::text, notes, status, assigned_at
            """,
            (payload.status, new_notes, assignment_id),
        )
        updated = dict(cur.fetchone())

        mapped_issue_status = {
            "Assigned": "Open",
            "In Progress": "In Progress",
            "Completed": "Resolved",
        }.get(payload.status)
        if mapped_issue_status:
            cur.execute(
                "UPDATE maintenance_issues SET status = %s, updated_at = NOW() WHERE id = %s::uuid",
                (mapped_issue_status, existing["issue_id"]),
            )
            if mapped_issue_status == "Resolved":
                sync_classroom_maintenance_status(cur, existing["classroom_id"])

    updated["assigned_at"] = updated["assigned_at"].isoformat()
    if mapped_issue_status and mapped_issue_status != existing["issue_status"]:
        emit_notification(
            user_id=existing["reported_by"],
            notif_type="maintenance_status",
            title=f"Issue Marked {mapped_issue_status}",
            message=(
                f"{existing['building']} {existing['room_number']} — "
                f"'{existing['issue_title']}' is now {mapped_issue_status}."
            ),
            related_id=existing["issue_id"],
        )
    return {"assignment": updated}
