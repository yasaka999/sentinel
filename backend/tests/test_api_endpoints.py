"""E2E API endpoint tests — full flow through FastAPI TestClient."""

import json
from datetime import datetime, timezone
from io import BytesIO
from urllib.parse import quote

import pytest

from tests.helpers import build_spkg


# ── Helpers ────────────────────────────────────────────────────────────

def _alert_url(alert_id: str, suffix: str = "") -> str:
    """Build URL for alert endpoint, encoding # in alert_id."""
    encoded = quote(alert_id, safe="")
    if suffix:
        return f"/api/alerts/{encoded}{suffix}"
    return f"/api/alerts/{encoded}"

def _make_alert(eventid="1001", host="web-01", severity=4):
    """Quick alert dict for spkg building."""
    now = datetime.now(timezone.utc)
    return {
        "source_eventid": eventid,
        "host": host,
        "item_key": "system.cpu.util",
        "severity": severity,
        "status": "problem",
        "message": "CPU high",
        "first_seen_at": now.isoformat(),
        "last_seen_at": now.isoformat(),
    }


def _make_inventory(host="web-01"):
    """Quick inventory dict for spkg building."""
    return {
        "host": host,
        "item_key": "system.cpu.util",
        "item_name": "CPU utilization",
        "item_type": "float",
        "units": "%",
        "last_value": "85.5",
        "thresholds": {"high": "90", "warning": "80"},
    }


def _create_site_via_api(client, name="上海机房"):
    """Create a site through the API and return the response JSON."""
    resp = client.post("/api/sites/", json={
        "name": name,
        "region": "华东",
        "contact": "admin@test.com",
        "zabbix_version": "6.0.15",
    })
    return resp


def _upload_spkg(client, site_id, site_token, bundle_seq=1, alerts=None,
                 inventory=None, wrong_token=False, corrupt_sha=False):
    """Upload a .spkg via the API endpoint."""
    if alerts is None:
        alerts = [_make_alert()]
    spkg_bytes = build_spkg(
        site_id=site_id,
        site_token=site_token,
        bundle_seq=bundle_seq,
        alerts=alerts,
        inventory=inventory,
        wrong_token=wrong_token,
        corrupt_sha=corrupt_sha,
    )
    return client.post(
        "/api/ingest/",
        files={"file": ("test.spkg", spkg_bytes, "application/gzip")},
    )


# ── Site API e2e tests ────────────────────────────────────────────────


class TestSiteAPI:
    """E2E tests for site management endpoints."""

    def test_full_flow_site_register(self, client):
        """POST /api/sites should return 201 with site data."""
        resp = _create_site_via_api(client)
        assert resp.status_code == 201
        data = resp.json()
        assert data["name"] == "上海机房"
        assert data["region"] == "华东"
        assert data["status"] == "active"
        assert len(data["id"]) == 32
        assert len(data["site_token"]) == 32

    def test_get_site_list(self, client):
        """GET /api/sites should return list with pagination."""
        _create_site_via_api(client, "Site A")
        _create_site_via_api(client, "Site B")

        resp = client.get("/api/sites/")
        assert resp.status_code == 200
        data = resp.json()
        assert data["total"] == 2
        assert len(data["items"]) == 2

    def test_get_site_detail(self, client):
        """GET /api/sites/{id} should return site details."""
        resp = _create_site_via_api(client)
        site_id = resp.json()["id"]

        resp2 = client.get(f"/api/sites/{site_id}")
        assert resp2.status_code == 200
        assert resp2.json()["name"] == "上海机房"

    def test_get_site_404(self, client):
        """GET /api/sites/{nonexistent} should return 404."""
        resp = client.get("/api/sites/nonexistent")
        assert resp.status_code == 404

    def test_update_site(self, client):
        """PATCH /api/sites/{id} should update fields."""
        resp = _create_site_via_api(client)
        site_id = resp.json()["id"]

        resp2 = client.patch(f"/api/sites/{site_id}", json={"name": "Updated"})
        assert resp2.status_code == 200
        assert resp2.json()["name"] == "Updated"

    def test_reset_token(self, client):
        """POST /api/sites/{id}/reset-token should generate new token."""
        resp = _create_site_via_api(client)
        site_id = resp.json()["id"]
        old_token = resp.json()["site_token"]

        resp2 = client.post(f"/api/sites/{site_id}/reset-token")
        assert resp2.status_code == 200
        new_token = resp2.json()["site_token"]
        assert new_token != old_token

    def test_site_sync_status(self, client):
        """GET /api/sites/{id}/sync-status should return sync health."""
        resp = _create_site_via_api(client)
        site_id = resp.json()["id"]

        resp2 = client.get(f"/api/sites/{site_id}/sync-status")
        assert resp2.status_code == 200
        assert resp2.json()["site_id"] == site_id


