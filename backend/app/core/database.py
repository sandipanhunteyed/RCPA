from collections.abc import AsyncGenerator
from typing import Any

from sqlalchemy import create_engine
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings


class AsyncLikeTransaction:
    def __init__(self, transaction: Any) -> None:
        self._transaction = transaction

    async def commit(self) -> None:
        self._transaction.commit()

    async def rollback(self) -> None:
        self._transaction.rollback()


class AsyncLikeSession:
    def __init__(self, session: Session) -> None:
        self._session = session

    def add(self, instance: Any) -> None:
        self._session.add(instance)

    def add_all(self, instances: list[Any]) -> None:
        self._session.add_all(instances)

    async def delete(self, instance: Any) -> None:
        self._session.delete(instance)

    async def scalar(self, statement: Any) -> Any:
        return self._session.scalar(statement)

    async def scalars(self, statement: Any) -> Any:
        return self._session.scalars(statement)

    async def execute(self, statement: Any) -> Any:
        return self._session.execute(statement)

    async def get(self, model: type, ident: Any) -> Any:
        return self._session.get(model, ident)

    async def flush(self) -> None:
        self._session.flush()

    async def commit(self) -> None:
        self._session.commit()

    async def rollback(self) -> None:
        self._session.rollback()

    async def refresh(self, instance: Any) -> None:
        self._session.refresh(instance)

    async def close(self) -> None:
        self._session.close()

    async def begin_nested(self) -> AsyncLikeTransaction:
        return AsyncLikeTransaction(self._session.begin_nested())


if "+pg8000" in settings.database_url or "+psycopg" in settings.database_url:
    engine = create_engine(settings.database_url, pool_pre_ping=True)
    SyncSessionLocal = sessionmaker(engine, expire_on_commit=False, class_=Session)
    AsyncSessionLocal = None
else:
    engine = create_async_engine(settings.database_url, pool_pre_ping=True)
    AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)
    SyncSessionLocal = None


async def get_db() -> AsyncGenerator[AsyncSession | AsyncLikeSession, None]:
    if SyncSessionLocal is not None:
        session = SyncSessionLocal()
        try:
            yield AsyncLikeSession(session)
        finally:
            session.close()
        return
    assert AsyncSessionLocal is not None
    async with AsyncSessionLocal() as session:
        yield session
