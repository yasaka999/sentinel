"""Sync monitoring API — sync health overview, per-site status, and timeline."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.sync import SyncOverview, SyncSiteStatus, SyncTimelineResponse
from app.services import sync_service

router = APIRouter()


@router.get("/overview", response_model=SyncOverview)
def overview(db: Session = Depends(get_db)) -> SyncOverview:
    """Aggregate sync health across all active sites."""
    return sync_service.get_sync_overview(db)


@router.get("/sites/{site_id}/status", response_model=SyncSiteStatus)
def site_status(site_id: str, db: Session = Depends(get_db)) -> SyncSiteStatus:
    """Per-site sync health metrics."""
    result = sync_service.get_site_sync_status(db, site_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Site not found")
    return result


@router.get("/sites/{site_id}/timeline", response_model=SyncTimelineResponse)
def site_timeline(
    site_id: str,
    date: str | None = Query(default=None, description="Date in YYYY-MM-DD format"),
    db: Session = Depends(get_db),
) -> SyncTimelineResponse:
    """24-hour import timeline for a site."""
    result = sync_service.get_sync_timeline(db, site_id, date)
    if result is None:
        raise HTTPException(status_code=404, detail="Site not found")
    return result
