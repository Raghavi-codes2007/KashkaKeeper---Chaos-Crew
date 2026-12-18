"""KakshaKeeper FastAPI Modular Monolith & API Gateway entrypoint."""

from contextlib import asynccontextmanager
import logging
from pathlib import Path

from fastapi import APIRouter, Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.config import get_settings
from backend.core.audit import AuditLoggingMiddleware
from backend.core.rate_limit import enforce_rate_limit
from backend.database import check_db_health, close_db_pool, init_db_pool
from backend.routers import (
    ai,
    auth,
    bookings,
    classrooms,
    dashboard,
    maintenance,
    messages,
    notifications,
    reports,
    staff,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("kakshakeeper")

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize and gracefully close the Supabase PostgreSQL connection pool."""
    settings = get_settings()
    if settings.database_url:
        try:
            init_db_pool()
        except Exception as exc:
            logger.warning("Database pool init deferred: %s", exc)
    else:
        logger.warning("DATABASE_URL is empty. Configure Supabase PostgreSQL in .env before serving traffic.")
    yield
    close_db_pool()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="KakshaKeeper API Gateway",
        description="Integrated Campus Classroom and Maintenance Management System",
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list or ["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_middleware(AuditLoggingMiddleware)

    # Centralized API Gateway router (/api/v1) enforcing rate limiting & audit logging
    gateway = APIRouter(prefix="/api/v1", dependencies=[Depends(enforce_rate_limit)])

    @gateway.get("/health", tags=["System"])
    def health_check():
        db_status = check_db_health()
        return {"app": "KakshaKeeper", "status": "ok", "database": db_status}

    @gateway.get("/config/public", tags=["System"])
    def public_config():
        return {
            "app_name": "KakshaKeeper",
            "google_maps_api_key": settings.google_maps_api_key,
            "campus_center_lat": settings.campus_center_lat,
            "campus_center_lng": settings.campus_center_lng,
            "campus_name": settings.campus_name,
        }

    gateway.include_router(auth.router)
    gateway.include_router(dashboard.router)
    gateway.include_router(classrooms.router)
    gateway.include_router(bookings.router)
    gateway.include_router(maintenance.router)
    gateway.include_router(staff.router)
    gateway.include_router(messages.router)
    gateway.include_router(notifications.router)
    gateway.include_router(ai.router)
    gateway.include_router(reports.router)

    app.include_router(gateway)

    if FRONTEND_DIR.exists():
        app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")

        @app.get("/", include_in_schema=False)
        def serve_index():
            return FileResponse(str(FRONTEND_DIR / "index.html"))

    return app


app = create_app()