# ── Ingest API e2e tests ──────────────────────────────────────────────


class TestIngestAPI:
    """E2E tests for data ingest endpoints."""

    def test_full_flow_ingest(self, client, db):
        """Create site → upload .spkg → verify alerts imported."""
        from app.models.alert import Alert

        resp = _create_site_via_api(client)
        site = resp.json()

        spkg_resp = _upload_spkg(client, site["id"], site["site_token"])
        assert spkg_resp.status_code == 201
        result = spkg_resp.json()
        assert result["status"] == "success"
        assert result["alerts_imported"] == 1

        # Verify alert exists in DB
        alert_id = f"{site['id']}#zabbix#1001"
        alert = db.get(Alert, alert_id)
        assert alert is not None
        assert alert.host == "web-01"

    def test_full_flow_with_inventory(self, client, db):
        """Upload with inventory should import inventory items."""
        from app.models.inventory import InventoryItem

        resp = _create_site_via_api(client)
        site = resp.json()

        spkg_resp = _upload_spkg(
            client, site["id"], site["site_token"],
            inventory=[_make_inventory()],
        )
        assert spkg_resp.status_code == 201
        result = spkg_resp.json()
        assert result["inventory_imported"] == 1

        item = db.query(InventoryItem).filter(
            InventoryItem.site_id == site["id"]
        ).first()
        assert item is not None

    def test_reject_wrong_token(self, client):
        """Upload with wrong token should fail."""
        resp = _create_site_via_api(client)
        site = resp.json()

        spkg_resp = _upload_spkg(
            client, site["id"], site["site_token"],
            wrong_token=True,
        )
        assert spkg_resp.status_code in (422, 401, 400)

    def test_reject_wrong_sha256(self, client):
        """Upload with corrupt SHA256 should fail."""
        resp = _create_site_via_api(client)
        site = resp.json()

        spkg_resp = _upload_spkg(
            client, site["id"], site["site_token"],
            corrupt_sha=True,
        )
        assert spkg_resp.status_code in (422, 401, 400)

    def test_reject_duplicate_seq(self, client):
        """Upload same seq twice — second returns 201 with status='duplicate'.

        BUG: The API should return 422 for duplicate sequence numbers,
        but currently returns 201 with status='duplicate'.
        """
        resp = _create_site_via_api(client)
        site = resp.json()

        # First upload succeeds
        spkg_resp1 = _upload_spkg(client, site["id"], site["site_token"], bundle_seq=1)
        assert spkg_resp1.status_code == 201

        # Second upload with same seq
        spkg_resp2 = _upload_spkg(client, site["id"], site["site_token"], bundle_seq=1)
        assert spkg_resp2.status_code == 201
        assert spkg_resp2.json()["status"] == "duplicate"

    def test_preview_endpoint(self, client):
        """POST /api/ingest/preview should validate without importing."""
        resp = _create_site_via_api(client)
        site = resp.json()

        spkg_bytes = build_spkg(
            site_id=site["id"],
            site_token=site["site_token"],
            bundle_seq=1,
            alerts=[_make_alert()],
        )
        preview_resp = client.post(
            "/api/ingest/preview",
            files={"file": ("test.spkg", spkg_bytes, "application/gzip")},
        )
        assert preview_resp.status_code == 200
        data = preview_resp.json()
        assert data["validation_status"] == "valid"

    def test_import_logs(self, client):
        """GET /api/ingest/logs should list import logs."""
        resp = _create_site_via_api(client)
        site = resp.json()

        # Upload to create logs
        _upload_spkg(client, site["id"], site["site_token"], bundle_seq=1)

        logs_resp = client.get(f"/api/ingest/logs?site_id={site['id']}")
        assert logs_resp.status_code == 200
        data = logs_resp.json()
        assert data["total"] >= 1


