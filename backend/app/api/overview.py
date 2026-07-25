"""Overview dashboard API routes."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.overview import (
    AlertDistribution,
    OverviewSummary,
    SiteGridResponse,
    TrendResponse,
)
from app.services import overview_service

router = APIRouter()


@router.get(
    "/summary",
    response_model=OverviewSummary,
    summary="概览汇总",
)
def get_summary(db: Session = Depends(get_db)) -> OverviewSummary:
    """Get dashboard overview summary statistics."""
    return overview_service.get_overview_summary(db)


@router.get(
    "/alert-distribution",
    response_model=list[AlertDistribution],
    summary="告警分布",
)
def get_alert_distribution(
    db: Session = Depends(get_db),
) -> list[AlertDistribution]:
    """Get active alert distribution by severity."""
    return overview_service.get_alert_distribution(db)


@router.get(
    "/site-grid",
    response_model=SiteGridResponse,
    summary="站点监控网格",
)
def get_site_grid(db: Session = Depends(get_db)) -> SiteGridResponse:
    """Get site monitoring grid cards."""
    return overview_service.get_site_grid(db)


@router.get(
    "/trend",
    response_model=TrendResponse,
    summary="告警趋势",
)
def get_trend(
    days: int = Query(7, ge=1, le=30, description="天数"),
    db: Session = Depends(get_db),
) -> TrendResponse:
    """Get alert trend data for the last N days."""
    return overview_service.get_trend(db, days=days)
