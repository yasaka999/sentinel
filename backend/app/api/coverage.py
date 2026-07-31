"""Coverage inventory API routes."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.coverage import (
    CellDetailResponse,
    ComplianceResponse,
    CoverageGapListResponse,
    CoverageMatrixResponse,
    GroupedCoverageMatrixResponse,
    GroupedCoverageOverviewResponse,
    ThresholdDeviationListResponse,
    UnmappedKeyListResponse,
)
from app.schemas.inventory import InventoryListResponse
from app.services import coverage_service

router = APIRouter()


@router.get(
    "/overview",
    response_model=GroupedCoverageOverviewResponse,
    summary="覆盖概览",
)
def get_overview(db: Session = Depends(get_db)) -> GroupedCoverageOverviewResponse:
    return coverage_service.get_coverage_overview(db)


@router.get(
    "/compliance",
    response_model=ComplianceResponse,
    summary="合规督查",
)
def get_compliance(
    site_id: str | None = Query(default=None, description="站点 ID（可选）"),
    db: Session = Depends(get_db),
) -> ComplianceResponse:
    """Per-site baseline deployment compliance with non-compliant item list."""
    return coverage_service.get_site_compliance(db, site_id=site_id)


@router.get(
    "/matrix",
    response_model=CoverageMatrixResponse | GroupedCoverageMatrixResponse,
    summary="覆盖矩阵",
)
def get_matrix(
    site_ids: str | None = Query(default=None, description="站点 ID，逗号分隔"),
    grouped: bool = Query(default=False, description="是否返回分组聚合结构"),
    db: Session = Depends(get_db),
) -> CoverageMatrixResponse | GroupedCoverageMatrixResponse:
    """Build the coverage matrix (categories × sites).

    When grouped=true, returns grouped aggregation with category_group_map.
    """
    ids = [s.strip() for s in site_ids.split(",") if s.strip()] if site_ids else None
    return coverage_service.get_coverage_matrix(db, site_ids=ids, grouped=grouped)


@router.get(
    "/cell-detail",
    response_model=CellDetailResponse,
    summary="矩阵格子主机明细",
)
def get_cell_detail_api(
    site_id: str = Query(..., description="站点 ID"),
    metric_category: str = Query(..., description="指标大类"),
    db: Session = Depends(get_db),
) -> CellDetailResponse:
    """Get host-level detail for a matrix cell."""
    return coverage_service.get_cell_detail(db, site_id, metric_category)


@router.get(
    "/gaps",
    response_model=CoverageGapListResponse,
    summary="覆盖缺口",
)
def get_gaps(
    site_id: str | None = Query(default=None, description="站点 ID（可选）"),
    db: Session = Depends(get_db),
) -> CoverageGapListResponse:
    """Find monitoring gaps where categories are missing for sites."""
    return coverage_service.get_coverage_gaps(db, site_id=site_id)


@router.get(
    "/thresholds",
    response_model=ThresholdDeviationListResponse,
    summary="阈值偏差",
)
def get_thresholds(
    site_id: str | None = Query(default=None, description="站点 ID（可选）"),
    db: Session = Depends(get_db),
) -> ThresholdDeviationListResponse:
    """List threshold deviations compared to baseline."""
    return coverage_service.get_threshold_deviations(db, site_id=site_id)


@router.get(
    "/unmapped-keys",
    response_model=UnmappedKeyListResponse,
    summary="未分类指标",
)
def get_unmapped_keys(
    site_id: str | None = Query(default=None, description="站点 ID（可选）"),
    db: Session = Depends(get_db),
) -> UnmappedKeyListResponse:
    """List item keys that could not be mapped to any known category."""
    return coverage_service.get_unmapped_keys(db, site_id=site_id)


@router.get(
    "/inventory",
    response_model=InventoryListResponse,
    summary="监控项明细",
)
def get_inventory(
    site_id: str | None = Query(default=None),
    host: str | None = Query(default=None),
    metric_category: str | None = Query(default=None),
    item_key: str | None = Query(default=None),
    has_trigger: bool | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=200),
    include_removed: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> InventoryListResponse:
    """List inventory items with filtering and pagination."""
    return coverage_service.get_inventory_list(
        db,
        site_id=site_id,
        host=host,
        metric_category=metric_category,
        item_key=item_key,
        has_trigger=has_trigger,
        page=page,
        page_size=page_size,
        include_removed=include_removed,
    )


@router.post(
    "/reclassify",
    summary="重新分类未分类指标",
)
def reclassify(
    site_id: str | None = Query(default=None, description="站点 ID（可选，不传则所有站点）"),
    db: Session = Depends(get_db),
) -> dict:
    """Re-map all unmapped inventory items using current mapping rules."""
    return coverage_service.reclassify_inventory(db, site_id=site_id)
