"""Event-driven notification persistence and SSE fan-out."""

import asyncio
from collections import defaultdict
import json
import logging
import threading
from typing import Any, Dict, List, Optional

from backend.database import get_db_cursor

logger = logging.getLogger("kakshakeeper.notifications")


class NotificationBroker:
    """Thread-safe in-process pub-sub hub pushing persisted notifications to SSE listeners."""

    def __init__(self) -> None:
        self._subscribers: Dict[str, Dict[asyncio.Queue, asyncio.AbstractEventLoop]] = defaultdict(dict)
        self._lock = threading.Lock()

    def subscribe(self, user_id: str) -> asyncio.Queue:
        queue: asyncio.Queue = asyncio.Queue(maxsize=50)
        loop = asyncio.get_running_loop()
        with self._lock:
            self._subscribers[str(user_id)][queue] = loop
        return queue

    def unsubscribe(self, user_id: str, queue: asyncio.Queue) -> None:
        key = str(user_id)
        with self._lock:
            subs = self._subscribers.get(key)
            if subs and queue in subs:
                subs.pop(queue, None)
                if not subs:
                    self._subscribers.pop(key, None)

    def publish_sync(self, user_id: str, payload: Dict[str, Any]) -> None:
        key = str(user_id)
        with self._lock:
            targets = list(self._subscribers.get(key, {}).items())
        if not targets:
            return
        data = json.dumps(payload, default=str)

        def _enqueue(q: asyncio.Queue, msg: str) -> None:
            try:
                q.put_nowait(msg)
            except asyncio.QueueFull:
                logger.debug("Notification SSE queue full for user %s", key)

        for queue, loop in targets:
            if loop.is_closed():
                continue
            try:
                loop.call_soon_threadsafe(_enqueue, queue, data)
            except RuntimeError:
                logger.debug("Event loop closed for SSE listener of user %s", key)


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
