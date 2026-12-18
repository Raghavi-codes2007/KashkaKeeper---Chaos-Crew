"""Student-Staff Contact & Chat module with threaded messaging and Booking/Issue links."""

from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from backend.core.security import get_current_user, validate_uuid
from backend.database import get_db_cursor
from backend.models.schemas import MessageCreate
from backend.services.notification_service import emit_notification

router = APIRouter(prefix="/messages", tags=["Messaging & Contact"])


def _canonical_thread_id(user_a: str, user_b: str) -> str:
    """Create a deterministic thread_id between two users."""
    pair = sorted([str(user_a), str(user_b)])
    return f"thread_{pair[0]}_{pair[1]}"


@router.get("/contacts")
def list_contacts(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    """List campus contacts (Students, Faculty, Staff, Maintenance, Admin) with unread counts."""
    with get_db_cursor(commit=False) as cur:
        cur.execute(
            """
            SELECT
                u.id::text,
                u.name,
                u.email,
                u.role,
                u.department,
                (
                    SELECT COUNT(*)::int
                    FROM messages_threads m
                    WHERE m.sender_id = u.id
                      AND m.receiver_id = %s::uuid
                      AND m.is_read = FALSE
                ) AS unread_count,
                (
                    SELECT MAX(m.created_at)
                    FROM messages_threads m
                    WHERE (m.sender_id = u.id AND m.receiver_id = %s::uuid)
                       OR (m.sender_id = %s::uuid AND m.receiver_id = u.id)
                ) AS last_message_at
            FROM users_roles u
            WHERE u.id != %s::uuid
            ORDER BY last_message_at DESC NULLS LAST, u.role ASC, u.name ASC
            """,
            (current_user["id"], current_user["id"], current_user["id"], current_user["id"]),
        )
        contacts = []
        for r in cur.fetchall():
            item = dict(r)
            item["last_message_at"] = item["last_message_at"].isoformat() if item["last_message_at"] else None
            contacts.append(item)

    return {"contacts": contacts}


@router.get("/threads")
def list_threads(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    """Return active conversation threads for the signed-in user."""
    uid = current_user["id"]
    with get_db_cursor(commit=False) as cur:
        cur.execute(
            """
            SELECT DISTINCT ON (m.thread_id)
                m.thread_id,
                m.id::text AS last_message_id,
                m.body AS last_message,
                m.created_at AS last_message_at,
                m.booking_id::text,
                m.issue_id::text,
                CASE WHEN m.sender_id = %s::uuid THEN m.receiver_id::text ELSE m.sender_id::text END AS peer_id,
                peer.name AS peer_name,
                peer.role AS peer_role,
                peer.department AS peer_department,
                (
                    SELECT COUNT(*)::int
                    FROM messages_threads u2
                    WHERE u2.thread_id = m.thread_id
                      AND u2.receiver_id = %s::uuid
                      AND u2.is_read = FALSE
                ) AS unread_count
            FROM messages_threads m
            JOIN users_roles peer ON peer.id = CASE WHEN m.sender_id = %s::uuid THEN m.receiver_id ELSE m.sender_id END
            WHERE m.sender_id = %s::uuid OR m.receiver_id = %s::uuid
            ORDER BY m.thread_id, m.created_at DESC
            """,
            (uid, uid, uid, uid, uid),
        )
        threads = []
        for r in cur.fetchall():
            item = dict(r)
            item["last_message_at"] = item["last_message_at"].isoformat()
            threads.append(item)

    threads.sort(key=lambda t: t["last_message_at"], reverse=True)
    return {"threads": threads}


@router.get("/thread/{peer_id}")
def get_thread_messages(
    peer_id: str,
    mark_read: bool = Query(default=True),
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Fetch threaded messages with a specific peer and optionally mark incoming messages read."""
    peer_id = validate_uuid(peer_id, "peer_id")
    uid = current_user["id"]
    thread_id = _canonical_thread_id(uid, peer_id)

    with get_db_cursor(commit=True) as cur:
        cur.execute(
            "SELECT id::text, name, email, role, department FROM users_roles WHERE id = %s::uuid",
            (peer_id,),
        )
        peer = cur.fetchone()
        if not peer:
            raise HTTPException(status_code=404, detail="Recipient user not found.")

        if mark_read:
            cur.execute(
                """
                UPDATE messages_threads
                SET is_read = TRUE
                WHERE thread_id = %s AND receiver_id = %s::uuid AND is_read = FALSE
                """,
                (thread_id, uid),
            )

        cur.execute(
            """
            SELECT
                m.id::text,
                m.thread_id,
                m.sender_id::text,
                m.receiver_id::text,
                m.booking_id::text,
                m.issue_id::text,
                m.body,
                m.is_read,
                m.created_at,
                s.name AS sender_name,
                s.role AS sender_role,
                b.title AS booking_title,
                mi.title AS issue_title
            FROM messages_threads m
            JOIN users_roles s ON s.id = m.sender_id
            LEFT JOIN bookings b ON b.id = m.booking_id
            LEFT JOIN maintenance_issues mi ON mi.id = m.issue_id
            WHERE m.thread_id = %s
            ORDER BY m.created_at ASC
            """,
            (thread_id,),
        )
        messages = []
        for r in cur.fetchall():
            item = dict(r)
            item["created_at"] = item["created_at"].isoformat()
            messages.append(item)

    return {"thread_id": thread_id, "peer": dict(peer), "messages": messages}


@router.post("", status_code=status.HTTP_201_CREATED)
def send_message(
    payload: MessageCreate,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """Send a threaded message between Student and Staff/Admin/Faculty/Maintenance."""
    receiver_id = validate_uuid(payload.receiver_id, "receiver_id")
    booking_id = validate_uuid(payload.booking_id, "booking_id") if payload.booking_id else None
    issue_id = validate_uuid(payload.issue_id, "issue_id") if payload.issue_id else None
    if receiver_id == current_user["id"]:
        raise HTTPException(status_code=400, detail="Cannot send a message to yourself.")

    thread_id = payload.thread_id or _canonical_thread_id(current_user["id"], receiver_id)
    with get_db_cursor(commit=True) as cur:
        cur.execute("SELECT id::text, name, role FROM users_roles WHERE id = %s::uuid", (receiver_id,))
        receiver = cur.fetchone()
        if not receiver:
            raise HTTPException(status_code=404, detail="Recipient not found.")

        if booking_id:
            cur.execute("SELECT 1 FROM bookings WHERE id = %s::uuid", (booking_id,))
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Linked booking not found.")

        if issue_id:
            cur.execute("SELECT 1 FROM maintenance_issues WHERE id = %s::uuid", (issue_id,))
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Linked maintenance issue not found.")

        cur.execute(
            """
            INSERT INTO messages_threads
                (thread_id, sender_id, receiver_id, booking_id, issue_id, body, is_read)
            VALUES (%s, %s::uuid, %s::uuid, %s::uuid, %s::uuid, %s, FALSE)
            RETURNING id::text, thread_id, sender_id::text, receiver_id::text,
                      booking_id::text, issue_id::text, body, is_read, created_at
            """,
            (
                thread_id,
                current_user["id"],
                receiver_id,
                booking_id,
                issue_id,
                payload.body.strip(),
            ),
        )
        msg = dict(cur.fetchone())

    msg["created_at"] = msg["created_at"].isoformat()
    msg["sender_name"] = current_user["name"]
    msg["sender_role"] = current_user["role"]

    emit_notification(
        user_id=payload.receiver_id,
        notif_type="new_message",
        title=f"New Message from {current_user['name']} ({current_user['role']})",
        message=payload.body.strip()[:140],
        related_id=msg["id"],
    )

    return {"message": msg}
