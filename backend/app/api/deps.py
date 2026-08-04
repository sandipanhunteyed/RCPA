import uuid
from collections.abc import AsyncGenerator, Callable
from uuid import UUID

from fastapi import Depends, Header, HTTPException, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import decode_token, decode_token_payload
from app.models.user import RoleCode, User


async def db_session() -> AsyncGenerator[AsyncSession, None]:
    async for session in get_db():
        yield session


async def current_user(request: Request, authorization: str | None = Header(default=None), db: AsyncSession = Depends(db_session)) -> User:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Missing bearer token")
    token = authorization.split(" ", 1)[1]
    try:
        user_id = decode_token(token, "access")
        payload = decode_token_payload(token, "access")
    except ValueError:
        raise HTTPException(401, "Invalid token")
    if payload.get("sid"):
        try:
            request.state.session_id = str(UUID(payload["sid"]))
        except Exception:
            request.state.session_id = None
    user = await db.get(User, user_id)
    if not user or not user.is_active or user.is_deleted or not user.role or not user.role.is_active:
        raise HTTPException(401, "Inactive user")
    return user


def require_roles(*roles: RoleCode) -> Callable:
    async def dependency(user: User = Depends(current_user)) -> User:
        if user.role.code == RoleCode.SUPER_ADMIN.value or user.role.code in {role.value for role in roles}:
            return user
        raise HTTPException(403, "Insufficient permissions")

    return dependency


def require_permissions(*permissions: str, roles: tuple[RoleCode, ...] = ()) -> Callable:
    async def dependency(user: User = Depends(current_user)) -> User:
        if user.role.code == RoleCode.SUPER_ADMIN.value:
            return user
        if roles and user.role.code in {role.value for role in roles}:
            return user
        user_permissions = {permission.code for permission in user.role.permissions}
        if permissions and set(permissions).issubset(user_permissions):
            return user
        raise HTTPException(403, "Insufficient permissions")

    return dependency


def assert_role(user: User, *roles: RoleCode) -> None:
    if user.role.code == RoleCode.SUPER_ADMIN.value:
        return
    if user.role.code not in {role.value for role in roles}:
        raise HTTPException(403, "Insufficient permissions")


class ListParams:
    def __init__(
        self,
        page: int = Query(1, ge=1),
        size: int = Query(20, ge=1, le=200),
        search: str | None = None,
        sort: str = "name",
        is_active: bool | None = None,
        is_deleted: bool | None = None,
    ) -> None:
        self.page = page
        self.size = size
        self.search = search
        self.sort = sort
        self.is_active = is_active
        self.is_deleted = is_deleted


def company_filter(user: User) -> uuid.UUID:
    return user.company_id
