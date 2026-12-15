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


from app.core.entitlements import ALL_SAAS_MODULES

MODULE_ALIASES: dict[str, str] = {
    "survey": "rcpa",
    "hospitals": "doctors",
    "specialities": "doctors",
    "degrees": "doctors",
    "product_prices": "products",
    "workforce": "users",
    "roles": "users",
    "audit_logs": "settings",
    "templates": "settings",
    "master_requests": "doctors",
    "nearby": "gps_tracking",
    "location_intelligence": "gps_tracking",
    "location_quality": "gps_tracking",
    "reminders": "notifications",
    "imports": "settings",
    "exports": "reports",
    "profile": "dashboard",
}


def has_module_access(user: User, module_key: str) -> bool:
    if user.role and user.role.code == RoleCode.SUPER_ADMIN.value:
        return True
    company = getattr(user, "company", None)
    if not company:
        return True
    normalized = MODULE_ALIASES.get(module_key, module_key)
    enabled = set(company.enabled_modules or [])
    if normalized not in ALL_SAAS_MODULES:
        return True
    return normalized in enabled


def require_module(module_key: str) -> Callable:
    async def dependency(user: User = Depends(current_user)) -> User:
        if not has_module_access(user, module_key):
            raise HTTPException(403, f"Module '{module_key}' is not enabled in your company subscription")
        return user

    return dependency


def has_permission(user: User, *permissions: str) -> bool:
    if user.role and user.role.code == RoleCode.SUPER_ADMIN.value:
        return True
    effective = user.effective_permission_codes
    for perm in permissions:
        module = perm.split(".", 1)[0]
        if not has_module_access(user, module):
            continue
        if perm in effective or f"{module}.manage" in effective:
            return True
    return False


def require_permissions(*permissions: str, roles: tuple[RoleCode, ...] = ()) -> Callable:
    async def dependency(user: User = Depends(current_user)) -> User:
        if user.role.code == RoleCode.SUPER_ADMIN.value:
            return user
        if roles and user.role.code in {role.value for role in roles}:
            return user
        if permissions and all(has_permission(user, perm) for perm in permissions):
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
