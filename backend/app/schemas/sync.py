"""Pydantic v2 schemas for sync monitoring API."""

from app.schemas._types import DatetimeCST
from typing import Optional

from pydantic import BaseModel, ConfigDict, field_serializer


class SyncSiteStatus(BaseModel):
    """Per-site sync health status."""

    model_config = ConfigDict(from_attributes=True)

    site_id: str
    site_name: str
    region: str
    level: str  # P0/P1/P2 heuristic
    channel: str  # "Web上传" for MVP
    last_sync: str  # relative time label
    last_sync_at: Optional[DatetimeCST] = None
    data_delay_minutes: Optional[int] = None
    data_delay_label: str
    last_bundle_seq: Optional[int] = None
    seq_gap: int
    seq_continuous: bool
    today_package_count: int
    today_success_count: int
    today_failed_count: int
    success_rate: float
    status: str  # ok | warning | critical | lost
    status_label: str  # 正常 | 延迟 | 异常 | 失联


class SyncOverview(BaseModel):
    """Aggregate sync status across all active sites."""

    today_total_packages: int
    today_success_packages: int
    today_failed_packages: int
    overall_success_rate: float
    max_delay_minutes: Optional[int] = None
    max_delay_site: Optional[str] = None
    total_seq_gaps: int
    normal_sites: int
    warning_sites: int
    critical_sites: int
    lost_sites: int
    site_statuses: list[SyncSiteStatus]


class SyncTimelinePoint(BaseModel):
    """One hour slot in a site's import timeline."""

    hour: int  # 0-23
    hour_label: str  # "00:00" etc.
    package_count: int
    alert_count: int
    has_gap: bool


class SyncTimelineResponse(BaseModel):
    """24-hour import timeline for a site."""

    site_id: str
    site_name: str
    date: str  # YYYY-MM-DD
    points: list[SyncTimelinePoint]
    total_packages: int
    total_alerts: int
