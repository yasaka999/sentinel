from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.metric_group import (
    MetricGroupCreate,
    MetricGroupListResponse,
    MetricGroupReorderItem,
    MetricGroupResponse,
    MetricGroupSeedResponse,
    MetricGroupUpdate,
)
from app.services import metric_group_service

router = APIRouter()


def _to_response(group, db: Session) -> MetricGroupResponse:
    category_count = metric_group_service._count_categories_in_group(db, group.id)
    return MetricGroupResponse(
        id=group.id,
        name=group.name,
        display_name=group.display_name,
        description=group.description,
        sort_order=group.sort_order,
        is_enabled=group.is_enabled,
        color=group.color,
        created_at=group.created_at,
        updated_at=group.updated_at,
        category_count=category_count,
    )


@router.get(
    "/metric-groups",
    response_model=MetricGroupListResponse,
    summary="列出所有指标分组",
)
def list_groups(db: Session = Depends(get_db)) -> MetricGroupListResponse:
    groups = metric_group_service.list_metric_groups(db)
    return MetricGroupListResponse(
        items=[_to_response(g, db) for g in groups],
        total=len(groups),
    )


@router.post(
    "/metric-groups",
    response_model=MetricGroupResponse,
    status_code=status.HTTP_201_CREATED,
    summary="创建指标分组",
)
def create_group(
    data: MetricGroupCreate, db: Session = Depends(get_db)
) -> MetricGroupResponse:
    group = metric_group_service.create_metric_group(db, data)
    return _to_response(group, db)


@router.get(
    "/metric-groups/{group_id}",
    response_model=MetricGroupResponse,
    summary="获取单个指标分组",
)
def get_group(group_id: int, db: Session = Depends(get_db)) -> MetricGroupResponse:
    group = metric_group_service.get_metric_group(db, group_id)
    if group is None:
        raise HTTPException(status_code=404, detail="分组不存在")
    return _to_response(group, db)


@router.patch(
    "/metric-groups/{group_id}",
    response_model=MetricGroupResponse,
    summary="更新指标分组",
)
def update_group(
    group_id: int, data: MetricGroupUpdate, db: Session = Depends(get_db)
) -> MetricGroupResponse:
    group = metric_group_service.update_metric_group(db, group_id, data)
    if group is None:
        raise HTTPException(status_code=404, detail="分组不存在")
    return _to_response(group, db)


@router.delete(
    "/metric-groups/{group_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="删除指标分组",
)
def delete_group(group_id: int, db: Session = Depends(get_db)) -> None:
    deleted = metric_group_service.delete_metric_group(db, group_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="分组不存在")


@router.post(
    "/metric-groups/reorder",
    response_model=MetricGroupListResponse,
    summary="批量重排序指标分组",
)
def reorder_groups(
    items: list[MetricGroupReorderItem], db: Session = Depends(get_db)
) -> MetricGroupListResponse:
    groups = metric_group_service.reorder_metric_groups(db, items)
    return MetricGroupListResponse(
        items=[_to_response(g, db) for g in groups],
        total=len(groups),
    )


@router.post(
    "/metric-groups/seed",
    response_model=MetricGroupSeedResponse,
    summary="重置为默认指标分组",
)
def seed_groups(db: Session = Depends(get_db)) -> MetricGroupSeedResponse:
    name_to_group = metric_group_service.seed_default_groups(db, force=True)
    groups = list(name_to_group.values())
    return MetricGroupSeedResponse(
        message=f"已重置为 {len(groups)} 个默认分组",
        groups=[_to_response(g, db) for g in groups],
    )
