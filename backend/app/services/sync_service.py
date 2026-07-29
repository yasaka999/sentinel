"""Sync monitoring service — business logic for sync health metrics."""

import datetime
from datetime import timezone
from zoneinfo import ZoneInfo

from sqlalchemy import extract, func
from sqlalchemy.orm import Session

from app.models.import_log import ImportLog
from app.models.site import Site
from app.schemas.sync import (
    SyncOverview,
    SyncSiteStatus,
    SyncTimelinePoint,
    SyncTimelineResponse,
)

# Timezone used for "today" boundaries — adjust per deployment
TZ = ZoneInfo("Asia/Shanghai")


# ── helpers ───────────────────────────────────────────────────────────


def _format_relative_time(dt: datetime.datetime | None) -> str:
    """Return a human-readable relative time label in Chinese."""
    if dt is None:
        return "失联"
    now = datetime.datetime.now(TZ)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    delta = now - dt
    minutes = int(delta.total_seconds() / 60)
    if minutes < 1:
        return "刚刚"
    if minutes < 60:
        return f"{minutes}分钟前"
    hours = minutes // 60
    if hours < 24:
        return f"{hours}小时前"
    days = hours // 24
    return f"{days}天前"


def _format_delay(minutes: int | None) -> str:
    """Return a short data-delay label."""
    if minutes is None:
        return "失联"
    if minutes < 60:
        return f"{minutes}min"
    hours = minutes // 60
    if hours < 24:
        return f"{hours}h"
    days = hours // 24
    return f"{days}d"


def _compute_status(
    data_delay_minutes: int | None,
    success_rate: float,
    today_total: int,
) -> str:
    """Determine site status based on PRD thresholds.

    Returns one of: "ok", "warning", "critical", "lost".
    """
    if data_delay_minutes is None or data_delay_minutes > 1440:
        return "lost"
    if success_rate < 80 and today_total > 0:
        return "critical"
    if data_delay_minutes > 120:
        return "warning"
    return "ok"


def _status_label(status: str) -> str:
    """Map internal status to Chinese display label."""
    return {"ok": "正常", "warning": "延迟", "critical": "异常", "lost": "失联"}.get(
        status, "未知"
    )


def _derive_level(site: Site) -> str:
    """Heuristic level based on site name for MVP display purposes."""
    name = (site.name or "").lower()
    if "上海" in name or "北京" in name:
        return "P0"
    if "广州" in name or "成都" in name or "深圳" in name:
        return "P1"
    return "P2"


# ── per-site status ───────────────────────────────────────────────────


def _compute_site_status(db: Session, site: Site, today_start) -> SyncSiteStatus:
    """Compute sync status for a single site. Factored out for reuse."""
    now = datetime.datetime.now(TZ)

    # ----- data delay --------------------------------------------------
    data_delay_minutes: int | None = None
    if site.last_import_at is not None:
        lt = site.last_import_at
        if lt.tzinfo is None:
            lt = lt.replace(tzinfo=timezone.utc)
        data_delay_minutes = int((now - lt).total_seconds() / 60)

    # ----- today's import stats ---------------------------------------
    today_logs = (
        db.query(ImportLog)
        .filter(
            ImportLog.site_id == site.id,
            ImportLog.imported_at >= today_start,
        )
    )
    today_total: int = today_logs.count()
    today_success: int = today_logs.filter(ImportLog.status == "success").count()
    today_failed: int = today_total - today_success

    success_rate: float = (
        round(today_success / today_total * 100, 2) if today_total > 0 else 100.0
    )

    # ----- sequence gap ------------------------------------------------
    seq_gap: int = 0
    seq_continuous: bool = True
    if site.last_bundle_seq and site.last_bundle_seq > 0:
        actual_count: int = (
            db.query(func.count(ImportLog.id))
            .filter(
                ImportLog.site_id == site.id,
                ImportLog.bundle_seq <= site.last_bundle_seq,
            )
            .scalar()
            or 0
        )
        seq_gap = max(0, site.last_bundle_seq - actual_count)
        seq_continuous = seq_gap == 0

    # ----- status determination ---------------------------------------
    status = _compute_status(data_delay_minutes, success_rate, today_total)

    return SyncSiteStatus(
        site_id=site.id,
        site_name=site.name,
        region=site.region or "",
        level=_derive_level(site),
        channel="Web上传",
        last_sync=_format_relative_time(site.last_import_at),
        last_sync_at=site.last_import_at.replace(tzinfo=timezone.utc) if site.last_import_at and site.last_import_at.tzinfo is None else site.last_import_at,
        data_delay_minutes=data_delay_minutes,
        data_delay_label=_format_delay(data_delay_minutes),
        last_bundle_seq=site.last_bundle_seq or None,
        seq_gap=seq_gap,
        seq_continuous=seq_continuous,
        today_package_count=today_total,
        today_success_count=today_success,
        today_failed_count=today_failed,
        success_rate=success_rate,
        status=status,
        status_label=_status_label(status),
    )


# ── public API ────────────────────────────────────────────────────────


