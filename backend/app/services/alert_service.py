"""Alert aggregation service — query, detail, ack, notes, history."""

import datetime
from datetime import timezone

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models.alert import Alert, AlertStatusHistory
from app.schemas.alert import (
    AlertDetailResponse,
    AlertListQueryParams,
    AlertListResponse,
    AlertResponse,
    AlertStatusHistoryItem,
    severity_to_label,
    status_to_label,
)


# ── Helpers ───────────────────────────────────────────────────────────


def compute_duration(alert: Alert) -> int:
    """Duration in seconds: now - first_seen_at (or recovered_at - first_seen_at)."""
    now = datetime.datetime.now(timezone.utc)
    first = alert.first_seen_at
    if first.tzinfo is None:
        first = first.replace(tzinfo=timezone.utc)

    if alert.status == "recovered" and alert.recovered_at is not None:
        end = alert.recovered_at
        if end.tzinfo is None:
            end = end.replace(tzinfo=timezone.utc)
    else:
        end = now

    delta = end - first
    return max(0, int(delta.total_seconds()))


def _alert_to_response(alert: Alert) -> AlertResponse:
    """Map an Alert ORM object to AlertResponse, including computed fields."""
    return AlertResponse(
        alert_id=alert.alert_id,
        site_id=alert.site_id,
        site_name=alert.site.name if alert.site else "",
        source_system=alert.source_system,
        source_eventid=alert.source_eventid,
        host=alert.host,
        host_ip=alert.host_ip,
        item_key=alert.item_key,
        severity=alert.severity,
        severity_label=severity_to_label(alert.severity),
        status=alert.status,
        status_label=status_to_label(alert.status),
        message=alert.message,
        first_seen_at=alert.first_seen_at,
        last_seen_at=alert.last_seen_at,
        recovered_at=alert.recovered_at,
        center_acked_at=alert.center_acked_at,
        center_ack_user=alert.center_ack_user,
        center_note=alert.center_note,
        duration_seconds=compute_duration(alert),
        created_at=alert.created_at,
        updated_at=alert.updated_at,
    )


def _build_filter_conditions(params: AlertListQueryParams) -> list:
    """Build SQLAlchemy WHERE expressions from query params."""
    conditions: list = []

    if params.site_id:
        conditions.append(Alert.site_id == params.site_id)

    if params.severities:
        conditions.append(Alert.severity.in_(params.severities))
    elif params.severity is not None:
        conditions.append(Alert.severity == params.severity)

    if params.status:
        conditions.append(Alert.status == params.status)

    if params.host:
        conditions.append(Alert.host.ilike(f"%{params.host}%"))

    if params.item_key:
        conditions.append(Alert.item_key.ilike(f"%{params.item_key}%"))

    if params.keyword:
        conditions.append(
            or_(
                Alert.host.ilike(f"%{params.keyword}%"),
                Alert.message.ilike(f"%{params.keyword}%"),
            )
        )

    now = datetime.datetime.now(timezone.utc)
    if params.time_range:
        if params.time_range == "1h":
            conditions.append(Alert.last_seen_at >= now - datetime.timedelta(hours=1))
        elif params.time_range == "24h":
            conditions.append(Alert.last_seen_at >= now - datetime.timedelta(hours=24))
        elif params.time_range == "7d":
            conditions.append(Alert.last_seen_at >= now - datetime.timedelta(days=7))

    if params.start_time:
        conditions.append(Alert.last_seen_at >= params.start_time)

    if params.end_time:
        conditions.append(Alert.last_seen_at <= params.end_time)

    return conditions


def _apply_sorting(stmt, params: AlertListQueryParams):
    """Apply sort_by / sort_order to a select statement."""
    sort_map = {
        "last_seen_at": Alert.last_seen_at,
        "severity": Alert.severity,
        "first_seen_at": Alert.first_seen_at,
    }
    sort_column = sort_map.get(params.sort_by or "", Alert.last_seen_at)
    descending = params.sort_order != "asc"
    return stmt.order_by(sort_column.desc() if descending else sort_column.asc())


# ── Public service functions ──────────────────────────────────────────


