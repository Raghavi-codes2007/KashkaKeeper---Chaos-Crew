"""Authentication, registration, profile, and user directory endpoints."""

import json
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
import psycopg2

from backend.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from backend.database import get_db_cursor
from backend.models.schemas import LoginRequest, ProfileUpdateRequest, RegisterRequest

router = APIRouter(prefix="/auth", tags=["Authentication & RBAC"])


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_user(payload: RegisterRequest) -> Dict[str, Any]:
    """Register a new KakshaKeeper user and issue a JWT token."""
    password_hash = hash_password(payload.password)
    try:
        with get_db_cursor(commit=True) as cur:
            cur.execute(
                """
                INSERT INTO users_roles (name, email, password_hash, role, department)
                VALUES (%s, %s, %s, %s, %s)
                RETURNING id::text, name, email, role, department, notification_prefs, created_at
                """,
                (
                    payload.name.strip(),
                    payload.email.lower().strip(),
                    password_hash,
                    payload.role,
                    payload.department.strip(),
                ),
            )
            user = dict(cur.fetchone())
    except psycopg2.errors.UniqueViolation as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        ) from exc

    user["created_at"] = user["created_at"].isoformat()
    token = create_access_token(user["id"], user["email"], user["role"])
    return {"access_token": token, "token_type": "bearer", "user": user}


@router.post("/login")
def login_user(payload: LoginRequest) -> Dict[str, Any]:
    """Authenticate user credentials against Supabase PostgreSQL and issue JWT."""
    with get_db_cursor(commit=False) as cur:
        cur.execute(
            """
            SELECT id::text, name, email, password_hash, role, department,
                   notification_prefs, created_at
            FROM users_roles
            WHERE LOWER(email) = LOWER(%s)
            """,
            (payload.email.strip(),),
        )
        row = cur.fetchone()

    if not row or not verify_password(payload.password, row["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    user = {k: v for k, v in dict(row).items() if k != "password_hash"}
    user["created_at"] = user["created_at"].isoformat()
    token = create_access_token(user["id"], user["email"], user["role"])
    return {"access_token": token, "token_type": "bearer", "user": user}


@router.get("/me")
def get_me(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    """Return the authenticated user's profile."""
    user = dict(current_user)
    if user.get("created_at"):
        user["created_at"] = user["created_at"].isoformat()
    return {"user": user}


@router.patch("/profile")
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Update profile name, department, or notification preferences."""
    updates = []
    params = []
    if payload.name is not None:
        updates.append("name = %s")
        params.append(payload.name.strip())
    if payload.department is not None:
        updates.append("department = %s")
        params.append(payload.department.strip())
    if payload.notification_prefs is not None:
        updates.append("notification_prefs = %s::jsonb")
        params.append(json.dumps(payload.notification_prefs))

    if not updates:
        return {"user": current_user}

    params.append(current_user["id"])
    with get_db_cursor(commit=True) as cur:
        cur.execute(
            f"""
            UPDATE users_roles
            SET {', '.join(updates)}
            WHERE id = %s::uuid
            RETURNING id::text, name, email, role, department, notification_prefs, created_at
            """,
            tuple(params),
        )
        updated = dict(cur.fetchone())

    updated["created_at"] = updated["created_at"].isoformat()
    return {"user": updated}


@router.get("/users")
def list_users(
    role: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """List campus users for messaging, staff lookup, and RBAC directory."""
    clauses = []
    params = []
    if role:
        clauses.append("role = %s")
        params.append(role)
    if search:
        clauses.append("(name ILIKE %s OR email ILIKE %s OR department ILIKE %s)")
        like = f"%{search.strip()}%"
        params.extend([like, like, like])

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with get_db_cursor(commit=False) as cur:
        cur.execute(
            f"""
            SELECT id::text, name, email, role, department, created_at
            FROM users_roles
            {where_sql}
            ORDER BY role, name
            """,
            tuple(params),
        )
        rows = []
        for r in cur.fetchall():
            item = dict(r)
            item["created_at"] = item["created_at"].isoformat()
            rows.append(item)
    return {"users": rows}
