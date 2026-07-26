from collections.abc import Generator

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.models.base import Base

# check_same_thread is SQLite-only; PostgreSQL rejects unknown connect args.
_connect_args = {}
if settings.DATABASE_URL.startswith("sqlite"):
    _connect_args = {"check_same_thread": False}

engine = create_engine(
    settings.DATABASE_URL,
    connect_args=_connect_args,
    echo=False,
)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a SQLAlchemy session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Create all tables that don't already exist.

    Safe to call on every startup — ``create_all`` is idempotent.
    """
    # Import models so they register with Base.metadata
    import app.models  # noqa: F401
    Base.metadata.create_all(bind=engine)

    # Migration: add group_id column to existing baseline_configs table
    _migrate_baseline_configs()

    from app.services.metric_group_service import seed_default_groups
    from app.services.baseline_config_service import seed_default_configs

    db = SessionLocal()
    try:
        seed_default_groups(db)
        seed_default_configs(db)
    finally:
        db.close()


def _migrate_baseline_configs() -> None:
    """Add group_id column to baseline_configs if missing (SQLite migration)."""
    inspector = inspect(engine)
    table_names = inspector.get_table_names()
    if "baseline_configs" not in table_names:
        return

    columns = [c["name"] for c in inspector.get_columns("baseline_configs")]
    if "group_id" not in columns:
        with engine.connect() as conn:
            conn.execute(text(
                "ALTER TABLE baseline_configs ADD COLUMN group_id INTEGER "
                "REFERENCES metric_groups(id)"
            ))
            conn.commit()
