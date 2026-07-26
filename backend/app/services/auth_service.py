"""JWT auth service for single-admin-user mode.

Admin credentials are configured via environment variables:
  ADMIN_USERNAME, ADMIN_PASSWORD (plain text, verified at login time)
  JWT_SECRET_KEY, JWT_EXPIRE_MINUTES
"""

import datetime
from datetime import timezone
from zoneinfo import ZoneInfo

from jose import JWTError, jwt
from passlib.hash import bcrypt

from app.core.config import settings

TZ = ZoneInfo("Asia/Shanghai")
ALGORITHM = "HS256"


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.verify(plain, hashed)


def hash_password(plain: str) -> str:
    return bcrypt.hash(plain)


def authenticate(username: str, password: str) -> bool:
    if username != settings.ADMIN_USERNAME:
        return False
    if password != settings.ADMIN_PASSWORD:
        return False
    return True


def create_access_token(username: str) -> str:
    now = datetime.datetime.now(TZ)
    expire = now + datetime.timedelta(minutes=settings.JWT_EXPIRE_MINUTES)
    payload = {
        "sub": username,
        "exp": expire,
        "iat": now,
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=ALGORITHM)


def decode_access_token(token: str) -> str | None:
    try:
        payload = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[ALGORITHM])
        username: str | None = payload.get("sub")
        if username is None:
            return None
        return username
    except JWTError:
        return None