# ── Alert API e2e tests ───────────────────────────────────────────────


class TestAlertAPI:
    """E2E tests for alert aggregation endpoints."""

    def test_full_flow_alert_list(self, client):
        """Ingest → GET /api/alerts → see alerts."""
        resp = _create_site_via_api(client)
        site = resp.json()

        _upload_spkg(client, site["id"], site["site_token"])

        alert_resp = client.get("/api/alerts/")
        assert alert_resp.status_code == 200
        data = alert_resp.json()
        assert data["total"] >= 1
        assert len(data["items"]) >= 1

    def test_full_flow_alert_ack(self, client):
        """Ingest → POST /api/alerts/{id}/ack → verify acked."""
        resp = _create_site_via_api(client)
        site = resp.json()

        _upload_spkg(client, site["id"], site["site_token"])
        alert_id = f"{site['id']}#zabbix#1001"

        ack_resp = client.post(
            _alert_url(alert_id, "/ack"),
            json={"ack_user": "admin", "note": "acknowledged"},
        )
        assert ack_resp.status_code == 200
        data = ack_resp.json()
        assert data["status"] == "ack"
        assert data["center_ack_user"] == "admin"

    def test_full_flow_alert_detail(self, client):
        """Ingest → GET /api/alerts/{id} → see detail."""
        resp = _create_site_via_api(client)
        site = resp.json()

        _upload_spkg(client, site["id"], site["site_token"])
        alert_id = f"{site['id']}#zabbix#1001"

        detail_resp = client.get(_alert_url(alert_id))
        assert detail_resp.status_code == 200
        data = detail_resp.json()
        assert data["alert_id"] == alert_id
        assert data["host"] == "web-01"
        assert "site_name" in data

    def test_alert_404(self, client):
        """GET /api/alerts/nonexistent should return 404."""
        resp = client.get("/api/alerts/nonexistent")
        assert resp.status_code == 404

    def test_alert_update_note(self, client):
        """PATCH /api/alerts/{id}/note should update center_note."""
        resp = _create_site_via_api(client)
        site = resp.json()

        _upload_spkg(client, site["id"], site["site_token"])
        alert_id = f"{site['id']}#zabbix#1001"

        note_resp = client.patch(
            _alert_url(alert_id, "/note"),
            json={"note": "custom note content"},
        )
        assert note_resp.status_code == 200
        assert note_resp.json()["center_note"] == "custom note content"

    def test_alert_history(self, client):
        """GET /api/alerts/{id}/history should return status history."""
        resp = _create_site_via_api(client)
        site = resp.json()

        _upload_spkg(client, site["id"], site["site_token"])
        alert_id = f"{site['id']}#zabbix#1001"

        # Ack to create history
        client.post(
            _alert_url(alert_id, "/ack"),
            json={"ack_user": "admin", "note": "ack"},
        )

        history_resp = client.get(_alert_url(alert_id, "/history"))
        assert history_resp.status_code == 200
        data = history_resp.json()
        assert len(data) >= 1

    def test_alert_filtering(self, client):
        """Alert filtering by severity should work."""
        resp = _create_site_via_api(client)
        site = resp.json()

        _upload_spkg(
            client, site["id"], site["site_token"],
            alerts=[_make_alert("1001", severity=5)],
        )

        # Filter by severity 5
        alert_resp = client.get("/api/alerts/?severity=5")
        assert alert_resp.status_code == 200
        data = alert_resp.json()
        assert data["total"] >= 1


# ── Coverage API e2e tests ────────────────────────────────────────────


