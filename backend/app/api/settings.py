from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.baseline_config import (
    BaselineConfigCreate,
    BaselineConfigListResponse,
    BaselineConfigResetResponse,
    BaselineConfigResponse,
    BaselineConfigSeedResponse,
    BaselineConfigUpdate,
)
from app.services import baseline_config_service

router = APIRouter()


@router.post(
    "/baseline",
    response_model=BaselineConfigResponse,
    status_code=status.HTTP_201_CREATED,
    summary="创建基线配置",
)
def create_config(
    data: BaselineConfigCreate, db: Session = Depends(get_db)
) -> BaselineConfigResponse:
    try:
        config = baseline_config_service.create_config(db, data)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return BaselineConfigResponse.model_validate(config)


@router.get(
    "/baseline",
    response_model=BaselineConfigListResponse,
    summary="基线配置列表",
)
def list_configs(
    enabled_only: bool = Query(False, description="仅显示启用的配置"),
    skip: int = Query(0, ge=0, description="跳过条数"),
    limit: int = Query(100, ge=1, le=500, description="每页条数"),
    db: Session = Depends(get_db),
) -> BaselineConfigListResponse:
    items, total = baseline_config_service.list_configs(
        db, skip=skip, limit=limit, enabled_only=enabled_only
    )
    return BaselineConfigListResponse(
        items=[BaselineConfigResponse.model_validate(item) for item in items],
        total=total,
    )


@router.get(
    "/baseline/{config_id}",
    response_model=BaselineConfigResponse,
    summary="基线配置详情",
)
def get_config(config_id: str, db: Session = Depends(get_db)) -> BaselineConfigResponse:
    config = baseline_config_service.get_config(db, config_id)
    if config is None:
        raise HTTPException(status_code=404, detail="配置不存在")
    return BaselineConfigResponse.model_validate(config)


@router.patch(
    "/baseline/{config_id}",
    response_model=BaselineConfigResponse,
    summary="更新基线配置",
)
def update_config(
    config_id: str, data: BaselineConfigUpdate, db: Session = Depends(get_db)
) -> BaselineConfigResponse:
    config = baseline_config_service.update_config(db, config_id, data)
    if config is None:
        raise HTTPException(status_code=404, detail="配置不存在")
    return BaselineConfigResponse.model_validate(config)


@router.delete(
    "/baseline/{config_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="删除基线配置",
)
def delete_config(config_id: str, db: Session = Depends(get_db)) -> None:
    deleted = baseline_config_service.delete_config(db, config_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="配置不存在")


@router.post(
    "/baseline/seed",
    response_model=BaselineConfigSeedResponse,
    summary="初始化默认基线配置",
)
def seed_configs(db: Session = Depends(get_db)) -> BaselineConfigSeedResponse:
    count = baseline_config_service.seed_default_configs(db)
    if count == 0:
        return BaselineConfigSeedResponse(
            seeded=0,
            message="基线配置已存在，跳过初始化",
        )
    return BaselineConfigSeedResponse(
        seeded=count,
        message=f"已初始化 {count} 条默认基线配置",
    )


@router.post(
    "/baseline/reset",
    response_model=BaselineConfigResetResponse,
    summary="重置为默认配置",
)
def reset_baseline(db: Session = Depends(get_db)) -> BaselineConfigResetResponse:
    """Reset all baseline configs to built-in defaults."""
    result = baseline_config_service.reset_to_defaults(db)
    return BaselineConfigResetResponse(**result)
