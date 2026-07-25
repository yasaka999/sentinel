from typing import TYPE_CHECKING, Optional

from sqlalchemy import Boolean, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.metric_group import MetricGroup


class BaselineConfig(Base, TimestampMixin):
    __tablename__ = "baseline_configs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    metric_category: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    item_key_patterns: Mapped[str] = mapped_column(Text, nullable=False)
    baseline_threshold: Mapped[str] = mapped_column(String(50), nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    group_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("metric_groups.id"), nullable=True, default=None
    )
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    description: Mapped[Optional[str]] = mapped_column(String(200), default=None)

    group: Mapped[Optional["MetricGroup"]] = relationship("MetricGroup", lazy="joined")

    @property
    def group_name(self) -> Optional[str]:
        return self.group.display_name if self.group else None

    def __repr__(self) -> str:
        return f"<BaselineConfig id={self.id!r} category={self.metric_category!r} enabled={self.is_enabled!r}>"
