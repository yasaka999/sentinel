from typing import Optional

from sqlalchemy import Boolean, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class BaselineConfig(Base, TimestampMixin):
    __tablename__ = "baseline_configs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    metric_category: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    item_key_patterns: Mapped[str] = mapped_column(Text, nullable=False)
    baseline_threshold: Mapped[str] = mapped_column(String(50), nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    description: Mapped[Optional[str]] = mapped_column(String(200), default=None)

    def __repr__(self) -> str:
        return f"<BaselineConfig id={self.id!r} category={self.metric_category!r} enabled={self.is_enabled!r}>"
