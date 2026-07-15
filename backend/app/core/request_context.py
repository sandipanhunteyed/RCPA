from __future__ import annotations

from contextvars import ContextVar, Token
from uuid import uuid4

from fastapi import Request

_current_request: ContextVar[Request | None] = ContextVar("current_request", default=None)


def set_current_request(request: Request) -> Token:
    if not getattr(request.state, "request_id", None):
        request.state.request_id = request.headers.get("X-Request-ID") or str(uuid4())
    return _current_request.set(request)


def reset_current_request(token: Token) -> None:
    _current_request.reset(token)


def get_current_request() -> Request | None:
    return _current_request.get()
