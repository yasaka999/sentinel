from app.schemas._types import DatetimeCST
from typing import Optional

from pydantic import BaseModel, ConfigDict


class BaselineConfigBase(BaseModel):
    metric_category: str
    item_key_patterns: str
    baseline_threshold: str
    is_enabled: bool = True
    sort_order: int = 0
    description: Optional[str] = None
    group_id: Optional[int] = None


class BaselineConfigCreate(BaselineConfigBase):
    pass


class BaselineConfigUpdate(BaseModel):
    metric_category: Optional[str] = None
    item_key_patterns: Optional[str] = None
    baseline_threshold: Optional[str] = None
    is_enabled: Optional[bool] = None
    sort_order: Optional[int] = None
    description: Optional[str] = None
    group_id: Optional[int] = None


class BaselineConfigResponse(BaselineConfigBase):
    model_config = ConfigDict(from_attributes=True)

    id: str
    created_at: DatetimeCST
    updated_at: DatetimeCST
    group_name: Optional[str] = None


class BaselineConfigListResponse(BaseModel):
    items: list[BaselineConfigResponse]
    total: int


class BaselineConfigSeedResponse(BaseModel):
    seeded: int
    message: str


class BaselineConfigResetResponse(BaseModel):
    seeded: int
    deleted: int
