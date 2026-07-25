"""Site model — represents a Zabbix-monitored site sending data to the center."""

import datetime
from typing import Optional

from sqlalchemy import Float, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin


class Site(Base, TimestampMixin):
    __tablename__ = "sites"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    region: Mapped[Optional[str]] = mapped_column(String(50), default=None)
    contact: Mapped[Optional[str]] = mapped_column(String(100), default=None)
    zabbix_version: Mapped[Optional[str]] = mapped_column(String(20), default=None)
    site_token: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="active")
    last_bundle_seq: Mapped[int] = mapped_column(default=0)
    last_import_at: Mapped[Optional[datetime.datetime]] = mapped_column(
        default=None,
    )
    map_lat: Mapped[Optional[float]] = mapped_column(Float, default=None)
    map_lng: Mapped[Optional[float]] = mapped_column(Float, default=None)

    # ── relationships ──────────────────────────────────────────────
    alerts: Mapped[list["Alert"]] = relationship(
        back_populates="site",
        lazy="selectin",
        cascade="all, delete-orphan",
    )
    inventory_items: Mapped[list["InventoryItem"]] = relationship(
        back_populates="site",
        lazy="selectin",
        cascade="all, delete-orphan",
    )
    import_logs: Mapped[list["ImportLog"]] = relationship(
        back_populates="site",
        lazy="selectin",
        cascade="all, delete-orphan",
    )

    def __repr__(self) -> str:
        return f"<Site id={self.id!r} name={self.name!r} status={self.status!r}>"