def get_alerts(
    db: Session, params: AlertListQueryParams
) -> tuple[list[Alert], int, dict[int, int], dict[str, int]]:
    """List alerts with filters, returning (alerts, total, severity_counts, status_counts).

    Aggregate counts (severity_counts, status_counts) reflect the full
    filtered set, not just the current page.
    """
    conditions = _build_filter_conditions(params)

    # ── Counts ────────────────────────────────────────────────────
    count_stmt = select(func.count(Alert.alert_id)).where(*conditions)
    total: int = db.scalar(count_stmt) or 0

    sev_stmt = (
        select(Alert.severity, func.count(Alert.alert_id))
        .where(*conditions)
        .group_by(Alert.severity)
    )
    severity_counts: dict[int, int] = {}
    for row in db.execute(sev_stmt).all():
        severity_counts[row[0]] = row[1]

    status_stmt = (
        select(Alert.status, func.count(Alert.alert_id))
        .where(*conditions)
        .group_by(Alert.status)
    )
    status_counts: dict[str, int] = {}
    for row in db.execute(status_stmt).all():
        status_counts[row[0]] = row[1]

    # ── Main query ────────────────────────────────────────────────
    stmt = select(Alert).options(joinedload(Alert.site)).where(*conditions)
    stmt = _apply_sorting(stmt, params)
    offset = (params.page - 1) * params.page_size
    stmt = stmt.offset(offset).limit(params.page_size)
    alerts = list(db.execute(stmt).unique().scalars().all())

    return alerts, total, severity_counts, status_counts


def get_alert_detail(db: Session, alert_id: str) -> AlertDetailResponse | None:
    """Get a single alert with full detail, history, and related alerts."""
    alert = db.get(Alert, alert_id)
    if alert is None:
        return None

    # Ensure site is loaded
    if alert.site is None:
        db.execute(select(Alert).options(joinedload(Alert.site)).where(Alert.alert_id == alert_id))
        alert = db.get(Alert, alert_id)

    # Status history
    history_stmt = (
        select(AlertStatusHistory)
        .where(AlertStatusHistory.alert_id == alert_id)
        .order_by(AlertStatusHistory.changed_at.desc())
    )
    history = list(db.execute(history_stmt).scalars().all())

    # Related alerts: same site + host, different alert_id, only problem/ack, limit 10
    related_alerts: list[AlertResponse] = []
    if alert.host and alert.site_id:
        related_stmt = (
            select(Alert)
            .options(joinedload(Alert.site))
            .where(
                Alert.site_id == alert.site_id,
                Alert.host == alert.host,
                Alert.alert_id != alert_id,
                Alert.status.in_(["problem", "ack"]),
            )
            .order_by(Alert.last_seen_at.desc())
            .limit(10)
        )
        related = list(db.execute(related_stmt).unique().scalars().all())
        related_alerts = [_alert_to_response(r) for r in related]

    detail = AlertDetailResponse(
        alert_id=alert.alert_id,
        site_id=alert.site_id,
        site_name=alert.site.name if alert.site else "",
        source_system=alert.source_system,
        source_eventid=alert.source_eventid,
        host=alert.host,
        host_ip=alert.host_ip,
        item_key=alert.item_key,
        severity=alert.severity,
        severity_label=severity_to_label(alert.severity),
        status=alert.status,
        status_label=status_to_label(alert.status),
        message=alert.message,
        first_seen_at=alert.first_seen_at,
        last_seen_at=alert.last_seen_at,
        recovered_at=alert.recovered_at,
        center_acked_at=alert.center_acked_at,
        center_ack_user=alert.center_ack_user,
        center_note=alert.center_note,
        duration_seconds=compute_duration(alert),
        created_at=alert.created_at,
        updated_at=alert.updated_at,
        status_history=[
            AlertStatusHistoryItem.model_validate(h) for h in history
        ],
        related_alerts=related_alerts,
    )
    return detail


def ack_alert(
    db: Session, alert_id: str, ack_user: str, note: str | None
) -> Alert | None:
    """Acknowledge an alert. Only transitions status from problem → ack.

    If the alert is already ack or recovered, only updates center_acked_at/
    user/note without changing status.
    """
    now = datetime.datetime.now(timezone.utc)
    alert = db.get(Alert, alert_id)
    if alert is None:
        return None

    old_status = alert.status

    alert.center_acked_at = now
    alert.center_ack_user = ack_user
    if note is not None:
        alert.center_note = note

    # Only change status when currently problem
    if old_status == "problem":
        alert.status = "ack"
        history = AlertStatusHistory(
            alert_id=alert_id,
            old_status=old_status,
            new_status="ack",
            changed_at=now,
            source="center_ack",
        )
        db.add(history)

    db.commit()
    db.refresh(alert)
    return alert


def update_note(db: Session, alert_id: str, note: str) -> Alert | None:
    """Update center_note without changing status."""
    alert = db.get(Alert, alert_id)
    if alert is None:
        return None

    alert.center_note = note
    db.commit()
    db.refresh(alert)
    return alert


def get_status_history(db: Session, alert_id: str) -> list[AlertStatusHistory]:
    """Return status history ordered by changed_at descending."""
    stmt = (
        select(AlertStatusHistory)
        .where(AlertStatusHistory.alert_id == alert_id)
        .order_by(AlertStatusHistory.changed_at.desc())
    )
    return list(db.execute(stmt).scalars().all())
