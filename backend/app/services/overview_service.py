"""Overview dashboard service — aggregate metrics for the monitoring center."""

import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.alert import Alert
from app.models.inventory import InventoryItem
from app.models.site import Site
from app.schemas.overview import (
    AlertDistribution,
    OverviewSummary,
    SiteGridItem,
    SiteGridResponse,
    TrendPoint,
    TrendResponse,
)
from app.services.coverage_service import get_coverage_overview
from app.services.sync_service import _derive_level, _format_delay, _format_relative_time, get_sync_overview

# ── Severity mapping (int → string key) ────────────────────────────────

SEVERITY_INT_TO_KEY: dict[int, str] = {
    5: "disaster",
    4: "high",
    3: "average",
    2: "warning",
    1: "information",
}

SEVERITY_META: dict[str, dict[str, str]] = {
    "disaster": {"label": "灾难", "color": "#f43f5e"},
    "high": {"label": "严重", "color": "#f97316"},
    "average": {"label": "警告", "color": "#eab308"},
    "warning": {"label": "提醒", "color": "#3b82f6"},
    "information": {"label": "信息", "color": "#64748b"},
}

ALL_SEVERITY_KEYS = ["disaster", "high", "average", "warning", "information"]

_STATUS_LABEL_MAP = {"ok": "正常", "warning": "延迟", "critical": "异常", "lost": "失联"}


# ── Public API ─────────────────────────────────────────────────────────


def get_overview_summary(db: Session) -> OverviewSummary:
    """Aggregate dashboard summary across all sites."""
    now = datetime.datetime.now()
    twenty_four_h_ago = now - datetime.timedelta(hours=24)

    # Active alerts (status="problem")
    active_alerts: int = db.scalar(
        select(func.count(Alert.alert_id)).where(Alert.status == "problem")
    ) or 0

    # New alerts in last 24h
    new_alerts_24h: int = db.scalar(
        select(func.count(Alert.alert_id)).where(
            Alert.created_at >= twenty_four_h_ago,
        )
    ) or 0

    # Recovered alerts in last 24h
    recovered_alerts_24h: int = db.scalar(
        select(func.count(Alert.alert_id)).where(
            Alert.status == "recovered",
            Alert.recovered_at >= twenty_four_h_ago,
        )
    ) or 0

    # Alerts by severity (active only)
    severity_rows = db.execute(
        select(Alert.severity, func.count(Alert.alert_id))
        .where(Alert.status == "problem")
        .group_by(Alert.severity)
    ).all()

    alerts_by_severity: dict[str, int] = {k: 0 for k in ALL_SEVERITY_KEYS}
    for sev_int, cnt in severity_rows:
        key = SEVERITY_INT_TO_KEY.get(sev_int)
        if key:
            alerts_by_severity[key] = cnt

    # Sites
    total_sites: int = db.scalar(select(func.count(Site.id))) or 0
    active_sites: int = db.scalar(
        select(func.count(Site.id)).where(Site.status == "active")
    ) or 0

    # Sync overview
    sync_overview = get_sync_overview(db)
    normal_sites = sync_overview.normal_sites
    warning_sites = sync_overview.warning_sites
    critical_sites = sync_overview.critical_sites
    lost_sites = sync_overview.lost_sites

    # Average delay across active sites
    delays = [
        s.data_delay_minutes
        for s in sync_overview.site_statuses
        if s.data_delay_minutes is not None
    ]
    avg_delay_minutes: float | None = (
        sum(delays) / len(delays) if delays else None
    )

    # Coverage overview
    cover = get_coverage_overview(db)

    # Total distinct hosts across all inventory
    total_hosts: int = db.scalar(
        select(func.count(func.distinct(InventoryItem.host)))
    ) or 0

    return OverviewSummary(
        active_alerts=active_alerts,
        new_alerts_24h=new_alerts_24h,
        recovered_alerts_24h=recovered_alerts_24h,
        alerts_by_severity=alerts_by_severity,
        total_sites=total_sites,
        active_sites=active_sites,
        normal_sites=normal_sites,
        warning_sites=warning_sites,
        critical_sites=critical_sites,
        lost_sites=lost_sites,
        avg_delay_minutes=round(avg_delay_minutes, 1) if avg_delay_minutes is not None else None,
        coverage_rate=cover.coverage_rate,
        coverage_gaps=cover.gap_count,
        total_hosts=total_hosts,
    )


