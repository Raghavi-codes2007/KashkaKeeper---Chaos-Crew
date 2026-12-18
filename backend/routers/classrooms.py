"""Classroom management endpoints (Buildings, Floors & Classrooms)."""

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
import psycopg2

from backend.core.security import get_current_user, require_roles, validate_uuid
from backend.database import get_db_cursor
from backend.models.schemas import ClassroomCreate, ClassroomUpdate

router = APIRouter(prefix="/classrooms", tags=["Classrooms"])


@router.get("")
def list_classrooms(
    building: Optional[str] = Query(default=None),
    floor: Optional[int] = Query(default=None),
    min_capacity: Optional[int] = Query(default=None),
    room_status: Optional[str] = Query(default=None, alias="status"),
    amenity: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """List and filter classrooms across buildings, floors, capacity, amenities, and status."""
    clauses: List[str] = []
    params: List[Any] = []

    if building:
        clauses.append("building = %s")
        params.append(building)
    if floor is not None:
        clauses.append("floor = %s")
        params.append(floor)
    if min_capacity is not None:
        clauses.append("capacity >= %s")
        params.append(min_capacity)
    if room_status:
        clauses.append("status = %s")
        params.append(room_status)
    if amenity:
        clauses.append("EXISTS (SELECT 1 FROM unnest(amenities) a WHERE a ILIKE %s)")
        params.append(f"%{amenity.strip()}%")
    if search:
        clauses.append("(building ILIKE %s OR room_number ILIKE %s OR name ILIKE %s)")
        like = f"%{search.strip()}%"
        params.extend([like, like, like])

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with get_db_cursor(commit=False) as cur:
        cur.execute(
            f"""
            SELECT id::text, building, floor, room_number, name, capacity,
                   amenities, status, latitude, longitude, created_at
            FROM buildings_floors_classrooms
            {where_sql}
            ORDER BY building ASC, floor ASC, room_number ASC
            """,
            tuple(params),
        )
        rows = []
        for r in cur.fetchall():
            item = dict(r)
            item["created_at"] = item["created_at"].isoformat()
            rows.append(item)

        cur.execute("SELECT DISTINCT building FROM buildings_floors_classrooms ORDER BY building ASC")
        buildings = [b["building"] for b in cur.fetchall()]

    return {"classrooms": rows, "buildings": buildings}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_classroom(
    payload: ClassroomCreate,
    current_user: Dict[str, Any] = Depends(require_roles("Admin", "Staff", "Faculty")),
) -> Dict[str, Any]:
    """Create a new classroom record."""
    try:
        with get_db_cursor(commit=True) as cur:
            cur.execute(
                """
                INSERT INTO buildings_floors_classrooms
                    (building, floor, room_number, name, capacity, amenities, status, latitude, longitude)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING id::text, building, floor, room_number, name, capacity,
                          amenities, status, latitude, longitude, created_at
                """,
                (
                    payload.building.strip(),
                    payload.floor,
                    payload.room_number.strip(),
                    payload.name.strip(),
                    payload.capacity,
                    [a.strip() for a in payload.amenities if a.strip()],
                    payload.status,
                    payload.latitude,
                    payload.longitude,
                ),
            )
            row = dict(cur.fetchone())
    except psycopg2.errors.UniqueViolation as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Room {payload.room_number} already exists in {payload.building}.",
        ) from exc

    row["created_at"] = row["created_at"].isoformat()
    return {"classroom": row}


@router.patch("/{classroom_id}")
def update_classroom(
    classroom_id: str,
    payload: ClassroomUpdate,
    current_user: Dict[str, Any] = Depends(require_roles("Admin", "Staff", "Faculty", "Maintenance")),
) -> Dict[str, Any]:
    """Update classroom attributes or operational status."""
    classroom_id = validate_uuid(classroom_id, "classroom_id")
    data = payload.model_dump(exclude_unset=True)
    if not data:
        raise HTTPException(status_code=400, detail="No classroom fields provided for update.")

    non_nullable = {"building", "floor", "room_number", "name", "capacity", "amenities", "status"}
    null_fields = [col for col in non_nullable if col in data and data[col] is None]
    if null_fields:
        raise HTTPException(
            status_code=400,
            detail=f"Null value not permitted for: {', '.join(sorted(null_fields))}.",
        )

    if "amenities" in data and data["amenities"] is not None:
        data["amenities"] = [a.strip() for a in data["amenities"] if a.strip()]

    set_parts = [f"{col} = %s" for col in data.keys()]
    params = list(data.values()) + [classroom_id]

    try:
        with get_db_cursor(commit=True) as cur:
            cur.execute(
                f"""
                UPDATE buildings_floors_classrooms
                SET {', '.join(set_parts)}
                WHERE id = %s::uuid
                RETURNING id::text, building, floor, room_number, name, capacity,
                          amenities, status, latitude, longitude, created_at
                """,
                tuple(params),
            )
            row = cur.fetchone()
    except psycopg2.errors.UniqueViolation as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A classroom with that building and room number already exists.",
        ) from exc

    if not row:
        raise HTTPException(status_code=404, detail="Classroom not found.")

    item = dict(row)
    item["created_at"] = item["created_at"].isoformat()
    return {"classroom": item}


@router.delete("/{classroom_id}")
def delete_classroom(
    classroom_id: str,
    current_user: Dict[str, Any] = Depends(require_roles("Admin", "Staff")),
) -> Dict[str, Any]:
    """Delete a classroom record (Admin/Staff only)."""
    classroom_id = validate_uuid(classroom_id, "classroom_id")
    with get_db_cursor(commit=True) as cur:
        cur.execute(
            "DELETE FROM buildings_floors_classrooms WHERE id = %s::uuid RETURNING id::text",
            (classroom_id,),
        )
        deleted = cur.fetchone()
    if not deleted:
        raise HTTPException(status_code=404, detail="Classroom not found.")
    return {"deleted_id": deleted["id"]}
