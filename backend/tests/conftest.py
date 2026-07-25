"""Shared pytest fixtures for Sentinel backend tests."""

import os
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

# Override database URL to use a test-specific file BEFORE any imports
os.environ["DATABASE_URL"] = "sqlite:///./test_sentinel.db"

from app.main import app  # noqa: E402
from app.core.database import get_db  # noqa: E402
from app.models.base import Base  # noqa: E402

TEST_DATABASE_URL = "sqlite:///./test_sentinel.db"

test_engine = create_engine(
    TEST_DATABASE_URL,
    connect_args={"check_same_thread": False},
    echo=False,
)

TestSessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=test_engine,
)


@pytest.fixture(scope="session", autouse=True)
def setup_db():
    """Create all tables once for the test session, drop after."""
    # Import all models so they register with Base.metadata
    import app.models  # noqa: F401
    Base.metadata.create_all(bind=test_engine)
    yield
    Base.metadata.drop_all(bind=test_engine)
    # Clean up the test database file
    db_path = os.path.join(os.getcwd(), "test_sentinel.db")
    if os.path.exists(db_path):
        os.remove(db_path)


@pytest.fixture
def db():
    """Fresh database session rolled back after each test."""
    connection = test_engine.connect()
    transaction = connection.begin()
    session = TestSessionLocal(bind=connection)

    yield session

    session.close()
    transaction.rollback()
    connection.close()


@pytest.fixture
def client(db):
    """FastAPI TestClient with DB session override."""
    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def sample_site(db):
    """Create a sample site with known token for testing."""
    from app.models.site import Site
    site = Site(
        id=uuid.uuid4().hex,
        name="上海机房",
        region="华东",
        contact="admin@sh.example.com",
        zabbix_version="6.0.15",
        site_token="a" * 32,  # 32-char token to match manifest min_length
        status="active",
    )
    db.add(site)
    db.commit()
    db.refresh(site)
    return site


@pytest.fixture
def sample_site2(db):
    """Create a second sample site."""
    from app.models.site import Site
    site = Site(
        id=uuid.uuid4().hex,
        name="北京机房",
        region="华北",
        contact="admin@bj.example.com",
        zabbix_version="6.0.20",
        site_token="b" * 32,
        status="active",
    )
    db.add(site)
    db.commit()
    db.refresh(site)
    return site
