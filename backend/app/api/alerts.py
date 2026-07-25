"""Alert aggregation API routes."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.alert import (
    AlertAckRequest,
    AlertDetailResponse,
    AlertListQueryParams,
    AlertListResponse,
    AlertNoteRequest,
    AlertResponse,
    AlertStatusHistoryItem,
)
from app.services import alert_service

router = APIRouter()


@router.get(
    "/",
    response_model=AlertListResponse,
    summary="告警列表",
)
def list_alerts(
    site_id: str | None = Query(default=None, description="站点 ID"),
    severity: int | None = Query(default=None, description="严重级别"),
    severities: list[int] | None = Query(default=None, description="多个严重级别"),
    status: str | None = Query(default=None, description="状态筛选"),
    host: str | None = Query(default=None, description="主机名（模糊匹配）"),
    item_key: str | None = Query(default=None, description="指标 key（模糊匹配）"),
    keyword: str | None = Query(default=None, description="搜索关键词"),
    time_range: str | None = Query(default=None, description="时间范围: 1h, 24h, 7d"),
    start_time: str | None = Query(default=None, description="开始时间 ISO 格式"),
    end_time: str | None = Query(default=None, description="结束时间 ISO 格式"),
    sort_by: str | None = Query(default=None, description="排序字段"),
    sort_order: str | None = Query(default=None, description="排序方向: asc/desc"),
    page: int = Query(default=1, ge=1, description="页码"),
    page_size: int = Query(default=20, ge=1, le=100, description="每页条数"),
    db: Session = Depends(get_db),
) -> AlertListResponse:
    """List alerts with multi-dimensional filtering and pagination."""
    import datetime as dt

    params = AlertListQueryParams(
        site_id=site_id,
        severity=severity,
        severities=severities,
        status=status,
        host=host,
        item_key=item_key,
        keyword=keyword,
        time_range=time_range,
        start_time=dt.datetime.fromisoformat(start_time) if start_time else None,
        end_time=dt.datetime.fromisoformat(end_time) if end_time else None,
        sort_by=sort_by,
        sort_order=sort_order,
        page=page,
        page_size=page_size,
    )

    alerts, total, severity_counts, status_counts = alert_service.get_alerts(db, params)
    return AlertListResponse(
        items=[alert_service._alert_to_response(a) for a in alerts],
        total=total,
        severity_counts=severity_counts,
        status_counts=status_counts,
    )


@router.get(
    "/{alert_id}",
    response_model=AlertDetailResponse,
    summary="告警详情",
)
def get_alert(alert_id: str, db: Session = Depends(get_db)) -> AlertDetailResponse:
    """Get a single alert with full detail, history, and related alerts."""
    detail = alert_service.get_alert_detail(db, alert_id)
    if detail is None:
        raise HTTPException(status_code=404, detail="告警不存在")
    return detail


@router.post(
    "/{alert_id}/ack",
    response_model=AlertResponse,
    summary="确认告警",
)
def ack_alert(
    alert_id: str,
    body: AlertAckRequest,
    db: Session = Depends(get_db),
) -> AlertResponse:
    """Acknowledge an alert from the center side."""
    alert = alert_service.ack_alert(db, alert_id, body.ack_user, body.note)
    if alert is None:
        raise HTTPException(status_code=404, detail="告警不存在")
    return alert_service._alert_to_response(alert)


@router.patch(
    "/{alert_id}/note",
    response_model=AlertResponse,
    summary="更新备注",
)
def update_note(
    alert_id: str,
    body: AlertNoteRequest,
    db: Session = Depends(get_db),
) -> AlertResponse:
    """Update center note without changing status."""
    alert = alert_service.update_note(db, alert_id, body.note)
    if alert is None:
        raise HTTPException(status_code=404, detail="告警不存在")
    return alert_service._alert_to_response(alert)


@router.get(
    "/{alert_id}/history",
    response_model=list[AlertStatusHistoryItem],
    summary="状态变更历史",
)
def get_history(
    alert_id: str,
    db: Session = Depends(get_db),
) -> list[AlertStatusHistoryItem]:
    """Get status change history for an alert."""
    history = alert_service.get_status_history(db, alert_id)
    return [AlertStatusHistoryItem.model_validate(h) for h in history]
