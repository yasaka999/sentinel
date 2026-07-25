"""Pydantic v2 schemas for inventory items list API."""

import datetime
from typing import Optional

from pydantic import BaseModel


class InventoryItemResponse(BaseModel):
    """A single inventory item record with joined site name."""

    id: int
    site_id: str
    site_name: str
    host: str
    item_key: str
    item_name: Optional[str] = None
    item_type: Optional[int] = None
    units: Optional[str] = None
    last_value: Optional[str] = None
    thresholds: Optional[str] = None
    metric_category: str
    snapshot_at: datetime.datetime
    change_type: str


class InventoryListResponse(BaseModel):
    """Paginated inventory items list."""

    items: list[InventoryItemResponse]
    total: int
    page: int
    page_size: int
    pages: int
