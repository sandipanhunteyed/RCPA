from datetime import timedelta
from uuid import uuid4

from app.core.security import create_token, decode_token, hash_password, verify_password


def test_password_hash_and_jwt_roundtrip():
    user_id = uuid4()
    hashed = hash_password("secret123")
    assert verify_password("secret123", hashed)
    token = create_token(user_id, "access", timedelta(minutes=5))
    assert decode_token(token, "access") == user_id
