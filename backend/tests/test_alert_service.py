"""Tests for alert service — list, detail, ack, note, history."""

from datetime import datetime, timezone

import pytest

from app.models.alert import Alert
from app.schemas.alert import AlertListQueryParams
from app.services.alert_service import (
    ack_alert,
    get_alert_detail,
    get_alerts,
    get_status_history,
    update_note,
)


# ── Helper ────────────────────────────────────────────────────────────

def _create_alert(
    db,
    site,
    source_eventid="1001",
    host="web-01",
    item_key="system.cpu.util",
    severity=4,
    status="problem",
    message=None,
):
    """Create an alert directly in DB for testing."""
    alert_id = f"{site.id}#zabbix#{source_eventid}"
    now = datetime.now(timezone.utc)
    alert = Alert(
        alert_id=alert_id,
        site_id=site.id,
        source_system="zabbix",
        source_eventid=source_eventid,
        host=host,
        item_key=item_key,
        severity=severity,
        status=status,
        message=message,
        first_seen_at=now,
        last_seen_at=now,
    )
    db.add(alert)
    db.commit()
    db.refresh(alert)
    return alert


# ── List alerts tests ─────────────────────────────────────────────────


class TestListAlerts:
    """Tests for get_alerts function."""

    def test_list_alerts_default(self, db, sample_site):
        """Default pagination should return alerts."""
        _create_alert(db, sample_site)
        _create_alert(db, sample_site, source_eventid="1002", host="web-02")

        params = AlertListQueryParams(page=1, page_size=20)
        alerts, total, sev_counts, status_counts = get_alerts(db, params)

        assert total == 2
        assert len(alerts) == 2

    def test_list_alerts_filter_severity(self, db, sample_site):
        """Filter by severity should return only matching alerts."""
        _create_alert(db, sample_site, source_eventid="1001", severity=4)
        _create_alert(db, sample_site, source_eventid="1002", severity=2)

        params = AlertListQueryParams(severity=4)
        alerts, total, _, _ = get_alerts(db, params)

        assert total == 1
        assert alerts[0].severity == 4

    def test_list_alerts_filter_status(self, db, sample_site):
        """Filter by status should return only matching alerts."""
        _create_alert(db, sample_site, source_eventid="1001", status="problem")
        _create_alert(db, sample_site, source_eventid="1002", status="recovered")

        params = AlertListQueryParams(status="recovered")
        alerts, total, _, _ = get_alerts(db, params)

        assert total == 1
        assert alerts[0].status == "recovered"

    def test_list_alerts_filter_site(self, db, sample_site, sample_site2):
        """Filter by site_id should return only that site's alerts."""
        _create_alert(db, sample_site, source_eventid="1001")
        _create_alert(db, sample_site2, source_eventid="2001")

        params = AlertListQueryParams(site_id=sample_site.id)
        alerts, total, _, _ = get_alerts(db, params)

        assert total == 1
        assert alerts[0].site_id == sample_site.id

    def test_list_alerts_search(self, db, sample_site):
        """Search by keyword should match host or message."""
        _create_alert(db, sample_site, source_eventid="1001", host="db-master")
        _create_alert(db, sample_site, source_eventid="1002", host="web-01")

        params = AlertListQueryParams(keyword="db-master")
        alerts, total, _, _ = get_alerts(db, params)

        assert total == 1
        assert alerts[0].host == "db-master"

    def test_list_alerts_sort_by_severity_desc(self, db, sample_site):
        """Sort by severity desc should order correctly."""
        _create_alert(db, sample_site, source_eventid="1001", severity=2)
        _create_alert(db, sample_site, source_eventid="1002", severity=5)

        params = AlertListQueryParams(sort_by="severity", sort_order="desc")
        alerts, total, _, _ = get_alerts(db, params)

        assert total == 2
        assert alerts[0].severity == 5
        assert alerts[1].severity == 2

    def test_list_alerts_pagination(self, db, sample_site):
        """Pagination should work correctly."""
        for i in range(5):
            _create_alert(db, sample_site, source_eventid=str(1000 + i))

        params = AlertListQueryParams(page=1, page_size=2)
        alerts, total, _, _ = get_alerts(db, params)

        assert total == 5
        assert len(alerts) == 2  # First page has 2
        assert params.page_size == 2

    def test_list_alerts_empty(self, db):
        """Empty DB should return zero alerts."""
        params = AlertListQueryParams()
        alerts, total, sev_counts, status_counts = get_alerts(db, params)
        assert total == 0
        assert len(alerts) == 0


