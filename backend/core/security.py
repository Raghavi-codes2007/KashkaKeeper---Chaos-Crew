"""Authentication, password hashing, JWT tokens, and RBAC dependencies."""

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import secrets
from typing import Callable, Dict, Any
import uuid

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt

from backend.config import get_settings
from backend.database import get_db_cursor

try:
    import bcrypt
except ImportError:  # pragma: no cover
    bcrypt = None

bearer_scheme = HTTPBearer(auto_error=False)

VALID_ROLES = ("Student", "Faculty", "Maintenance", "Staff", "Admin")
STAFF_LIKE_ROLES = ("Maintenance", "Staff", "Admin", "Faculty")


def hash_password(password: str) -> str:
    """Hash a plaintext password securely with bcrypt (or PBKDF2 fallback)."""
    if bcrypt is not None:
        hashed = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=12))
        return hashed.decode("utf-8")
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 200_000)
    return f"pbkdf2_sha256${salt}${digest.hex()}"


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plaintext password against its stored hash."""
    if not password_hash:
        return False
    if password_hash.startswith("$2") and bcrypt is not None:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    if password_hash.startswith("pbkdf2_sha256$"):
        _, salt, expected_hex = password_hash.split("$", 2)
        digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 200_000)
        return hmac.compare_digest(digest.hex(), expected_hex)
    return False


def create_access_token(user_id: str, email: str, role: str) -> str:
    """Create a signed JWT token for an authenticated KakshaKeeper user."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "email": email,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.jwt_expire_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> Dict[str, Any]:
    """Decode and validate a JWT access token."""
    settings = get_settings()
    try:
        return jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
        )
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        ) from exc


def validate_uuid(value: str, field_name: str = "ID") -> str:
    """Validate that a string is a valid UUID, raising HTTP 400 otherwise."""
    try:
        return str(uuid.UUID(str(value)))
    except (ValueError, AttributeError, TypeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid {field_name} format (expected UUID).",
        ) from exc


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
) -> Dict[str, Any]:
    """Validate Bearer JWT and load the live user record from Supabase PostgreSQL."""
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    payload = decode_access_token(credentials.credentials)
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication payload.",
        )
    try:
        user_id = str(uuid.UUID(str(user_id)))
    except (ValueError, AttributeError, TypeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication payload.",
        ) from exc
    with get_db_cursor(commit=False) as cur:
        cur.execute(
            """
            SELECT id::text, name, email, role, department, notification_prefs, created_at
            FROM users_roles
            WHERE id = %s::uuid
            """,
            (user_id,),
        )
        user = cur.fetchone()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found.",
        )
    return dict(user)


def require_roles(*allowed_roles: str) -> Callable:
    """FastAPI dependency factory enforcing RBAC role authorization."""
    allowed = set(allowed_roles)

    def _role_checker(user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
        if user["role"] not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied for role '{user['role']}'. Required: {', '.join(sorted(allowed))}.",
            )
        return user

    return _role_checker
