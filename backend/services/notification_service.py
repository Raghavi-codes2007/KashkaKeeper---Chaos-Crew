"""Event-driven notification persistence and SSE fan-out."""

import asyncio
from collections import defaultdict
import json
import logging
from typing import Any, Dict, List, Optional, Set

from backend.database import get_db_cursor

logger = logging.getLogger("kakshakeeper.notifications")


class NotificationBroker:
    """In-process pub-sub hub pushing newly persisted notifications to SSE listeners."""

    def __init__(self) -> None:
        self._subscribers: Dict[str, Set[asyncio.Queue]] = defaultdict(set)

    def subscribe(self, user_id: str) -> asyncio.Queue:
        queue: asyncio.Queue = asyncio.Queue(maxsize=50)
        self._subscribers[user_id].add(queue)
        return queue

    def unsubscribe(self, user_id: str, queue: asyncio.Queue) -> None:
        subs = self._subscribers.get(user_id)
        if subs and queue in subs:
            subs.remove(queue)
            if not subs:
                self._subscribers.pop(user_id, None)

    def publish_sync(self, user_id: str, payload: Dict[str, Any]) -> None:
        subs = self._subscribers.get(str(user_id))
        if not subs:
            return
        data = json.dumps(payload, default=str)
        for queue in list(subs):
            try:
                queue.put_nowait(data)
            except asyncio.QueueFull:
                logger.debug("Notification SSE queue full for user %s", user_id)


notification_broker = NotificationBroker()


def emit_notification(
    user_id: str,
    notif_type: str,
    title: str,
    message: str,
    related_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Persist a notification row to Supabase PostgreSQL and push to active SSE listeners."""
    with get_db_cursor(commit=True) as cur:
        cur.execute(
            """
            INSERT INTO notifications (user_id, type, title, message, related_id)
            VALUES (%s::uuid, %s, %s, %s, %s::uuid)
            RETURNING id::text, user_id::text, type, title, message, is_read,
                      related_id::text, created_at
            """,
            (user_id, notif_type, title[:200], message, related_id),
        )
        row = dict(cur.fetchone())

    row["created_at"] = row["created_at"].isoformat()
    notification_broker.publish_sync(str(user_id), row)
    return row


def emit_notification_to_roles(
    roles: List[str],
    notif_type: str,
    title: str,
    message: str,
    related_id: Optional[str] = None,
    exclude_user_id: Optional[str] = None,
) -> None:
    """Broadcast a persistent notification to all users matching specified roles."""
    with get_db_cursor(commit=False) as cur:
        cur.execute(
            """
            SELECT id::text FROM users_roles
            WHERE role = ANY(%s)
            """,
            (roles,),
        )
        targets = [r["id"] for r in cur.fetchall() if r["id"] != exclude_user_id]

    for target_id in targets:
        emit_notification(
            user_id=target_id,
            notif_type=notif_type,
            title=title,
            message=message,
            related_id=related_id,
        )
