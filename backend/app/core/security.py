from datetime import datetime, timedelta, timezone
from hashlib import sha256
from uuid import UUID

import jwt
from passlib.context import CryptContext

from app.core.config import settings

ALGORITHM = "HS256"
pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto", pbkdf2_sha256__rounds=390000)


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    return pwd_context.verify(password, hashed)


def hash_token(token: str) -> str:
    return sha256(token.encode("utf-8")).hexdigest()


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def create_token(subject: UUID, token_type: str, expires_delta: timedelta, session_id: UUID | None = None) -> str:
    now = utcnow()
    payload = {"sub": str(subject), "type": token_type, "iat": now, "exp": now + expires_delta}
    if session_id:
        payload["sid"] = str(session_id)
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)


def decode_token_payload(token: str, expected_type: str) -> dict:
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[ALGORITHM])
    except jwt.PyJWTError as exc:
        raise ValueError("Invalid token") from exc
    if payload.get("type") != expected_type or not payload.get("sub"):
        raise ValueError("Invalid token")
    return payload


def decode_token(token: str, expected_type: str) -> UUID:
    payload = decode_token_payload(token, expected_type)
    return UUID(payload["sub"])