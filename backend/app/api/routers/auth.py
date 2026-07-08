from datetime import timedelta
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, db_session
from app.core.config import settings
from app.core.security import create_token, decode_token_payload, hash_token, utcnow, verify_password
from app.models.user import RefreshSession, User
from app.schemas.auth import LoginRequest, LogoutRequest, MeResponse, RefreshRequest, TokenResponse
from app.services.audit_service import audit

router = APIRouter(prefix="/auth", tags=["auth"])


def _client_meta(request: Request) -> tuple[str | None, str | None]:
    return request.headers.get("user-agent"), request.client.host if request.client else None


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
    if replaced_by:
        replaced_by.revoked_at = utcnow()
        replaced_by.replaced_by_id = session.id
    access_token = create_token(user.id, "access", timedelta(minutes=settings.access_token_minutes))
    return TokenResponse(access_token=access_token, refresh_token=refresh_token)


@router.post("/login", response_model=TokenResponse)
async def login(data: LoginRequest, request: Request, db: AsyncSession = Depends(db_session)) -> TokenResponse:
    user = await db.scalar(select(User).where(User.email == data.email, User.is_deleted.is_(False)))
    if not user or not user.is_active or not verify_password(data.password, user.hashed_password):
        raise HTTPException(401, "Invalid email or password")
    tokens = await _issue_tokens(db, user, request)
    await audit(db, user.company_id, user.id, "auth_session", None, "login")
    await db.commit()
    return tokens


@router.post("/refresh", response_model=TokenResponse)
async def refresh(data: RefreshRequest, request: Request, db: AsyncSession = Depends(db_session)) -> TokenResponse:
    try:
        payload = decode_token_payload(data.refresh_token, "refresh")
        user_id = UUID(payload["sub"])
        session_id = UUID(payload["sid"])
    except (ValueError, KeyError):
        raise HTTPException(401, "Invalid refresh token")
    session = await db.get(RefreshSession, session_id)
    if not session or session.user_id != user_id or session.revoked_at is not None or session.expires_at <= utcnow() or session.token_hash != hash_token(data.refresh_token):
        raise HTTPException(401, "Invalid refresh token")
    user = await db.get(User, user_id)
    if not user or not user.is_active or user.is_deleted:
        raise HTTPException(401, "Inactive user")
    tokens = await _issue_tokens(db, user, request, replaced_by=session)
    await audit(db, user.company_id, user.id, "auth_session", session.id, "refresh_rotate")
    await db.commit()
    return tokens


@router.post("/logout")
async def logout_current(data: LogoutRequest, db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
    if data.refresh_token:
        try:
            payload = decode_token_payload(data.refresh_token, "refresh")
            session_id = UUID(payload["sid"])
        except (ValueError, KeyError):
            raise HTTPException(401, "Invalid refresh token")
        session = await db.get(RefreshSession, session_id)
        if session and session.user_id == user.id and session.revoked_at is None:
            session.revoked_at = utcnow()
    await audit(db, user.company_id, user.id, "auth_session", None, "logout")
    await db.commit()
    return {"ok": True}


@router.post("/logout-all")
async def logout_all(db: AsyncSession = Depends(db_session), user: User = Depends(current_user)) -> dict[str, bool]:
    await db.execute(update(RefreshSession).where(RefreshSession.user_id == user.id, RefreshSession.revoked_at.is_(None)).values(revoked_at=utcnow()))
    await audit(db, user.company_id, user.id, "auth_session", None, "logout_all")
    await db.commit()
    return {"ok": True}


@router.get("/me", response_model=MeResponse)
async def me(user: User = Depends(current_user)) -> MeResponse:
    return MeResponse(id=user.id, company_id=user.company_id, name=user.name, email=user.email, role=user.role.code, permissions=[p.code for p in user.role.permissions])