"""Supabase PostgreSQL connection pool and parameterized SQL helpers."""

from contextlib import contextmanager
import logging
from typing import Generator, Optional
from urllib.parse import urlparse, parse_qsl, urlencode, urlunparse

import psycopg2
from psycopg2.extras import RealDictCursor
from psycopg2.pool import ThreadedConnectionPool

from backend.config import get_settings

logger = logging.getLogger("kakshakeeper.db")

_pool: Optional[ThreadedConnectionPool] = None


def _ensure_sslmode(database_url: str, ssl_mode: str) -> str:
    """Ensure sslmode=require (or configured mode) is present in the PostgreSQL DSN."""
    if not database_url:
        raise RuntimeError(
            "DATABASE_URL is not set. Configure your Supabase PostgreSQL connection string in .env."
        )
    if not database_url.startswith(("postgres://", "postgresql://")):
        raise RuntimeError(
            "Invalid DATABASE_URL. KakshaKeeper strictly requires Supabase PostgreSQL (postgresql://...)."
        )
    parsed = urlparse(database_url)
    query = dict(parse_qsl(parsed.query))
    if "sslmode" not in query and ssl_mode:
        query["sslmode"] = ssl_mode
    new_query = urlencode(query)
    return urlunparse(parsed._replace(query=new_query))


def init_db_pool(minconn: int = 1, maxconn: int = 12) -> ThreadedConnectionPool:
    """Initialize the shared PostgreSQL connection pool."""
    global _pool
    if _pool is not None:
        return _pool
    settings = get_settings()
    dsn = _ensure_sslmode(settings.database_url, settings.db_ssl_mode)
    _pool = ThreadedConnectionPool(
        minconn=minconn,
        maxconn=maxconn,
        dsn=dsn,
        cursor_factory=RealDictCursor,
    )
    logger.info("Initialized Supabase PostgreSQL connection pool.")
    return _pool


def close_db_pool() -> None:
    """Close all pooled database connections on shutdown."""
    global _pool
    if _pool is not None:
        _pool.closeall()
        _pool = None
        logger.info("Closed Supabase PostgreSQL connection pool.")


@contextmanager
def get_db_cursor(commit: bool = False) -> Generator[RealDictCursor, None, None]:
    """Yield a parameterized RealDictCursor from the Supabase PostgreSQL pool."""
    pool = init_db_pool()
    conn = pool.getconn()
    if conn.closed:
        pool.putconn(conn, close=True)
        conn = pool.getconn()

    broken = False
    try:
        with conn.cursor() as cur:
            yield cur
        if commit:
            conn.commit()
    except Exception as exc:
        if isinstance(exc, (psycopg2.OperationalError, psycopg2.InterfaceError)) or conn.closed:
            broken = True
        if not conn.closed:
            try:
                conn.rollback()
            except psycopg2.Error:
                broken = True
        raise
    finally:
        pool.putconn(conn, close=broken or bool(conn.closed))


def check_db_health() -> dict:
    """Verify live Supabase PostgreSQL connectivity."""
    with get_db_cursor(commit=False) as cur:
        cur.execute("SELECT current_database() AS db, NOW() AS server_time;")
        row = cur.fetchone()
    return {
        "status": "connected",
        "database": row["db"],
        "server_time": row["server_time"].isoformat(),
    }
