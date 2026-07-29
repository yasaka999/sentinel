"""Site service — business logic for site management."""

import secrets
import uuid
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

_UTC = timezone.utc
_CST = ZoneInfo("Asia/Shanghai")

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.alert import Alert
from app.models.import_log import ImportLog
from app.models.site import Site
from app.schemas.site import SiteCreate, SiteSyncStatus, SiteUpdate


# ── CRUD operations ──────────────────────────────────────────────────


def create_site(db: Session, data: SiteCreate) -> Site:
    """Create a new site with auto-generated id and token."""
    site = Site(
        id=uuid.uuid4().hex,
        name=data.name,
        region=data.region,
        contact=data.contact,
        zabbix_version=data.zabbix_version,
        map_lat=data.map_lat,
        map_lng=data.map_lng,
        site_token=secrets.token_hex(16),
    )
    db.add(site)
    db.commit()
    db.refresh(site)
    return site


def get_site(db: Session, site_id: str) -> Site | None:
    """Retrieve a single site by id, or None."""
    return db.get(Site, site_id)


def list_sites(
    db: Session,
    name: str | None = None,
    region: str | None = None,
    status: str | None = None,
    skip: int = 0,
    limit: int = 20,
) -> tuple[list[Site], int]:
    """List sites with optional filters and pagination.

    Returns (items, total) tuple.
    """
    query = db.query(Site)

    if name:
        query = query.filter(Site.name.ilike(f"%{name}%"))
    if region:
        query = query.filter(Site.region == region)
    if status:
        query = query.filter(Site.status == status)

    total = query.count()
    items = query.order_by(Site.created_at.desc()).offset(skip).limit(limit).all()
    return items, total


def update_site(db: Session, site_id: str, data: SiteUpdate) -> Site | None:
    """Partially update site fields. Returns updated site or None."""
    site = db.get(Site, site_id)
    if site is None:
        return None

    update_data = data.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(site, field, value)

    db.commit()
    db.refresh(site)
    return site


def reset_token(db: Session, site_id: str) -> str | None:
    """Generate and persist a new token. Returns the new token or None."""
    site = db.get(Site, site_id)
    if site is None:
        return None

    new_token = secrets.token_hex(16)
    site.site_token = new_token
    db.commit()
    return new_token


def delete_site(db: Session, site_id: str) -> bool:
    """Delete a site and all its associated data. Returns True if deleted, False if not found."""
    site = db.get(Site, site_id)
    if site is None:
        return False

    db.delete(site)
    db.commit()
    return True


# ── Sync status ──────────────────────────────────────────────────────


def get_sync_status(db: Session, site_id: str) -> SiteSyncStatus | None:
    """Compute sync health metrics for a site. Returns None if site not found."""
    site = db.get(Site, site_id)
    if site is None:
        return None

    now = datetime.now(ZoneInfo("Asia/Shanghai"))

    # Data delay: minutes since last import
    data_delay_minutes: int | None = None
    if site.last_import_at is not None:
        delta = now - site.last_import_at
        data_delay_minutes = int(delta.total_seconds() / 60)

    # Active alerts: problem + ack
    active_alerts_count: int = (
        db.query(func.count(Alert.alert_id))
        .filter(
            Alert.site_id == site_id,
            Alert.status.in_(["problem", "ack"]),
        )
        .scalar()
        or 0
    )

    # Success rate last 7 days
    seven_days_ago = now - timedelta(days=7)
    total_imports: int = (
        db.query(func.count(ImportLog.id))
        .filter(
            ImportLog.site_id == site_id,
            ImportLog.imported_at >= seven_days_ago,
        )
        .scalar()
        or 0
    )
    success_imports: int = (
        db.query(func.count(ImportLog.id))
        .filter(
            ImportLog.site_id == site_id,
            ImportLog.imported_at >= seven_days_ago,
            ImportLog.status == "success",
        )
        .scalar()
        or 0
    )
    success_rate_7d: float = (
        round(success_imports / total_imports, 4) if total_imports > 0 else 0.0
    )

    return SiteSyncStatus(
        site_id=site.id,
        name=site.name,
        status=site.status,
        last_import_at=site.last_import_at.replace(tzinfo=_UTC) if site.last_import_at and site.last_import_at.tzinfo is None else site.last_import_at,
        last_bundle_seq=site.last_bundle_seq,
        data_delay_minutes=data_delay_minutes,
        active_alerts_count=active_alerts_count,
        success_rate_7d=success_rate_7d,
    )