def get_sync_overview(db: Session) -> SyncOverview:
    """Compute aggregate sync metrics across all active sites."""
    sites = db.query(Site).filter(Site.status == "active").all()

    now = datetime.datetime.now(TZ)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)

    site_statuses: list[SyncSiteStatus] = [
        _compute_site_status(db, site, today_start) for site in sites
    ]

    # Aggregate counters
    today_total_packages = sum(s.today_package_count for s in site_statuses)
    today_success_packages = sum(s.today_success_count for s in site_statuses)
    today_failed_packages = sum(s.today_failed_count for s in site_statuses)
    total_seq_gaps = sum(s.seq_gap for s in site_statuses)

    overall_success_rate: float = (
        round(today_success_packages / today_total_packages * 100, 2)
        if today_total_packages > 0
        else 100.0
    )

    # Max delay
    max_delay_minutes: int | None = None
    max_delay_site: str | None = None
    for s in site_statuses:
        if s.data_delay_minutes is not None and (
            max_delay_minutes is None or s.data_delay_minutes > max_delay_minutes
        ):
            max_delay_minutes = s.data_delay_minutes
            max_delay_site = s.site_name

    # Status counts
    normal_sites = sum(1 for s in site_statuses if s.status == "ok")
    warning_sites = sum(1 for s in site_statuses if s.status == "warning")
    critical_sites = sum(1 for s in site_statuses if s.status == "critical")
    lost_sites = sum(1 for s in site_statuses if s.status == "lost")

    return SyncOverview(
        today_total_packages=today_total_packages,
        today_success_packages=today_success_packages,
        today_failed_packages=today_failed_packages,
        overall_success_rate=overall_success_rate,
        max_delay_minutes=max_delay_minutes,
        max_delay_site=max_delay_site,
        total_seq_gaps=total_seq_gaps,
        normal_sites=normal_sites,
        warning_sites=warning_sites,
        critical_sites=critical_sites,
        lost_sites=lost_sites,
        site_statuses=site_statuses,
    )


def get_site_sync_status(db: Session, site_id: str) -> SyncSiteStatus | None:
    """Compute sync health for a single site."""
    site = db.get(Site, site_id)
    if site is None:
        return None

    now = datetime.datetime.now(TZ)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    return _compute_site_status(db, site, today_start)


def get_sync_timeline(
    db: Session, site_id: str, date_str: str | None = None
) -> SyncTimelineResponse | None:
    """Build 24-hour import timeline for a site."""
    site = db.get(Site, site_id)
    if site is None:
        return None

    # Determine the date to query
    if date_str:
        try:
            target_date = datetime.datetime.strptime(date_str, "%Y-%m-%d").date()
        except ValueError:
            return None
    else:
        target_date = datetime.datetime.now(TZ).date()

    # Create aware date bounds
    day_start = datetime.datetime.combine(
        target_date, datetime.time.min, tzinfo=TZ
    )
    day_end = datetime.datetime.combine(
        target_date, datetime.time.max, tzinfo=TZ
    )

    # Query import_logs for the date, grouped by hour
    rows = (
        db.query(
            extract("hour", ImportLog.imported_at).label("hour"),
            func.count(ImportLog.id).label("pkg_count"),
            func.sum(ImportLog.alerts_count).label("alert_sum"),
            func.count(ImportLog.id).label("gap_count"),
        )
        .filter(
            ImportLog.site_id == site_id,
            ImportLog.imported_at >= day_start,
            ImportLog.imported_at <= day_end,
        )
        .group_by(extract("hour", ImportLog.imported_at))
        .order_by(extract("hour", ImportLog.imported_at))
        .all()
    )

    # Also query failed counts per hour for has_gap detection
    failed_rows = (
        db.query(
            extract("hour", ImportLog.imported_at).label("hour"),
            func.count(ImportLog.id).label("failed_count"),
        )
        .filter(
            ImportLog.site_id == site_id,
            ImportLog.imported_at >= day_start,
            ImportLog.imported_at <= day_end,
            ImportLog.status != "success",
        )
        .group_by(extract("hour", ImportLog.imported_at))
        .all()
    )
    failed_by_hour: dict[int, int] = {
        int(r.hour): r.failed_count for r in failed_rows if r.hour is not None
    }

    # Build 24-point timeline
    row_by_hour: dict[int, tuple] = {
        int(r.hour): r for r in rows if r.hour is not None
    }

    points: list[SyncTimelinePoint] = []
    total_packages: int = 0
    total_alerts: int = 0

    for hour in range(24):
        row = row_by_hour.get(hour)
        if row is not None:
            pkg_count = row.pkg_count or 0
            alert_count = int(row.alert_sum or 0)
        else:
            pkg_count = 0
            alert_count = 0

        total_packages += pkg_count
        total_alerts += alert_count
        has_gap = failed_by_hour.get(hour, 0) > 0

        points.append(
            SyncTimelinePoint(
                hour=hour,
                hour_label=f"{hour:02d}:00",
                package_count=pkg_count,
                alert_count=alert_count,
                has_gap=has_gap,
            )
        )

    return SyncTimelineResponse(
        site_id=site.id,
        site_name=site.name,
        date=target_date.isoformat(),
        points=points,
        total_packages=total_packages,
        total_alerts=total_alerts,
    )
