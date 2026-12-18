"""Dashboard & grounded analytics querying live Supabase PostgreSQL tables."""

from typing import Any, Dict

from fastapi import APIRouter, Depends

from backend.core.security import get_current_user
from backend.database import get_db_cursor

router = APIRouter(prefix="/dashboard", tags=["Dashboard & Analytics"])


@router.get("/summary")
def get_dashboard_summary(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    """Return real-time KPIs, floor-wise availability, recent bookings, and open issues."""
    with get_db_cursor(commit=False) as cur:
        cur.execute(
            """
            SELECT
                COUNT(*)::int AS total_classrooms,
                COUNT(*) FILTER (WHERE status = 'Available')::int AS available_classrooms,
                COUNT(*) FILTER (WHERE status = 'Occupied')::int AS occupied_classrooms,
                COUNT(*) FILTER (WHERE status = 'Maintenance')::int AS maintenance_classrooms
            FROM buildings_floors_classrooms
            """
        )
        room_kpis = dict(cur.fetchone())

        cur.execute(
            """
            SELECT
                COUNT(*)::int AS total_issues,
                COUNT(*) FILTER (WHERE status != 'Resolved')::int AS open_issues,
                COUNT(*) FILTER (WHERE priority IN ('High', 'Critical') AND status != 'Resolved')::int AS critical_issues
            FROM maintenance_issues
            """
        )
        issue_kpis = dict(cur.fetchone())

        cur.execute(
            """
            SELECT COUNT(*)::int AS active_users
            FROM users_roles
            """
        )
        user_kpis = dict(cur.fetchone())

        cur.execute(
            """
            SELECT
                floor,
                COUNT(*) FILTER (WHERE status = 'Available')::int AS available,
                COUNT(*) FILTER (WHERE status = 'Occupied')::int AS occupied,
                COUNT(*) FILTER (WHERE status = 'Maintenance')::int AS maintenance,
                COUNT(*)::int AS total
            FROM buildings_floors_classrooms
            GROUP BY floor
            ORDER BY floor ASC
            """
        )
        floor_availability = [dict(r) for r in cur.fetchall()]

        cur.execute(
            """
            SELECT
                b.id::text,
                b.title,
                b.booking_date::text,
                b.start_time::text,
                b.end_time::text,
                b.status,
                c.building,
                c.floor,
                c.room_number,
                c.name AS classroom_name,
                u.name AS booked_by,
                u.role AS booked_by_role
            FROM bookings b
            JOIN buildings_floors_classrooms c ON c.id = b.classroom_id
            JOIN users_roles u ON u.id = b.user_id
            ORDER BY b.booking_date DESC, b.start_time DESC
            LIMIT 8
            """
        )
        recent_bookings = [dict(r) for r in cur.fetchall()]

        cur.execute(
            """
            SELECT
                m.id::text,
                m.title,
                m.priority,
                m.status,
                m.image_url,
                m.created_at,
                c.building,
                c.room_number,
                c.name AS classroom_name,
                rep.name AS reporter_name,
                stf.name AS assigned_staff_name
            FROM maintenance_issues m
            JOIN buildings_floors_classrooms c ON c.id = m.classroom_id
            JOIN users_roles rep ON rep.id = m.reported_by
            LEFT JOIN users_roles stf ON stf.id = m.assigned_staff_id
            ORDER BY
                CASE m.status WHEN 'Open' THEN 1 WHEN 'In Progress' THEN 2 ELSE 3 END,
                CASE m.priority WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Medium' THEN 3 ELSE 4 END,
                m.created_at DESC
            LIMIT 8
            """
        )
        maintenance_list = []
        for r in cur.fetchall():
            item = dict(r)
            item["created_at"] = item["created_at"].isoformat()
            maintenance_list.append(item)

    return {
        "kpis": {
            **room_kpis,
            **issue_kpis,
            **user_kpis,
        },
        "floor_availability": floor_availability,
        "recent_bookings": recent_bookings,
        "maintenance_issues": maintenance_list,
    }
