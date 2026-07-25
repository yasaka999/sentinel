"""Pydantic v2 schemas for overview dashboard API."""

from pydantic import BaseModel


class OverviewSummary(BaseModel):
    """Top-level dashboard summary statistics."""

    active_alerts: int
    new_alerts_24h: int
    recovered_alerts_24h: int
    alerts_by_severity: dict[str, int]  # {"disaster": 2, "high": 5, ...}
    total_sites: int
    active_sites: int
    normal_sites: int
    warning_sites: int
    critical_sites: int
    lost_sites: int
    avg_delay_minutes: float | None
    coverage_rate: float
    coverage_gaps: int
    total_hosts: int


class AlertDistribution(BaseModel):
    """Single severity bucket for the alert distribution chart."""

    severity: str  # disaster/high/average/warning/information
    label: str  # 灾难/严重/警告/提醒/信息
    count: int
    color: str  # rose/orange/yellow/blue/slate


class SiteGridItem(BaseModel):
    """A single site card in the monitoring grid."""

    site_id: str
    site_name: str
    region: str
    level: str  # P0/P1/P2
    status: str  # ok/warning/critical/lost
    status_label: str  # 正常/延迟/异常/失联
    active_alerts: int
    total_hosts: int
    last_sync: str  # relative time
    data_delay_label: str
    health_score: int  # 0-100
    coverage_rate: float | None  # per-site coverage rate
    map_lat: float | None = None
    map_lng: float | None = None


class SiteGridResponse(BaseModel):
    """List of site cards for the monitoring grid."""

    sites: list[SiteGridItem]
    total: int


class TrendPoint(BaseModel):
    """One day in the alert trend chart."""

    date: str  # YYYY-MM-DD
    date_label: str  # "07-19" (MM-DD)
    new_alerts: int
    recovered_alerts: int
    total_active: int  # active alerts at end of that day (approximate)


class TrendResponse(BaseModel):
    """7-day alert trend data."""

    points: list[TrendPoint]
    total_new: int
    total_recovered: int
