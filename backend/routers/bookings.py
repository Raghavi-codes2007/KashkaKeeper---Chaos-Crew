"""Classroom booking module with strict transactional conflict detection & notifications."""

from datetime import date, time
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from backend.core.security import get_current_user, validate_uuid
from backend.database import get_db_cursor
from backend.models.schemas import BookingCreate, BookingUpdate
from backend.services.notification_service import emit_notification, emit_notification_to_roles

router = APIRouter(prefix="/bookings", tags=["Bookings"])


def _find_conflicts(
    cur,
    classroom_id: str,
    booking_date: date,
    start_time: time,
    end_time: time,
    exclude_booking_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Detect any non-cancelled overlapping bookings on the target classroom and date."""
    params: List[Any] = [classroom_id, booking_date, end_time, start_time]
    exclude_clause = ""
    if exclude_booking_id:
        exclude_clause = "AND b.id != %s::uuid"
        params.append(exclude_booking_id)

    cur.execute(
        f"""
        SELECT b.id::text, b.title, b.start_time::text, b.end_time::text, b.status,
               u.name AS booked_by
        FROM bookings b
        JOIN users_roles u ON u.id = b.user_id
        WHERE b.classroom_id = %s::uuid
          AND b.booking_date = %s
          AND b.status != 'Cancelled'
          AND b.start_time < %s
          AND b.end_time > %s
          {exclude_clause}
        ORDER BY b.start_time ASC
        """,
        tuple(params),
    )
    return [dict(r) for r in cur.fetchall()]


@router.get("/check-conflict")
def check_booking_conflict(
    classroom_id: str = Query(...),
    booking_date: date = Query(...),
    start_time: time = Query(...),
    end_time: time = Query(...),
    exclude_booking_id: Optional[str] = Query(default=None),
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Real-time conflict check endpoint for the Bookings UI."""
    classroom_id = validate_uuid(classroom_id, "classroom_id")
    if exclude_booking_id:
        exclude_booking_id = validate_uuid(exclude_booking_id, "exclude_booking_id")
    if start_time >= end_time:
        return {
            "has_conflict": True,
            "reason": "End time must be strictly after start time.",
            "conflicts": [],
        }

    with get_db_cursor(commit=False) as cur:
        cur.execute(
            "SELECT id::text, name, building, room_number, status FROM buildings_floors_classrooms WHERE id = %s::uuid",
            (classroom_id,),
        )
        room = cur.fetchone()
        if not room:
            raise HTTPException(status_code=404, detail="Classroom not found.")

        if room["status"] == "Maintenance":
            return {
                "has_conflict": True,
                "reason": f"{room['building']} {room['room_number']} is currently under Maintenance.",
                "conflicts": [],
            }

        conflicts = _find_conflicts(
            cur,
            classroom_id=classroom_id,
            booking_date=booking_date,
            start_time=start_time,
            end_time=end_time,
            exclude_booking_id=exclude_booking_id,
        )

    return {
        "has_conflict": len(conflicts) > 0,
        "reason": (
            f"Overlaps with {len(conflicts)} existing booking(s)."
            if conflicts
            else "Slot is available and conflict-free."
        ),
        "conflicts": conflicts,
    }


@router.get("")
def list_bookings(
    classroom_id: Optional[str] = Query(default=None),
    booking_date: Optional[date] = Query(default=None),
    booking_status: Optional[str] = Query(default=None, alias="status"),
    mine_only: bool = Query(default=False),
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """List bookings with classroom and user metadata."""
    clauses: List[str] = []
    params: List[Any] = []

    if classroom_id:
        classroom_id = validate_uuid(classroom_id, "classroom_id")
        clauses.append("b.classroom_id = %s::uuid")
        params.append(classroom_id)
    if booking_date:
        clauses.append("b.booking_date = %s")
        params.append(booking_date)
    if booking_status:
        clauses.append("b.status = %s")
        params.append(booking_status)
    if mine_only:
        clauses.append("b.user_id = %s::uuid")
        params.append(current_user["id"])

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with get_db_cursor(commit=False) as cur:
        cur.execute(
            f"""
            SELECT b.id::text, b.classroom_id::text, b.user_id::text, b.title,
                   b.booking_date::text, b.start_time::text, b.end_time::text,
                   b.status, b.created_at,
                   c.building, c.floor, c.room_number, c.name AS classroom_name,
                   u.name AS user_name, u.role AS user_role
            FROM bookings b
            JOIN buildings_floors_classrooms c ON c.id = b.classroom_id
            JOIN users_roles u ON u.id = b.user_id
            {where_sql}
            ORDER BY b.booking_date DESC, b.start_time ASC
            """,
            tuple(params),
        )
        rows = []
        for r in cur.fetchall():
            item = dict(r)
            item["created_at"] = item["created_at"].isoformat()
            rows.append(item)

    return {"bookings": rows}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_booking(
    payload: BookingCreate,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Create a classroom reservation with row-locked strict conflict prevention."""
    classroom_id = validate_uuid(payload.classroom_id, "classroom_id")
    if payload.start_time >= payload.end_time:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="End time must be after start time.",
        )

    with get_db_cursor(commit=True) as cur:
        # Row lock prevents race conditions on simultaneous booking attempts
        cur.execute(
            """
            SELECT id::text, building, room_number, name, status
            FROM buildings_floors_classrooms
            WHERE id = %s::uuid
            FOR UPDATE
            """,
            (classroom_id,),
        )
        room = cur.fetchone()
        if not room:
            raise HTTPException(status_code=404, detail="Classroom not found.")
        if room["status"] == "Maintenance":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"{room['building']} {room['room_number']} is currently under Maintenance.",
            )

        conflicts = _find_conflicts(
            cur,
            classroom_id=classroom_id,
            booking_date=payload.booking_date,
            start_time=payload.start_time,
            end_time=payload.end_time,
        )
        if conflicts:
            first = conflicts[0]
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Booking conflict with '{first['title']}' "
                    f"({first['start_time'][:5]}–{first['end_time'][:5]} by {first['booked_by']})."
                ),
            )

        cur.execute(
            """
            INSERT INTO bookings (classroom_id, user_id, title, booking_date, start_time, end_time, status)
            VALUES (%s::uuid, %s::uuid, %s, %s, %s, %s, 'Confirmed')
            RETURNING id::text, classroom_id::text, user_id::text, title,
                      booking_date::text, start_time::text, end_time::text,
                      status, created_at
            """,
            (
                classroom_id,
                current_user["id"],
                payload.title.strip(),
                payload.booking_date,
                payload.start_time,
                payload.end_time,
            ),
        )
        booking = dict(cur.fetchone())

    booking["created_at"] = booking["created_at"].isoformat()
    booking["building"] = room["building"]
    booking["room_number"] = room["room_number"]
    booking["classroom_name"] = room["name"]

    emit_notification(
        user_id=current_user["id"],
        notif_type="booking_confirmed",
        title="Classroom Booking Confirmed",
        message=(
            f"Reserved {room['building']} {room['room_number']} for '{booking['title']}' "
            f"on {booking['booking_date']} ({booking['start_time'][:5]}–{booking['end_time'][:5]})."
        ),
        related_id=booking["id"],
    )
    emit_notification_to_roles(
        roles=["Admin", "Staff"],
        notif_type="booking_created",
        title="New Classroom Booking",
        message=(
            f"{current_user['name']} booked {room['building']} {room['room_number']} "
            f"on {booking['booking_date']} ({booking['start_time'][:5]}–{booking['end_time'][:5]})."
        ),
        related_id=booking["id"],
        exclude_user_id=current_user["id"],
    )

    return {"booking": booking}


@router.patch("/{booking_id}")
def update_booking(
    booking_id: str,
    payload: BookingUpdate,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Edit or cancel a booking while preserving conflict-free guarantees."""
    booking_id = validate_uuid(booking_id, "booking_id")
    if payload.classroom_id is not None:
        validate_uuid(payload.classroom_id, "classroom_id")
    with get_db_cursor(commit=True) as cur:
        cur.execute(
            """
            SELECT id::text, classroom_id::text, user_id::text, title,
                   booking_date, start_time, end_time, status
            FROM bookings
            WHERE id = %s::uuid
            FOR UPDATE
            """,
            (booking_id,),
        )
        existing = cur.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Booking not found.")

        is_privileged = current_user["role"] in ("Admin", "Staff")
        if existing["user_id"] != current_user["id"] and not is_privileged:
            raise HTTPException(status_code=403, detail="You can only modify your own bookings.")

        new_classroom_id = payload.classroom_id or existing["classroom_id"]
        new_date = payload.booking_date or existing["booking_date"]
        new_start = payload.start_time or existing["start_time"]
        new_end = payload.end_time or existing["end_time"]
        new_title = payload.title.strip() if payload.title else existing["title"]
        new_status = payload.status or existing["status"]

        if new_start >= new_end:
            raise HTTPException(status_code=400, detail="End time must be after start time.")

        if new_status != "Cancelled":
            cur.execute(
                "SELECT id::text, status, building, room_number FROM buildings_floors_classrooms WHERE id = %s::uuid FOR UPDATE",
                (new_classroom_id,),
            )
            room = cur.fetchone()
            if not room:
                raise HTTPException(status_code=404, detail="Target classroom not found.")
            if room["status"] == "Maintenance":
                raise HTTPException(
                    status_code=409,
                    detail=f"{room['building']} {room['room_number']} is currently under Maintenance.",
                )

            conflicts = _find_conflicts(
                cur,
                classroom_id=new_classroom_id,
                booking_date=new_date,
                start_time=new_start,
                end_time=new_end,
                exclude_booking_id=booking_id,
            )
            if conflicts:
                first = conflicts[0]
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        f"Schedule conflict with '{first['title']}' "
                        f"({first['start_time'][:5]}–{first['end_time'][:5]})."
                    ),
                )

        cur.execute(
            """
            UPDATE bookings
            SET classroom_id = %s::uuid,
                title = %s,
                booking_date = %s,
                start_time = %s,
                end_time = %s,
                status = %s
            WHERE id = %s::uuid
            RETURNING id::text, classroom_id::text, user_id::text, title,
                      booking_date::text, start_time::text, end_time::text,
                      status, created_at
            """,
            (new_classroom_id, new_title, new_date, new_start, new_end, new_status, booking_id),
        )
        updated = dict(cur.fetchone())

    updated["created_at"] = updated["created_at"].isoformat()
    if new_status == "Cancelled" and existing["status"] != "Cancelled":
        emit_notification(
            user_id=existing["user_id"],
            notif_type="booking_cancelled",
            title="Booking Cancelled",
            message=f"Booking '{updated['title']}' on {updated['booking_date']} was cancelled.",
            related_id=updated["id"],
        )
    return {"booking": updated}


@router.delete("/{booking_id}")
def delete_booking(
    booking_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Cancel/delete a booking."""
    booking_id = validate_uuid(booking_id, "booking_id")
    with get_db_cursor(commit=True) as cur:
        cur.execute(
            "SELECT id::text, user_id::text, title FROM bookings WHERE id = %s::uuid",
            (booking_id,),
        )
        existing = cur.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Booking not found.")
        if existing["user_id"] != current_user["id"] and current_user["role"] not in ("Admin", "Staff"):
            raise HTTPException(status_code=403, detail="Not permitted to delete this booking.")
        cur.execute("DELETE FROM bookings WHERE id = %s::uuid", (booking_id,))
    return {"deleted_id": booking_id}
