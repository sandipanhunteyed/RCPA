from datetime import date, timedelta
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session, require_permissions
from app.core.config import settings
from pydantic import BaseModel, Field
from app.core.security import create_token, decode_token_payload, hash_password, hash_token, utcnow, verify_password
from app.models.user import Company, RefreshSession, User
from app.schemas.auth import LoginRequest, LogoutRequest, MeResponse, RefreshRequest, RefreshSessionRead, TokenResponse
from app.services.audit_service import audit
from app.services.device_lock_service import verify_and_bind_device_imei

router = APIRouter(prefix="/auth", tags=["auth"])


def _client_meta(request: Request) -> tuple[str | None, str | None]:
    return request.headers.get("user-agent"), request.client.host if request.client else None


def _serialize_session(session: RefreshSession) -> RefreshSessionRead:
    return RefreshSessionRead(
        id=session.id,
        user_id=session.user_id,
        user_name=session.user.name if session.user else "Unknown user",
        user_email=session.user.email if session.user else "",
        role_name=session.user.role.name if session.user and session.user.role else None,
        ip_address=session.ip_address,
        user_agent=session.user_agent,
        created_at=session.created_at.isoformat(),
        expires_at=session.expires_at.isoformat(),
        revoked_at=session.revoked_at.isoformat() if session.revoked_at else None,
        is_active=session.revoked_at is None and session.expires_at > utcnow(),
    )


async def _issue_tokens(db: AsyncSession, user: User, request: Request, replaced_by: RefreshSession | None = None) -> TokenResponse:
    session_id = uuid4()
    refresh_expires = utcnow() + timedelta(days=settings.refresh_token_days)
    refresh_token = create_token(user.id, "refresh", timedelta(days=settings.refresh_token_days), session_id=session_id)
    user_agent, ip_address = _client_meta(request)
    session = RefreshSession(
        id=session_id,
        company_id=user.company_id,
        user_id=user.id,
        token_hash=hash_token(refresh_token),
        expires_at=refresh_expires,
        user_agent=user_agent,
        ip_address=ip_address,
    )
    db.add(session)
    await db.flush()
    request.state.session_id = str(session.id)
    if replaced_by:
        replaced_by.revoked_at = utcnow()
        replaced_by.replaced_by_id = session.id
    access_token = create_token(user.id, "access", timedelta(minutes=settings.access_token_minutes), session_id=session.id)
    return TokenResponse(access_token=access_token, refresh_token=refresh_token)


@router.post("/login", response_model=TokenResponse)
async def login(data: LoginRequest, request: Request, db: AsyncSession = Depends(db_session)) -> TokenResponse:
    user = await db.scalar(select(User).where(User.email == data.email, User.is_deleted.is_(False)))
    if not user or not user.is_active or not verify_password(data.password, user.hashed_password):
        await audit(
            db,
            user.company_id if user else None,
            user.id if user else None,
            "auth_session",
            None,
            "login_failed",
            after={"email": data.email},
            request=request,
            status="failed",
            error_message="Invalid email or password",
            description="Login attempt failed",
        )
        await db.commit()
        raise HTTPException(401, "Invalid email or password")
    company = await db.get(Company, user.company_id)
    if company and not (user.role and user.role.code == "super_admin"):
        if company.is_deleted or not company.is_active or company.subscription_status in {"suspended", "expired"}:
            raise HTTPException(403, "Your company subscription is suspended, expired, or inactive. Contact platform support.")
        if company.subscription_expiry_date and company.subscription_expiry_date < date.today():
            raise HTTPException(403, "Your company subscription has expired. Contact platform support.")
    if user.role and user.role.code == "field_staff":
        await verify_and_bind_device_imei(db, user, request)
    tokens = await _issue_tokens(db, user, request)
    await audit(db, user.company_id, user.id, "auth_session", None, "login", request=request, description="User login succeeded")
    await db.commit()
    return tokens


@router.post("/refresh", response_model=TokenResponse)
async def refresh(data: RefreshRequest, request: Request, db: AsyncSession = Depends(db_session)) -> TokenResponse:
    try:
        payload = decode_token_payload(data.refresh_token, "refresh")
        user_id = UUID(payload["sub"])
        session_id = UUID(payload["sid"])
    except (ValueError, KeyError):
        await audit(
            db,
            None,
            None,
            "auth_session",
            None,
            "refresh_invalid",
            request=request,
            status="failed",
            error_message="Invalid refresh token",
            description="Refresh token validation failed",
        )
        await db.commit()
        raise HTTPException(401, "Invalid refresh token")
    session = await db.get(RefreshSession, session_id)
    if not session or session.user_id != user_id or session.revoked_at is not None or session.expires_at <= utcnow() or session.token_hash != hash_token(data.refresh_token):
        await audit(
            db,
            session.company_id if session else None,
            user_id if session else None,
            "auth_session",
            session_id,
            "refresh_invalid",
            request=request,
            status="failed",
            error_message="Invalid refresh token",
            description="Refresh token validation failed",
        )
        await db.commit()
        raise HTTPException(401, "Invalid refresh token")
    user = await db.get(User, user_id)
    if not user or not user.is_active or user.is_deleted:
        raise HTTPException(401, "Inactive user")
    tokens = await _issue_tokens(db, user, request, replaced_by=session)
    await audit(db, user.company_id, user.id, "auth_session", session.id, "refresh_rotate", request=request, description="Refresh token rotated")
    await db.commit()
    return tokens


