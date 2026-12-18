"""Notifications endpoint with persistent DB reads, mark-read, and SSE stream."""

import asyncio
import json
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse

from backend.core.security import get_current_user, validate_uuid
from backend.database import get_db_cursor
from backend.services.notification_service import notification_broker

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("")
def list_notifications(
    unread_only: bool = False,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Fetch user notifications and unread badge count."""
    where_extra = "AND is_read = FALSE" if unread_only else ""
    with get_db_cursor(commit=False) as cur:
        cur.execute(
            f"""
            SELECT id::text, user_id::text, type, title, message, is_read,
                   related_id::text, created_at
            FROM notifications
            WHERE user_id = %s::uuid {where_extra}
            ORDER BY created_at DESC
            LIMIT 40
            """,
            (current_user["id"],),
        )
        rows = []
        for r in cur.fetchall():
            item = dict(r)
            item["created_at"] = item["created_at"].isoformat()
            rows.append(item)

        cur.execute(
            "SELECT COUNT(*)::int AS unread FROM notifications WHERE user_id = %s::uuid AND is_read = FALSE",
            (current_user["id"],),
        )
        unread_count = cur.fetchone()["unread"]

    return {"notifications": rows, "unread_count": unread_count}


@router.patch("/{notification_id}/read")
def mark_notification_read(
    notification_id: str,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Mark a single notification as read."""
    notification_id = validate_uuid(notification_id, "notification_id")
    with get_db_cursor(commit=True) as cur:
        cur.execute(
            """
            UPDATE notifications
            SET is_read = TRUE
            WHERE id = %s::uuid AND user_id = %s::uuid
            RETURNING id::text
            """,
            (notification_id, current_user["id"]),
        )
        row = cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Notification not found.")
    return {"id": row["id"], "is_read": True}


@router.post("/read-all")
def mark_all_read(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    """Mark all notifications for the current user as read."""
    with get_db_cursor(commit=True) as cur:
        cur.execute(
            "UPDATE notifications SET is_read = TRUE WHERE user_id = %s::uuid AND is_read = FALSE",
            (current_user["id"],),
        )
        count = cur.rowcount
    return {"marked_read": count}


@router.get("/stream")
async def stream_notifications(
    request: Request,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> StreamingResponse:
    """Server-Sent Events (SSE) stream pushing new notifications in real time."""
    user_id = current_user["id"]
    queue = notification_broker.subscribe(user_id)

    async def event_generator():
        try:
            yield f"event: connected\ndata: {json.dumps({'status': 'connected'})}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    data = await asyncio.wait_for(queue.get(), timeout=20.0)
                    yield f"event: notification\ndata: {data}\n\n"
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
        finally:
            notification_broker.unsubscribe(user_id, queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
