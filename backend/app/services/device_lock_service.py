from fastapi import HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import Company, User


async def verify_and_bind_device_imei(db: AsyncSession, user: User, request: Request | None) -> None:
    if request is None:
        return
    if not getattr(user, "device_lock_enabled", True):
        return
    company = await db.scalar(select(Company).where(Company.id == user.company_id))
    if company is not None and not getattr(company, "imei_lock_enabled", True):
        return

    incoming = (request.headers.get("X-Device-IMEI") or "").strip()
    registered = (getattr(user, "registered_device_imei", None) or "").strip()

    if registered:
        if not incoming:
            raise HTTPException(
                403,
                "Device IMEI verification required. Please set your Device IMEI in the app or contact admin.",
            )
        if incoming != registered:
            masked = f"{registered[:4]}***{registered[-2:]}" if len(registered) > 6 else "***"
            raise HTTPException(
                403,
                f"Device IMEI mismatch. Account is locked to device {masked}. False visit blocked; contact admin to reset.",
            )
    elif incoming:
        user.registered_device_imei = incoming[:80]
        await db.flush()
