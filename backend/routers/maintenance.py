"""Maintenance issues module with Image Storage Service integration and notifications."""

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status

from backend.core.security import get_current_user, require_roles, validate_uuid
from backend.database import get_db_cursor
from backend.models.schemas import MaintenanceCreate, MaintenanceUpdate
from backend.services.image_storage import upload_maintenance_image
from backend.services.notification_service import emit_notification, emit_notification_to_roles

router = APIRouter(prefix="/maintenance", tags=["Maintenance"])


def sync_classroom_maintenance_status(cur, classroom_id: str) -> None:
    """Restore classroom status to Available when no unresolved Critical issue remains."""
    cur.execute(
        """
        SELECT COUNT(*)::int AS active_critical
        FROM maintenance_issues
        WHERE classroom_id = %s::uuid AND status != 'Resolved' AND priority = 'Critical'
        """,
        (classroom_id,),
    )
    if cur.fetchone()["active_critical"] == 0:
        cur.execute(
            """
            UPDATE buildings_floors_classrooms
            SET status = 'Available'
            WHERE id = %s::uuid AND status = 'Maintenance'
            """,
            (classroom_id,),
        )


@router.post("/upload-image")
async def upload_issue_photo(
    file: UploadFile = File(...),
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Validate and store a maintenance photo in Persistent Image Storage."""
    image_url = await upload_maintenance_image(file=file, reporter_id=current_user["id"])
    return {"image_url": image_url}


@router.get("")
def list_issues(
    issue_status: Optional[str] = Query(default=None, alias="status"),
    priority: Optional[str] = Query(default=None),
    classroom_id: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """List maintenance issues with filtering by status, priority, classroom, and text."""
    clauses: List[str] = []
    params: List[Any] = []

    if issue_status:
        clauses.append("m.status = %s")
        params.append(issue_status)
    if priority:
        clauses.append("m.priority = %s")
        params.append(priority)
    if classroom_id:
        classroom_id = validate_uuid(classroom_id, "classroom_id")
        clauses.append("m.classroom_id = %s::uuid")
        params.append(classroom_id)
    if search:
        clauses.append("(m.title ILIKE %s OR m.description ILIKE %s OR c.room_number ILIKE %s OR c.building ILIKE %s)")
        like = f"%{search.strip()}%"
        params.extend([like, like, like, like])

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with get_db_cursor(commit=False) as cur:
        cur.execute(
            f"""
            SELECT m.id::text, m.classroom_id::text, m.reported_by::text,
                   m.assigned_staff_id::text, m.title, m.description,
                   m.priority, m.status, m.image_url, m.created_at, m.updated_at,
                   c.building, c.floor, c.room_number, c.name AS classroom_name,
                   rep.name AS reporter_name, rep.role AS reporter_role,
                   stf.name AS assigned_staff_name
            FROM maintenance_issues m
            JOIN buildings_floors_classrooms c ON c.id = m.classroom_id
            JOIN users_roles rep ON rep.id = m.reported_by
            LEFT JOIN users_roles stf ON stf.id = m.assigned_staff_id
            {where_sql}
            ORDER BY
                CASE m.status WHEN 'Open' THEN 1 WHEN 'In Progress' THEN 2 ELSE 3 END,
                CASE m.priority WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END,
                m.created_at DESC
            """,
            tuple(params),
        )
        rows = []
        for r in cur.fetchall():
            item = dict(r)
            item["created_at"] = item["created_at"].isoformat()
            item["updated_at"] = item["updated_at"].isoformat()
            rows.append(item)

    return {"issues": rows}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_issue(
    payload: MaintenanceCreate,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Report a new classroom maintenance issue and notify Maintenance/Admin staff."""
    classroom_id = validate_uuid(payload.classroom_id, "classroom_id")
    with get_db_cursor(commit=True) as cur:
        cur.execute(
            "SELECT id::text, building, room_number, name FROM buildings_floors_classrooms WHERE id = %s::uuid",
            (classroom_id,),
        )
        room = cur.fetchone()
        if not room:
            raise HTTPException(status_code=404, detail="Classroom not found.")

        cur.execute(
            """
            INSERT INTO maintenance_issues (classroom_id, reported_by, title, description, priority, status, image_url)
            VALUES (%s::uuid, %s::uuid, %s, %s, %s, 'Open', %s)
            RETURNING id::text, classroom_id::text, reported_by::text, assigned_staff_id::text,
                      title, description, priority, status, image_url, created_at, updated_at
            """,
            (
                classroom_id,
                current_user["id"],
                payload.title.strip(),
                payload.description.strip(),
                payload.priority,
                payload.image_url,
            ),
        )
        issue = dict(cur.fetchone())

        if payload.priority == "Critical":
            cur.execute(
                "UPDATE buildings_floors_classrooms SET status = 'Maintenance' WHERE id = %s::uuid",
                (classroom_id,),
            )

    issue["created_at"] = issue["created_at"].isoformat()
    issue["updated_at"] = issue["updated_at"].isoformat()
    issue["building"] = room["building"]
    issue["room_number"] = room["room_number"]
    issue["classroom_name"] = room["name"]

    emit_notification_to_roles(
        roles=["Maintenance", "Staff", "Admin"],
        notif_type="maintenance_reported",
        title=f"{payload.priority} Maintenance Issue Reported",
        message=f"{room['building']} {room['room_number']}: {issue['title']} (by {current_user['name']}).",
        related_id=issue["id"],
        exclude_user_id=current_user["id"],
    )

    return {"issue": issue}


@router.patch("/{issue_id}")
def update_issue(
    issue_id: str,
    payload: MaintenanceUpdate,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Update issue details, priority, resolution status, or assigned staff."""
    issue_id = validate_uuid(issue_id, "issue_id")
    data = payload.model_dump(exclude_unset=True)
    if not data:
        raise HTTPException(status_code=400, detail="No update fields supplied.")

    non_nullable = {"title", "description", "priority", "status"}
    null_fields = [col for col in non_nullable if col in data and data[col] is None]
    if null_fields:
        raise HTTPException(
            status_code=400,
            detail=f"Null value not permitted for: {', '.join(sorted(null_fields))}.",
        )

    if "assigned_staff_id" in data:
        if data["assigned_staff_id"] == "" or data["assigned_staff_id"] is None:
            data["assigned_staff_id"] = None
        else:
            data["assigned_staff_id"] = validate_uuid(data["assigned_staff_id"], "assigned_staff_id")

    with get_db_cursor(commit=True) as cur:
        cur.execute(
            """
            SELECT m.id::text, m.classroom_id::text, m.reported_by::text, m.assigned_staff_id::text,
                   m.title, m.priority, m.status, c.building, c.room_number
            FROM maintenance_issues m
            JOIN buildings_floors_classrooms c ON c.id = m.classroom_id
            WHERE m.id = %s::uuid
            """,
            (issue_id,),
        )
        existing = cur.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Maintenance issue not found.")

        is_staff_or_admin = current_user["role"] in ("Admin", "Staff", "Maintenance")
        if not is_staff_or_admin and existing["reported_by"] != current_user["id"]:
            raise HTTPException(status_code=403, detail="Not permitted to update this issue.")

        if ("status" in data or "assigned_staff_id" in data) and not is_staff_or_admin:
            raise HTTPException(
                status_code=403,
                detail="Only Maintenance, Staff, or Admin users can assign staff or change resolution status.",
            )

        if data.get("assigned_staff_id"):
            cur.execute(
                "SELECT id FROM users_roles WHERE id = %s::uuid AND role IN ('Maintenance', 'Staff', 'Admin')",
                (data["assigned_staff_id"],),
            )
            if not cur.fetchone():
                raise HTTPException(
                    status_code=404,
                    detail="Assigned staff member not found or does not hold a Maintenance/Staff/Admin role.",
                )

        set_clauses = []
        params: List[Any] = []
        for col, val in data.items():
            if col == "assigned_staff_id":
                set_clauses.append("assigned_staff_id = %s::uuid")
                params.append(val)
            else:
                set_clauses.append(f"{col} = %s")
                params.append(val.strip() if isinstance(val, str) else val)

        set_clauses.append("updated_at = NOW()")
        params.append(issue_id)

        cur.execute(
            f"""
            UPDATE maintenance_issues
            SET {', '.join(set_clauses)}
            WHERE id = %s::uuid
            RETURNING id::text, classroom_id::text, reported_by::text, assigned_staff_id::text,
                      title, description, priority, status, image_url, created_at, updated_at
            """,
            tuple(params),
        )
        updated = dict(cur.fetchone())

        # Keep staff_assignments synchronized when issue status changes here
        if "status" in data and updated["status"] != existing["status"]:
            if updated["status"] == "Resolved":
                cur.execute(
                    """
                    UPDATE staff_assignments
                    SET status = 'Completed'
                    WHERE issue_id = %s::uuid AND status IN ('Assigned', 'In Progress')
                    """,
                    (issue_id,),
                )
            elif updated["status"] == "In Progress":
                cur.execute(
                    """
                    UPDATE staff_assignments
                    SET status = 'In Progress'
                    WHERE issue_id = %s::uuid AND status = 'Assigned'
                    """,
                    (issue_id,),
                )
            elif updated["status"] == "Open":
                cur.execute(
                    """
                    UPDATE staff_assignments
                    SET status = 'Assigned'
                    WHERE issue_id = %s::uuid AND status = 'In Progress'
                    """,
                    (issue_id,),
                )

        # Keep classroom Maintenance status synchronized with unresolved Critical issues
        if updated["priority"] == "Critical" and updated["status"] != "Resolved":
            cur.execute(
                "UPDATE buildings_floors_classrooms SET status = 'Maintenance' WHERE id = %s::uuid",
                (updated["classroom_id"],),
            )
        elif updated["status"] == "Resolved" or "priority" in data:
            sync_classroom_maintenance_status(cur, updated["classroom_id"])

    updated["created_at"] = updated["created_at"].isoformat()
    updated["updated_at"] = updated["updated_at"].isoformat()

    if "status" in data and data["status"] != existing["status"]:
        emit_notification(
            user_id=existing["reported_by"],
            notif_type="maintenance_status",
            title=f"Issue Marked {updated['status']}",
            message=f"{existing['building']} {existing['room_number']} — '{updated['title']}' is now {updated['status']}.",
            related_id=updated["id"],
        )

    if data.get("assigned_staff_id") and data["assigned_staff_id"] != existing["assigned_staff_id"]:
        emit_notification(
            user_id=data["assigned_staff_id"],
            notif_type="staff_assigned",
            title="New Maintenance Assignment",
            message=f"You were assigned to {existing['building']} {existing['room_number']}: '{updated['title']}'.",
            related_id=updated["id"],
        )

    return {"issue": updated}


@router.delete("/{issue_id}")
def delete_issue(
    issue_id: str,
    current_user: Dict[str, Any] = Depends(require_roles("Admin", "Staff")),
) -> Dict[str, Any]:
    """Remove a maintenance issue record (Admin/Staff only)."""
    issue_id = validate_uuid(issue_id, "issue_id")
    with get_db_cursor(commit=True) as cur:
        cur.execute(
            "DELETE FROM maintenance_issues WHERE id = %s::uuid RETURNING id::text, classroom_id::text",
            (issue_id,),
        )
        deleted = cur.fetchone()
        if not deleted:
            raise HTTPException(status_code=404, detail="Maintenance issue not found.")
        sync_classroom_maintenance_status(cur, deleted["classroom_id"])
    return {"deleted_id": deleted["id"]}
