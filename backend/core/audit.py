"""API Gateway audit logging middleware writing to structured logs and audit_logs table."""

import logging
from typing import Optional

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware

from backend.core.security import decode_access_token
from backend.database import get_db_cursor

logger = logging.getLogger("kakshakeeper.audit")


def _extract_user_id(request: Request) -> Optional[str]:
    auth = request.headers.get("authorization", "")
    if not auth.lower().startswith("bearer "):
        return None
    token = auth.split(" ", 1)[1].strip()
    if not token:
        return None
    try:
        payload = decode_access_token(token)
        return payload.get("sub")
    except Exception:
        return None


class AuditLoggingMiddleware(BaseHTTPMiddleware):
    """Audit all /api/v1 requests with user, method, path, status, and IP."""

    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        path = request.url.path
        if path.startswith("/api/v1"):
            user_id = _extract_user_id(request)
            ip_addr = request.client.host if request.client else None
            method = request.method
            status_code = response.status_code
            logger.info(
                "AUDIT method=%s path=%s status=%s user_id=%s ip=%s",
                method,
                path,
                status_code,
                user_id or "anonymous",
                ip_addr or "unknown",
            )
            # Persist write operations, AI requests, and auth/error events cleanly
            if method in ("POST", "PUT", "PATCH", "DELETE") or path.startswith("/api/v1/ai") or status_code >= 400:
                try:
                    with get_db_cursor(commit=True) as cur:
                        cur.execute(
                            """
                            INSERT INTO audit_logs (user_id, method, path, status_code, ip_address, detail)
                            VALUES (%s::uuid, %s, %s, %s, %s, %s)
                            """,
                            (
                                user_id,
                                method,
                                path[:255],
                                status_code,
                                ip_addr,
                                f"Gateway {method} {path}",
                            ),
                        )
                except Exception as exc:  # Avoid breaking requests if DB isn't initialized yet
                    logger.debug("Audit DB log skipped: %s", exc)
        return response