@router.post("/logout")
async def logout_current(data: LogoutRequest, request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
    if data.refresh_token:
        try:
            payload = decode_token_payload(data.refresh_token, "refresh")
            session_id = UUID(payload["sid"])
        except (ValueError, KeyError):
            raise HTTPException(401, "Invalid refresh token")
        session = await db.get(RefreshSession, session_id)
        if session and session.user_id == user.id and session.revoked_at is None:
            session.revoked_at = utcnow()
    await audit(db, user.company_id, user.id, "auth_session", None, "logout", request=request, description="User logged out current device")
    await db.commit()
    return {"ok": True}


@router.post("/logout-all")
async def logout_all(request: Request, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
    await db.execute(update(RefreshSession).where(RefreshSession.user_id == user.id, RefreshSession.revoked_at.is_(None)).values(revoked_at=utcnow()))
    await audit(db, user.company_id, user.id, "auth_session", None, "logout_all", request=request, description="User logged out all devices")
    await db.commit()
    return {"ok": True}


@router.get("/sessions", response_model=list[RefreshSessionRead])
async def list_sessions(
    user_id: UUID | None = None,
    include_revoked: bool = False,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("users.manage")),
) -> list[RefreshSessionRead]:
    stmt = select(RefreshSession).join(RefreshSession.user).where(
        RefreshSession.company_id == user.company_id,
        User.is_deleted.is_(False),
    )
    if user_id:
        stmt = stmt.where(RefreshSession.user_id == user_id)
    if not include_revoked:
        stmt = stmt.where(RefreshSession.revoked_at.is_(None), RefreshSession.expires_at > utcnow())
    sessions = list((await db.scalars(stmt.order_by(RefreshSession.created_at.desc()))).all())
    return [_serialize_session(session) for session in sessions]


@router.post("/sessions/{session_id}/revoke")
async def revoke_session(
    session_id: UUID,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(require_permissions("users.manage")),
) -> dict[str, bool]:
    session = await db.get(RefreshSession, session_id)
    if not session or session.company_id != user.company_id:
        raise HTTPException(404, "Session not found")
    if session.revoked_at is None:
        session.revoked_at = utcnow()
        await audit(db, user.company_id, user.id, "auth_session", session.id, "revoke", request=request, description="Admin revoked refresh session")
        await db.commit()
    return {"ok": True}


@router.get("/me", response_model=MeResponse)
async def me(user: User = Depends(current_user)) -> MeResponse:
    company = user.company
    enabled_modules = list(company.enabled_modules or []) if company else []
    if user.role.code == "super_admin":
        from app.core.entitlements import ALL_SAAS_MODULES
        enabled_modules = list(ALL_SAAS_MODULES)
        effective_perms = sorted(user.effective_permission_codes)
    else:
        from app.api.deps import has_module_access
        effective_perms = sorted(
            p for p in user.effective_permission_codes if has_module_access(user, p.split(".", 1)[0])
        )
    return MeResponse(
        id=user.id,
        company_id=user.company_id,
        name=user.name,
        email=user.email,
        role=user.role.code,
        permissions=effective_perms,
        enabled_modules=enabled_modules,
        subscription_plan=company.subscription_plan if company else "standard",
        subscription_status=company.subscription_status if company else "active",
        subscription_expiry_date=company.subscription_expiry_date if company else None,
        user_limit=company.user_limit if company else 50,
        storage_limit_mb=company.storage_limit_mb if company else 1024,
    )


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=6, max_length=128)


@router.post("/change-password")
async def change_password(
    data: ChangePasswordRequest,
    request: Request,
    db: AsyncSession = Depends(db_session),
    user: User = Depends(current_user),
) -> dict[str, bool]:
    if not verify_password(data.current_password, user.hashed_password):
        raise HTTPException(400, "Current password is incorrect")
    user.hashed_password = hash_password(data.new_password)
    await audit(db, user.company_id, user.id, "users", user.id, "change_password", request=request, description="User changed own password")
    await db.commit()
    return {"ok": True}
