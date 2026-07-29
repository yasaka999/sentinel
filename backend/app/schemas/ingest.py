"""Pydantic v2 schemas for data ingest pipeline."""

from app.schemas._types import DatetimeCST
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


# ── Import row schemas (alerts.jsonl / inventory.jsonl) ────────────────


class CursorRange(BaseModel):
    """Cursor range info from manifest."""

    first_eventid: str
    last_eventid: str


class AlertImportRow(BaseModel):
    """Single alert row from alerts.jsonl."""

    source_eventid: str
    host: Optional[str] = None
    host_ip: Optional[str] = None
    item_key: Optional[str] = None
    severity: int
    status: str
    message: Optional[str] = None
    first_seen_at: DatetimeCST
    last_seen_at: DatetimeCST
    recovered_at: Optional[DatetimeCST] = None


class InventoryImportRow(BaseModel):
    """Single inventory row from inventory.jsonl."""

    host: str
    host_ip: Optional[str] = None
    item_key: str
    item_name: Optional[str] = None
    item_type: Optional[str] = None
    units: Optional[str] = None
    last_value: Optional[str] = None
    thresholds: Optional[dict[str, str]] = None


# ── Manifest schema ───────────────────────────────────────────────────


class ManifestSchema(BaseModel):
    """Manifest metadata extracted from manifest.json."""

    format_version: str
    package_type: str
    site_id: str
    site_token: str = Field(min_length=32, max_length=32)
    bundle_seq: int
    cursor_range: CursorRange
    alerts_count: int = 0
    alerts_sha256: Optional[str] = None
    inventory_count: Optional[int] = None
    generated_at: DatetimeCST
    exporter_version: str


# ── Response schemas ──────────────────────────────────────────────────


class IngestPreviewResponse(BaseModel):
    """Preview validation result (dry-run, no writes)."""

    model_config = ConfigDict(from_attributes=True)

    site_id: str
    site_name: str = ""
    bundle_seq: int
    alerts_count: int = 0
    inventory_count: Optional[int] = None
    package_type: str = "alerts"
    cursor_range: CursorRange
    validation_status: str  # "valid" | "invalid"
    validation_errors: list[str] = []
    sequence_gap: Optional[str] = None


class IngestResultResponse(BaseModel):
    """Result of a full ingest operation."""

    model_config = ConfigDict(from_attributes=True)

    site_id: str
    bundle_seq: int
    status: str  # "success" | "failed" | "duplicate"
    alerts_imported: int = 0
    alerts_updated: int = 0
    alerts_auto_recovered: int = 0
    inventory_imported: int = 0
    sequence_gap: Optional[str] = None
    imported_at: DatetimeCST


class ImportLogResponse(BaseModel):
    """Single import log record."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    site_id: str
    bundle_seq: int
    package_type: str
    alerts_count: int
    status: str
    failure_reason: Optional[str] = None
    sequence_gap: Optional[str] = None
    file_path: Optional[str] = None
    imported_at: DatetimeCST


class ImportLogListResponse(BaseModel):
    """Paginated list of import logs."""

    items: list[ImportLogResponse]
    total: int
