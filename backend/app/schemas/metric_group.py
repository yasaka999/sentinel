from app.schemas._types import DatetimeCST

from pydantic import BaseModel, ConfigDict


class MetricGroupBase(BaseModel):
    name: str
    display_name: str
    description: str | None = None
    sort_order: int = 0
    is_enabled: bool = True
    color: str | None = None


class MetricGroupCreate(MetricGroupBase):
    pass


class MetricGroupUpdate(BaseModel):
    name: str | None = None
    display_name: str | None = None
    description: str | None = None
    sort_order: int | None = None
    is_enabled: bool | None = None
    color: str | None = None


class MetricGroupResponse(MetricGroupBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: DatetimeCST
    updated_at: DatetimeCST
    category_count: int = 0


class MetricGroupListResponse(BaseModel):
    items: list[MetricGroupResponse]
    total: int


class MetricGroupReorderItem(BaseModel):
    id: int
    sort_order: int


class MetricGroupSeedResponse(BaseModel):
    message: str
    groups: list[MetricGroupResponse]
