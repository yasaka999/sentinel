"""Pydantic v2 schemas for Alert aggregation API."""

import datetime
from app.schemas._types import DatetimeCST
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


# ── Helpers ───────────────────────────────────────────────────────────

SEVERITY_LABELS: dict[int, str] = {
    0: "未分类",
    1: "信息",
    2: "警告",
    3: "严重",
    4: "高",
    5: "灾难",
}

STATUS_LABELS: dict[str, str] = {
    "problem": "活跃",
    "ack": "已确认",
    "recovered": "已恢复",
}


def severity_to_label(severity: int) -> str:
    return SEVERITY_LABELS.get(severity, "未知")


def status_to_label(status: str) -> str:
    return STATUS_LABELS.get(status, status)


# ── Sub-schemas ───────────────────────────────────────────────────────


class AlertStatusHistoryItem(BaseModel):
    """A single status history record."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    alert_id: str
    old_status: Optional[str] = None
    new_status: str
    changed_at: DatetimeCST
    source: str


# ── Response schemas ──────────────────────────────────────────────────


class AlertResponse(BaseModel):
    """Standard alert representation returned in lists."""

    model_config = ConfigDict(from_attributes=True)

    alert_id: str
    site_id: str
    site_name: str = ""
    source_system: str
    source_eventid: str
    host: Optional[str] = None
    host_ip: Optional[str] = None
    item_key: Optional[str] = None
    severity: int
    severity_label: str = ""
    status: str
    status_label: str = ""
    message: Optional[str] = None
    first_seen_at: DatetimeCST
    last_seen_at: DatetimeCST
    recovered_at: Optional[DatetimeCST] = None
    center_acked_at: Optional[DatetimeCST] = None
    center_ack_user: Optional[str] = None
    center_note: Optional[str] = None
    duration_seconds: int = 0
    created_at: DatetimeCST
    updated_at: DatetimeCST


class AlertDetailResponse(AlertResponse):
    """Extended alert detail with history and related alerts."""

    status_history: list[AlertStatusHistoryItem] = []
    related_alerts: list[AlertResponse] = []


class AlertListResponse(BaseModel):
    """Paginated alert list with aggregate counts."""

    items: list[AlertResponse]
    total: int
    severity_counts: dict[int, int] = {}
    status_counts: dict[str, int] = {}


# ── Request schemas ───────────────────────────────────────────────────


class AlertAckRequest(BaseModel):
    """Request body for acknowledging an alert."""

    ack_user: str = Field(..., min_length=1, max_length=50, description="确认用户名")
    note: Optional[str] = Field(None, max_length=1000, description="确认备注")


class AlertNoteRequest(BaseModel):
    """Request body for updating the center note."""

    note: str = Field(..., min_length=1, max_length=1000, description="备注内容")


class AlertListQueryParams(BaseModel):
    """Query parameters for alert list filtering and pagination."""

    model_config = ConfigDict(extra="forbid")

    site_id: Optional[str] = None
    severity: Optional[int] = None
    severities: Optional[list[int]] = None
    status: Optional[str] = None
    host: Optional[str] = None
    item_key: Optional[str] = None
    keyword: Optional[str] = None
    time_range: Optional[str] = None  # 1h, 24h, 7d
    start_time: Optional[datetime.datetime] = None
    end_time: Optional[datetime.datetime] = None
    sort_by: Optional[str] = None  # last_seen_at, severity, first_seen_at
    sort_order: Optional[str] = None  # asc, desc
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100)
