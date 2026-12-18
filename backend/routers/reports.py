"""Reports, booking utilization analytics, maintenance SLA, and CSV export."""

import csv
import io
from typing import Any, Dict

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse

from backend.core.security import get_current_user
from backend.database import get_db_cursor

router = APIRouter(prefix="/reports", tags=["Reports & Analytics"])


@router.get("/overview")
def get_reports_overview(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    """Compute real-time booking utilization and maintenance turnaround analytics."""
    with get_db_cursor(commit=False) as cur:
        cur.execute(
            """
            SELECT
                c.building,
                COUNT(DISTINCT c.id)::int AS room_count,
                COUNT(b.id) FILTER (WHERE b.status != 'Cancelled')::int AS total_bookings,
                COALESCE(
                    ROUND(
                        SUM(EXTRACT(EPOCH FROM (b.end_time - b.start_time)) / 3600.0)
                        FILTER (WHERE b.status != 'Cancelled')::numeric,
                        1
                    ),
                    0
                )::float AS booked_hours
            FROM buildings_floors_classrooms c
            LEFT JOIN bookings b ON b.classroom_id = c.id
            GROUP BY c.building
            ORDER BY total_bookings DESC, c.building ASC
            """
        )
        building_utilization = [dict(r) for r in cur.fetchall()]

        cur.execute(
            """
            SELECT
                priority,
                COUNT(*)::int AS total_count,
                COUNT(*) FILTER (WHERE status = 'Open')::int AS open_count,
                COUNT(*) FILTER (WHERE status = 'In Progress')::int AS in_progress_count,
                COUNT(*) FILTER (WHERE status = 'Resolved')::int AS resolved_count,
                COALESCE(
                    ROUND(
                        AVG(EXTRACT(EPOCH FROM (updated_at - created_at)) / 3600.0)
                        FILTER (WHERE status = 'Resolved')::numeric,
                        1
                    ),
                    0
                )::float AS avg_turnaround_hours
            FROM maintenance_issues
            GROUP BY priority
            ORDER BY CASE priority WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END
            """
        )
        maintenance_metrics = [dict(r) for r in cur.fetchall()]

        cur.execute(
            """
            SELECT
                c.building,
                c.room_number,
                c.name AS classroom_name,
                c.capacity,
                COUNT(b.id) FILTER (WHERE b.status != 'Cancelled')::int AS booking_count,
                COUNT(m.id)::int AS issue_count
            FROM buildings_floors_classrooms c
            LEFT JOIN bookings b ON b.classroom_id = c.id
            LEFT JOIN maintenance_issues m ON m.classroom_id = c.id
            GROUP BY c.id, c.building, c.room_number, c.name, c.capacity
            ORDER BY booking_count DESC, c.building, c.room_number
            LIMIT 12
            """
        )
        top_rooms = [dict(r) for r in cur.fetchall()]

    return {
        "building_utilization": building_utilization,
        "maintenance_metrics": maintenance_metrics,
        "top_rooms": top_rooms,
    }


@router.get("/export")
def export_report_csv(
    report_type: str = Query(default="bookings", pattern="^(bookings|maintenance|classrooms)$"),
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> StreamingResponse:
    """Export live PostgreSQL report data as downloadable CSV."""
    output = io.StringIO()
    writer = csv.writer(output)

    with get_db_cursor(commit=False) as cur:
        if report_type == "bookings":
            cur.execute(
                """
                SELECT b.id::text, b.title, c.building, c.floor, c.room_number,
                       u.name AS booked_by, u.role, b.booking_date::text,
                       b.start_time::text, b.end_time::text, b.status
                FROM bookings b
                JOIN buildings_floors_classrooms c ON c.id = b.classroom_id
                JOIN users_roles u ON u.id = b.user_id
                ORDER BY b.booking_date DESC, b.start_time ASC
                """
            )
            writer.writerow(["ID", "Title", "Building", "Floor", "Room", "Booked By", "Role", "Date", "Start", "End", "Status"])
            for r in cur.fetchall():
                writer.writerow([
                    r["id"], r["title"], r["building"], r["floor"], r["room_number"],
                    r["booked_by"], r["role"], r["booking_date"], r["start_time"], r["end_time"], r["status"]
                ])
        elif report_type == "maintenance":
            cur.execute(
                """
                SELECT m.id::text, m.title, c.building, c.room_number, m.priority, m.status,
                       rep.name AS reported_by, COALESCE(stf.name, 'Unassigned') AS assigned_staff,
                       m.created_at::text, m.updated_at::text
                FROM maintenance_issues m
                JOIN buildings_floors_classrooms c ON c.id = m.classroom_id
                JOIN users_roles rep ON rep.id = m.reported_by
                LEFT JOIN users_roles stf ON stf.id = m.assigned_staff_id
                ORDER BY m.created_at DESC
                """
            )
            writer.writerow(["ID", "Issue", "Building", "Room", "Priority", "Status", "Reported By", "Assigned Staff", "Created", "Updated"])
            for r in cur.fetchall():
                writer.writerow([
                    r["id"], r["title"], r["building"], r["room_number"], r["priority"], r["status"],
                    r["reported_by"], r["assigned_staff"], r["created_at"], r["updated_at"]
                ])
        else:
            cur.execute(
                """
                SELECT id::text, building, floor, room_number, name, capacity, status,
                       array_to_string(amenities, '; ') AS amenities
                FROM buildings_floors_classrooms
                ORDER BY building, floor, room_number
                """
            )
            writer.writerow(["ID", "Building", "Floor", "Room", "Name", "Capacity", "Status", "Amenities"])
            for r in cur.fetchall():
                writer.writerow([
                    r["id"], r["building"], r["floor"], r["room_number"],
                    r["name"], r["capacity"], r["status"], r["amenities"]
                ])

    output.seek(0)
    filename = f"kakshakeeper_{report_type}_report.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