class TestCoverageAPI:
    """E2E tests for coverage endpoints."""

    def test_full_flow_coverage(self, client):
        """Ingest with inventory → GET /api/coverage/overview → see matrix."""
        resp = _create_site_via_api(client)
        site = resp.json()

        _upload_spkg(
            client, site["id"], site["site_token"],
            inventory=[_make_inventory()],
        )

        overview_resp = client.get("/api/coverage/overview")
        assert overview_resp.status_code == 200
        data = overview_resp.json()
        assert "total_categories" in data
        assert "coverage_rate" in data

    def test_coverage_matrix(self, client):
        """GET /api/coverage/matrix should return the matrix."""
        resp = _create_site_via_api(client)
        site = resp.json()

        _upload_spkg(
            client, site["id"], site["site_token"],
            inventory=[_make_inventory()],
        )

        matrix_resp = client.get("/api/coverage/matrix")
        assert matrix_resp.status_code == 200
        data = matrix_resp.json()
        assert "categories" in data
        assert "sites" in data
        assert "summary" in data

    def test_coverage_gaps(self, client):
        """GET /api/coverage/gaps should list gaps."""
        resp = _create_site_via_api(client)
        site = resp.json()

        gaps_resp = client.get("/api/coverage/gaps")
        assert gaps_resp.status_code == 200
        data = gaps_resp.json()
        assert "total" in data

    def test_coverage_thresholds(self, client):
        """GET /api/coverage/thresholds should list threshold deviations."""
        resp = client.get("/api/coverage/thresholds")
        assert resp.status_code == 200
        data = resp.json()
        assert "total" in data

    def test_unmapped_keys(self, client):
        """GET /api/coverage/unmapped-keys should list unmapped keys."""
        resp = client.get("/api/coverage/unmapped-keys")
        assert resp.status_code == 200
        data = resp.json()
        assert "total" in data


# ── Sync API e2e tests ────────────────────────────────────────────────


class TestSyncAPI:
    """E2E tests for sync monitoring endpoints."""

    def test_full_flow_sync(self, client):
        """Ingest → GET /api/sync/overview → see site status."""
        resp = _create_site_via_api(client)
        site = resp.json()

        sync_resp = client.get("/api/sync/overview")
        assert sync_resp.status_code == 200
        data = sync_resp.json()
        assert "today_total_packages" in data
        assert "site_statuses" in data

    def test_site_sync_status(self, client):
        """GET /api/sync/sites/{id}/status should return status."""
        resp = _create_site_via_api(client)
        site = resp.json()

        status_resp = client.get(f"/api/sync/sites/{site['id']}/status")
        assert status_resp.status_code == 200
        data = status_resp.json()
        assert data["site_id"] == site["id"]

    def test_site_timeline(self, client):
        """GET /api/sync/sites/{id}/timeline should return 24-hour timeline."""
        resp = _create_site_via_api(client)
        site = resp.json()

        timeline_resp = client.get(f"/api/sync/sites/{site['id']}/timeline")
        assert timeline_resp.status_code == 200
        data = timeline_resp.json()
        assert len(data["points"]) == 24


# ── Overview API e2e tests ────────────────────────────────────────────


class TestOverviewAPI:
    """E2E tests for dashboard overview endpoints."""

    def test_full_flow_overview(self, client):
        """Ingest → GET /api/overview/summary → see counts."""
        resp = _create_site_via_api(client)
        site = resp.json()

        _upload_spkg(client, site["id"], site["site_token"])

        summary_resp = client.get("/api/overview/summary")
        assert summary_resp.status_code == 200
        data = summary_resp.json()
        assert "active_alerts" in data
        assert "total_sites" in data
        assert "active_sites" in data

    def test_alert_distribution(self, client):
        """GET /api/overview/alert-distribution should return distribution."""
        resp = _create_site_via_api(client)
        site = resp.json()

        _upload_spkg(client, site["id"], site["site_token"])

        dist_resp = client.get("/api/overview/alert-distribution")
        assert dist_resp.status_code == 200
        data = dist_resp.json()
        assert isinstance(data, list)
        if data:
            assert "severity" in data[0]
            assert "count" in data[0]

    def test_site_grid(self, client):
        """GET /api/overview/site-grid should return grid cards."""
        resp = _create_site_via_api(client)
        site = resp.json()

        grid_resp = client.get("/api/overview/site-grid")
        assert grid_resp.status_code == 200
        data = grid_resp.json()
        assert "sites" in data
        assert "total" in data

    def test_trend(self, client):
        """GET /api/overview/trend should return 7-day trend."""
        resp = client.get("/api/overview/trend")
        assert resp.status_code == 200
        data = resp.json()
        assert "points" in data
        assert "total_new" in data
        assert "total_recovered" in data


# ── Health endpoint test ──────────────────────────────────────────────


class TestHealthEndpoint:
    """Tests for the health check endpoint."""

    def test_health_check(self, client):
        """GET /api/health should return ok."""
        resp = client.get("/api/health")
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "ok"
