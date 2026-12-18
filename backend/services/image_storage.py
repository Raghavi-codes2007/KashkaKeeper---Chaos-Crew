"""Persistent Image Storage service backed by Supabase Storage."""

from pathlib import Path
import re
import uuid
import httpx
from fastapi import HTTPException, UploadFile, status

from backend.config import get_settings

ALLOWED_MIME_TYPES = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}
MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB


def _validate_image_magic(content: bytes, content_type: str) -> bool:
    """Verify file magic bytes match claimed image MIME type."""
    if content_type in ("image/jpeg", "image/jpg"):
        return content.startswith(b"\xff\xd8\xff")
    if content_type == "image/png":
        return content.startswith(b"\x89PNG\r\n\x1a\n")
    if content_type == "image/webp":
        return len(content) >= 12 and content[:4] == b"RIFF" and content[8:12] == b"WEBP"
    return False


async def upload_maintenance_image(file: UploadFile, reporter_id: str) -> str:
    """Validate and upload a maintenance photo to Supabase Storage."""
    content_type = (file.content_type or "").lower().strip()
    if content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Allowed types: JPEG, PNG, WebP.",
        )

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image file is empty.",
        )
    if len(raw_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Image exceeds the 5 MB maximum upload limit.",
        )
    if not _validate_image_magic(raw_bytes, content_type):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File contents do not match a valid JPEG, PNG, or WebP image.",
        )

    settings = get_settings()
    supabase_url = (settings.supabase_url or "").strip()
    service_key = (settings.supabase_service_role_key or "").strip()
    if (
        not supabase_url
        or "<your-project-ref>" in supabase_url
        or not supabase_url.startswith(("http://", "https://"))
        or not service_key
        or service_key.startswith("your-")
    ):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Persistent Image Storage is not configured. Set valid SUPABASE_URL and "
                "SUPABASE_SERVICE_ROLE_KEY in .env to enable photo uploads."
            ),
        )

    ext = ALLOWED_MIME_TYPES[content_type]
    raw_stem = Path(file.filename or "issue").stem[:40]
    safe_stem = re.sub(r"[^A-Za-z0-9._-]", "_", raw_stem).strip("_") or "issue"
    object_path = f"issues/{reporter_id}/{uuid.uuid4().hex}_{safe_stem}{ext}"
    base_url = supabase_url.rstrip("/")
    bucket = settings.supabase_storage_bucket
    headers = {
        "Authorization": f"Bearer {service_key}",
        "apikey": service_key,
    }

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            upload_url = f"{base_url}/storage/v1/object/{bucket}/{object_path}"
            resp = await client.post(
                upload_url,
                content=raw_bytes,
                headers={**headers, "Content-Type": content_type, "x-upsert": "true"},
            )

            # Create public bucket automatically if it does not exist yet
            if resp.status_code in (400, 404) and "bucket" in resp.text.lower():
                await client.post(
                    f"{base_url}/storage/v1/bucket",
                    json={"id": bucket, "name": bucket, "public": True},
                    headers={**headers, "Content-Type": "application/json"},
                )
                resp = await client.post(
                    upload_url,
                    content=raw_bytes,
                    headers={**headers, "Content-Type": content_type, "x-upsert": "true"},
                )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Supabase Storage connection error: {exc}",
        ) from exc

    if resp.status_code not in (200, 201):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Supabase Storage upload failed ({resp.status_code}): {resp.text[:240]}",
        )

    return f"{base_url}/storage/v1/object/public/{bucket}/{object_path}"
