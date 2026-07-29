"""Alert & AlertStatusHistory models — alert lifecycle tracking."""

import datetime
from typing import Optional

from sqlalchemy import ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin


class Alert(Base, TimestampMixin):
    __tablename__ = "alerts"
    __table_args__ = (
        Index("ix_alerts_site_last_seen", "site_id", "last_seen_at"),
        Index("ix_alerts_site_severity_status", "site_id", "severity", "status"),
    )

    alert_id: Mapped[str] = mapped_column(String(200), primary_key=True)
    site_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("sites.id"), nullable=False, index=True
    )
    source_system: Mapped[str] = mapped_column(String(20), default="zabbix")
    source_eventid: Mapped[str] = mapped_column(String(50), nullable=False)
    host: Mapped[Optional[str]] = mapped_column(String(200), default=None)
    host_ip: Mapped[Optional[str]] = mapped_column(String(45), default=None)
    item_key: Mapped[Optional[str]] = mapped_column(String(200), default=None)
    severity: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(20), default="problem")
    message: Mapped[Optional[str]] = mapped_column(Text, default=None)
    first_seen_at: Mapped[datetime.datetime] = mapped_column(nullable=False)
    last_seen_at: Mapped[datetime.datetime] = mapped_column(nullable=False)
    recovered_at: Mapped[Optional[datetime.datetime]] = mapped_column(default=None)
    center_acked_at: Mapped[Optional[datetime.datetime]] = mapped_column(default=None)
    center_ack_user: Mapped[Optional[str]] = mapped_column(String(50), default=None)
    center_note: Mapped[Optional[str]] = mapped_column(Text, default=None)

    # ── relationships ──────────────────────────────────────────────
    site: Mapped["Site"] = relationship(back_populates="alerts")
    status_history: Mapped[list["AlertStatusHistory"]] = relationship(
        back_populates="alert",
        lazy="selectin",
        cascade="all, delete-orphan",
    )

    def __repr__(self) -> str:
        return (
            f"<Alert alert_id={self.alert_id!r} "
            f"host={self.host!r} severity={self.severity} status={self.status!r}>"
        )


class AlertStatusHistory(Base):
    __tablename__ = "alert_status_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    alert_id: Mapped[str] = mapped_column(
        String(200),
        ForeignKey("alerts.alert_id"),
        nullable=False,
        index=True,
    )
    old_status: Mapped[Optional[str]] = mapped_column(String(20), default=None)
    new_status: Mapped[str] = mapped_column(String(20), nullable=False)
    changed_at: Mapped[datetime.datetime] = mapped_column(nullable=False)
    source: Mapped[str] = mapped_column(String(20), nullable=False)
    created_at: Mapped[datetime.datetime] = mapped_column(
        default=datetime.datetime.now,
        nullable=False,
    )

    # ── relationships ──────────────────────────────────────────────
    alert: Mapped["Alert"] = relationship(back_populates="status_history")

    def __repr__(self) -> str:
        return (
            f"<AlertStatusHistory id={self.id} alert_id={self.alert_id!r} "
            f"{self.old_status} → {self.new_status}>"
        )
