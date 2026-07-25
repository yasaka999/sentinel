"""ImportLog model — audit trail for each data import bundle."""

import datetime
from typing import Optional

from sqlalchemy import ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base


class ImportLog(Base):
    __tablename__ = "import_logs"
    __table_args__ = (
        Index("ix_import_logs_site_imported", "site_id", "imported_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    site_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("sites.id"), nullable=False, index=True
    )
    bundle_seq: Mapped[int] = mapped_column(Integer, nullable=False)
    package_type: Mapped[str] = mapped_column(String(20), default="both")
    alerts_count: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    failure_reason: Mapped[Optional[str]] = mapped_column(String(100), default=None)
    sequence_gap: Mapped[Optional[str]] = mapped_column(Text, default=None)
    file_path: Mapped[Optional[str]] = mapped_column(String(500), default=None)
    imported_at: Mapped[datetime.datetime] = mapped_column(nullable=False)
    created_at: Mapped[datetime.datetime] = mapped_column(
        default=datetime.datetime.now,
        nullable=False,
    )

    # ── relationships ──────────────────────────────────────────────
    site: Mapped["Site"] = relationship(back_populates="import_logs")

    def __repr__(self) -> str:
        return (
            f"<ImportLog id={self.id} site_id={self.site_id!r} "
            f"bundle_seq={self.bundle_seq} status={self.status!r}>"
        )