# ── Alert detail tests ────────────────────────────────────────────────


class TestAlertDetail:
    """Tests for get_alert_detail function."""

    def test_get_alert_detail(self, db, sample_site):
        """Should return full alert detail with all fields."""
        alert = _create_alert(db, sample_site, source_eventid="1001", severity=4)
        detail = get_alert_detail(db, alert.alert_id)

        assert detail is not None
        assert detail.alert_id == alert.alert_id
        assert detail.site_id == sample_site.id
        assert detail.site_name == sample_site.name
        assert detail.host == "web-01"
        assert detail.severity == 4
        assert detail.status == "problem"
        assert detail.status_label != ""
        assert detail.severity_label != ""
        assert detail.duration_seconds >= 0
        assert detail.status_history == []  # No history yet

    def test_get_alert_404(self, db):
        """Non-existent alert should return None."""
        detail = get_alert_detail(db, "nonexistent-alert-id")
        assert detail is None

    def test_get_alert_with_history(self, db, sample_site):
        """Alert with status history should include it in detail."""
        alert = _create_alert(db, sample_site, source_eventid="1001")

        # Ack it to create history
        ack_alert(db, alert.alert_id, "admin", None)

        detail = get_alert_detail(db, alert.alert_id)
        assert detail is not None
        assert len(detail.status_history) >= 1


# ── Ack alert tests ───────────────────────────────────────────────────


class TestAckAlert:
    """Tests for ack_alert function."""

    def test_ack_alert_problem(self, db, sample_site):
        """Acknowledge a problem alert should set center fields and change status."""
        alert = _create_alert(db, sample_site, source_eventid="1001", status="problem")

        result = ack_alert(db, alert.alert_id, "admin", "正在处理")
        assert result is not None
        assert result.status == "ack"
        assert result.center_acked_at is not None
        assert result.center_ack_user == "admin"
        assert result.center_note == "正在处理"

    def test_ack_alert_already_ack(self, db, sample_site):
        """Acknowledge an already acked alert should update time/user but keep status."""
        alert = _create_alert(db, sample_site, source_eventid="1001", status="ack")
        first_ack_time = datetime.now(timezone.utc)
        alert.center_acked_at = first_ack_time
        db.commit()

        result = ack_alert(db, alert.alert_id, "operator", "update note")
        assert result is not None
        assert result.status == "ack"  # stays ack
        assert result.center_ack_user == "operator"  # updated

    def test_ack_alert_not_found(self, db):
        """Non-existent alert should return None."""
        result = ack_alert(db, "nonexistent", "admin", None)
        assert result is None

    def test_ack_alert_no_note(self, db, sample_site):
        """Acknowledge without note should work fine."""
        alert = _create_alert(db, sample_site, source_eventid="1001")
        result = ack_alert(db, alert.alert_id, "admin", None)
        assert result is not None
        assert result.status == "ack"


# ── Update note tests ─────────────────────────────────────────────────


class TestUpdateNote:
    """Tests for update_note function."""

    def test_update_note(self, db, sample_site):
        """Should update center_note without changing status."""
        alert = _create_alert(db, sample_site, source_eventid="1001", status="problem")

        result = update_note(db, alert.alert_id, "needs investigation")
        assert result is not None
        assert result.center_note == "needs investigation"
        assert result.status == "problem"  # Unchanged

    def test_update_note_not_found(self, db):
        """Non-existent alert should return None."""
        result = update_note(db, "nonexistent", "note")
        assert result is None


# ── Status history tests ──────────────────────────────────────────────


class TestStatusHistory:
    """Tests for get_status_history function."""

    def test_get_history_empty(self, db, sample_site):
        """Alert with no status changes should return empty list."""
        alert = _create_alert(db, sample_site, source_eventid="1001")
        history = get_status_history(db, alert.alert_id)
        assert len(history) == 0

    def test_get_history_after_ack(self, db, sample_site):
        """After ack, should have one history entry."""
        alert = _create_alert(db, sample_site, source_eventid="1001")
        ack_alert(db, alert.alert_id, "admin", None)

        history = get_status_history(db, alert.alert_id)
        assert len(history) == 1
        assert history[0].old_status == "problem"
        assert history[0].new_status == "ack"
        assert history[0].source == "center_ack"
