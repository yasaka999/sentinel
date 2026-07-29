"""InventoryItem model — host/item metric inventory snapshots per import."""

import datetime
from typing import Optional

from sqlalchemy import ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin


class InventoryItem(Base, TimestampMixin):
    __tablename__ = "inventory_items"
    __table_args__ = (
        Index("ix_inventory_site_category", "site_id", "metric_category"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    site_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("sites.id"), nullable=False, index=True
    )
    host: Mapped[str] = mapped_column(String(200), nullable=False)
    host_ip: Mapped[Optional[str]] = mapped_column(String(45), default=None)
    item_key: Mapped[str] = mapped_column(String(200), nullable=False)
    item_name: Mapped[Optional[str]] = mapped_column(String(200), default=None)
    item_type: Mapped[Optional[int]] = mapped_column(Integer, default=None)
    units: Mapped[Optional[str]] = mapped_column(String(20), default=None)
    last_value: Mapped[Optional[str]] = mapped_column(String(200), default=None)
    thresholds: Mapped[Optional[str]] = mapped_column(Text, default=None)
    metric_category: Mapped[str] = mapped_column(String(50), default="未分类")
    snapshot_at: Mapped[datetime.datetime] = mapped_column(nullable=False)
    change_type: Mapped[str] = mapped_column(String(20), default="new")

    # ── relationships ──────────────────────────────────────────────
    site: Mapped["Site"] = relationship(back_populates="inventory_items")

    def __repr__(self) -> str:
        return (
            f"<InventoryItem id={self.id} host={self.host!r} "
            f"item_key={self.item_key!r} change={self.change_type!r}>"
        )
