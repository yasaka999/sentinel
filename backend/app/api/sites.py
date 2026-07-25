"""Site management API routes."""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.site import (
    SiteCreate,
    SiteListResponse,
    SiteResetTokenResponse,
    SiteResponse,
    SiteSyncStatus,
    SiteUpdate,
)
from app.services import site_service

router = APIRouter()


@router.post(
    "/",
    response_model=SiteResponse,
    status_code=status.HTTP_201_CREATED,
    summary="创建站点",
)
def create_site(data: SiteCreate, db: Session = Depends(get_db)) -> SiteResponse:
    """Create a new monitored site."""
    site = site_service.create_site(db, data)
    return SiteResponse.model_validate(site)


@router.get(
    "/",
    response_model=SiteListResponse,
    summary="站点列表",
)
def list_sites(
    name: str | None = Query(None, description="站点名称（模糊匹配）"),
    region: str | None = Query(None, description="区域筛选"),
    status: str | None = Query(None, description="状态筛选"),
    skip: int = Query(0, ge=0, description="跳过条数"),
    limit: int = Query(20, ge=1, le=100, description="每页条数"),
    db: Session = Depends(get_db),
) -> SiteListResponse:
    """List sites with optional filters and pagination."""
    items, total = site_service.list_sites(db, name=name, region=region, status=status, skip=skip, limit=limit)
    return SiteListResponse(
        items=[SiteResponse.model_validate(item) for item in items],
        total=total,
    )


@router.get(
    "/{site_id}",
    response_model=SiteResponse,
    summary="站点详情",
)
def get_site(site_id: str, db: Session = Depends(get_db)) -> SiteResponse:
    """Get a single site by id."""
    site = site_service.get_site(db, site_id)
    if site is None:
        raise HTTPException(status_code=404, detail="站点不存在")
    return SiteResponse.model_validate(site)


@router.patch(
    "/{site_id}",
    response_model=SiteResponse,
    summary="更新站点",
)
def update_site(site_id: str, data: SiteUpdate, db: Session = Depends(get_db)) -> SiteResponse:
    """Partially update site fields."""
    site = site_service.update_site(db, site_id, data)
    if site is None:
        raise HTTPException(status_code=404, detail="站点不存在")
    return SiteResponse.model_validate(site)


@router.post(
    "/{site_id}/reset-token",
    response_model=SiteResetTokenResponse,
    summary="重置站点 Token",
)
def reset_token(site_id: str, db: Session = Depends(get_db)) -> SiteResetTokenResponse:
    """Reset the site token — the old token becomes invalid immediately."""
    new_token = site_service.reset_token(db, site_id)
    if new_token is None:
        raise HTTPException(status_code=404, detail="站点不存在")
    return SiteResetTokenResponse(
        site_token=new_token,
        message="Token 已重置，旧 Token 立即失效",
    )


@router.get(
    "/{site_id}/sync-status",
    response_model=SiteSyncStatus,
    summary="同步状态",
)
def get_sync_status(site_id: str, db: Session = Depends(get_db)) -> SiteSyncStatus:
    """Get sync health overview for a site."""
    result = site_service.get_sync_status(db, site_id)
    if result is None:
        raise HTTPException(status_code=404, detail="站点不存在")
    return result


@router.delete(
    "/{site_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="删除站点",
)
def delete_site(site_id: str, db: Session = Depends(get_db)):
    """Delete a site and all its associated data (alerts, inventory, import logs)."""
    deleted = site_service.delete_site(db, site_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="站点不存在")
    return None
