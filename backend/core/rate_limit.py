"""Sliding-window rate limiter enforced across the KakshaKeeper API Gateway."""

from collections import defaultdict, deque
import threading
import time
from typing import Deque, Dict

from fastapi import HTTPException, Request, status

from backend.config import get_settings


class SlidingWindowRateLimiter:
    """Thread-safe in-process sliding-window rate limiter per IP/client."""

    def __init__(self) -> None:
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str, limit: int, window_seconds: int = 60) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                retry_after = max(1, int(window_seconds - (now - bucket[0])))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Rate limit exceeded. Please wait briefly before retrying.",
                    headers={"Retry-After": str(retry_after)},
                )
            bucket.append(now)


rate_limiter = SlidingWindowRateLimiter()


def enforce_rate_limit(request: Request) -> None:
    """FastAPI Gateway dependency applying per-client rate limiting."""
    settings = get_settings()
    client_ip = request.client.host if request.client else "unknown"
    auth_header = request.headers.get("authorization", "")
    key = f"{client_ip}:{auth_header[-16:]}" if auth_header else client_ip
    rate_limiter.check(key=key, limit=settings.rate_limit_per_minute, window_seconds=60)