def get_alert_distribution(db: Session) -> list[AlertDistribution]:
    """Distribution of active alerts by severity."""
    rows = db.execute(
        select(Alert.severity, func.count(Alert.alert_id))
        .where(Alert.status == "problem")
        .group_by(Alert.severity)
    ).all()

    counts: dict[str, int] = {k: 0 for k in ALL_SEVERITY_KEYS}
    for sev_int, cnt in rows:
        key = SEVERITY_INT_TO_KEY.get(sev_int)
        if key:
            counts[key] = cnt

    return [
        AlertDistribution(
            severity=key,
            label=SEVERITY_META[key]["label"],
            count=counts[key],
            color=SEVERITY_META[key]["color"],
        )
        for key in ALL_SEVERITY_KEYS
    ]


def get_site_grid(db: Session) -> SiteGridResponse:
    """Build the site monitoring grid cards."""
    sync_overview = get_sync_overview(db)
    cover = get_coverage_overview(db)

    # Build per-site coverage lookup
    site_coverage_map: dict[str, float | None] = {}
    for scs in cover.site_summaries:
        site_coverage_map[scs.site_id] = scs.coverage_rate

    # Count active alerts and hosts per site
    alert_counts: dict[str, int] = {}
    alert_rows = db.execute(
        select(Alert.site_id, func.count(Alert.alert_id))
        .where(Alert.status == "problem")
        .group_by(Alert.site_id)
    ).all()
    for site_id, cnt in alert_rows:
        alert_counts[site_id] = cnt

    host_counts: dict[str, int] = {}
    host_rows = db.execute(
        select(InventoryItem.site_id, func.count(func.distinct(InventoryItem.host)))
        .group_by(InventoryItem.site_id)
    ).all()
    for site_id, cnt in host_rows:
        host_counts[site_id] = cnt

    site_coords: dict[str, tuple[float | None, float | None]] = {}
    coord_rows = db.execute(
        select(Site.id, Site.map_lat, Site.map_lng)
    ).all()
    for sid, lat, lng in coord_rows:
        site_coords[sid] = (lat, lng)

    sites: list[SiteGridItem] = []
    for ss in sync_overview.site_statuses:
        active_alerts = alert_counts.get(ss.site_id, 0)
        total_hosts = host_counts.get(ss.site_id, 0)

        # Health score
        health = 100
        health -= min(30, active_alerts * 5)
        if ss.status == "warning":
            health -= 10
        elif ss.status == "critical":
            health -= 20
        elif ss.status == "lost":
            health = 0
        health = max(0, health)

        sites.append(
            SiteGridItem(
                site_id=ss.site_id,
                site_name=ss.site_name,
                region=ss.region,
                level=ss.level,
                status=ss.status,
                status_label=_STATUS_LABEL_MAP.get(ss.status, "未知"),
                active_alerts=active_alerts,
                total_hosts=total_hosts,
                last_sync=ss.last_sync,
                data_delay_label=ss.data_delay_label,
                health_score=health,
                coverage_rate=site_coverage_map.get(ss.site_id),
                map_lat=site_coords.get(ss.site_id, (None, None))[0],
                map_lng=site_coords.get(ss.site_id, (None, None))[1],
            )
        )

    return SiteGridResponse(sites=sites, total=len(sites))


def get_trend(db: Session, days: int = 7) -> TrendResponse:
    """7-day alert trend data."""
    now = datetime.datetime.now()
    today = now.date()

    points: list[TrendPoint] = []
    total_new = 0
    total_recovered = 0

    for i in range(days):
        day = today - datetime.timedelta(days=i)
        date_str = day.isoformat()
        date_label = day.strftime("%m-%d")

        # New alerts on this day
        day_new: int = db.scalar(
            select(func.count(Alert.alert_id)).where(
                func.date(Alert.created_at) == date_str,
            )
        ) or 0

        # Recovered alerts on this day
        day_recovered: int = db.scalar(
            select(func.count(Alert.alert_id)).where(
                Alert.status == "recovered",
                func.date(Alert.recovered_at) == date_str,
            )
        ) or 0

        total_new += day_new
        total_recovered += day_recovered

        # Approximate active: current total active (simplified MVP)
        # For the latest day, compute actual active; for past days, use same approximation
        if i == 0:
            current_active: int = db.scalar(
                select(func.count(Alert.alert_id)).where(
                    Alert.status == "problem",
                )
            ) or 0
        else:
            current_active = 0  # past days approximation not computed for MVP

        points.append(
            TrendPoint(
                date=date_str,
                date_label=date_label,
                new_alerts=day_new,
                recovered_alerts=day_recovered,
                total_active=current_active if i == 0 else 0,
            )
        )

    # Reverse so oldest is first
    points.reverse()

    return TrendResponse(
        points=points,
        total_new=total_new,
        total_recovered=total_recovered,
    )
