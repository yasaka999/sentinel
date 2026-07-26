"""Pydantic v2 schemas for Site CRUD operations."""

from app.schemas._types import DatetimeCST
from typing import Optional, Literal

from pydantic import BaseModel, ConfigDict


# ── Request schemas ──────────────────────────────────────────────────


class SiteCreate(BaseModel):
    """Schema for creating a new site."""

    name: str
    region: Optional[str] = None
    contact: Optional[str] = None
    zabbix_version: Optional[str] = None
    map_lat: Optional[float] = None
    map_lng: Optional[float] = None


class SiteUpdate(BaseModel):
    """Schema for updating an existing site. All fields optional."""

    name: Optional[str] = None
    region: Optional[str] = None
    contact: Optional[str] = None
    zabbix_version: Optional[str] = None
    status: Optional[Literal["active", "inactive", "decommissioned"]] = None
    map_lat: Optional[float] = None
    map_lng: Optional[float] = None


# ── Response schemas ─────────────────────────────────────────────────


class SiteResponse(BaseModel):
    """Full site representation returned by the API."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    region: Optional[str] = None
    contact: Optional[str] = None
    zabbix_version: Optional[str] = None
    site_token: str
    status: str
    last_bundle_seq: int
    last_import_at: Optional[DatetimeCST] = None
    map_lat: Optional[float] = None
    map_lng: Optional[float] = None
    created_at: DatetimeCST
    updated_at: DatetimeCST


class SiteListResponse(BaseModel):
    """Paginated list of sites."""

    items: list[SiteResponse]
    total: int


class SiteResetTokenResponse(BaseModel):
    """Response for token reset."""

    site_token: str
    message: str


class SiteSyncStatus(BaseModel):
    """Sync health overview for a site."""

    site_id: str
    name: str
    status: str
    last_import_at: Optional[DatetimeCST] = None
    last_bundle_seq: int
    data_delay_minutes: Optional[int] = None
    active_alerts_count: int
    success_rate_7d: float
