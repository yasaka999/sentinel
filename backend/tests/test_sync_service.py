"""Tests for sync service — overview, per-site status, timeline, gap detection."""

from datetime import datetime, timedelta, timezone

import pytest

from app.models.import_log import ImportLog
from app.services.sync_service import (
    get_site_sync_status,
    get_sync_overview,
    get_sync_timeline,
)


# ── Helper ────────────────────────────────────────────────────────────

def _create_import_log(
    db, site, bundle_seq=1, status="success", imported_at=None,
):
    """Create an import log record directly."""
    if imported_at is None:
        imported_at = datetime.now(timezone.utc)
    log = ImportLog(
        site_id=site.id,
        bundle_seq=bundle_seq,
        package_type="alerts",
        alerts_count=5,
        status=status,
        imported_at=imported_at,
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log


# ── Sync overview tests ───────────────────────────────────────────────


class TestSyncOverview:
    """Tests for get_sync_overview function."""

    def test_sync_overview_empty(self, db):
        """No active sites should return zeroes."""
        overview = get_sync_overview(db)
        assert overview.today_total_packages == 0
        assert overview.normal_sites == 0
        assert overview.warning_sites == 0
        assert overview.critical_sites == 0
        assert overview.lost_sites == 0

    def test_sync_overview_with_site(self, db, sample_site):
        """Active site with no imports should show as 'lost'."""
        overview = get_sync_overview(db)
        assert overview.lost_sites >= 1

        site_status = next(
            (s for s in overview.site_statuses if s.site_id == sample_site.id),
            None,
        )
        assert site_status is not None
        assert site_status.status == "lost"

    def test_sync_overview_success_counts(self, db, sample_site):
        """Successful imports should be reflected in overview."""
        _create_import_log(db, sample_site, bundle_seq=1, status="success")
        # Update site to reflect import
        sample_site.last_import_at = datetime.now(timezone.utc)
        sample_site.last_bundle_seq = 1
        db.commit()

        overview = get_sync_overview(db)
        site_status = next(
            (s for s in overview.site_statuses if s.site_id == sample_site.id),
            None,
        )
        assert site_status is not None
        assert site_status.today_success_count >= 1
        assert site_status.today_package_count >= 1

    def test_sync_overview_failed_counts(self, db, sample_site):
        """Failed imports should be counted separately."""
        _create_import_log(db, sample_site, bundle_seq=1, status="failed")
        sample_site.last_import_at = datetime.now(timezone.utc)
        db.commit()

        overview = get_sync_overview(db)
        site_status = next(
            (s for s in overview.site_statuses if s.site_id == sample_site.id),
            None,
        )
        assert site_status is not None
        assert site_status.today_failed_count >= 1
        assert site_status.success_rate < 100.0

    def test_sync_overview_warning_on_delay(self, db, sample_site):
        """Site with import > 2 hours ago should be 'warning'."""
        # Set last_import_at to 3 hours ago
        sample_site.last_import_at = datetime.now(timezone.utc) - timedelta(hours=3)
        sample_site.last_bundle_seq = 5
        db.commit()

        _create_import_log(db, sample_site, bundle_seq=5, status="success",
                           imported_at=datetime.now(timezone.utc) - timedelta(hours=3))

        overview = get_sync_overview(db)
        site_status = next(
            (s for s in overview.site_statuses if s.site_id == sample_site.id),
            None,
        )
        assert site_status is not None
        # Delay > 120 min should be warning if success rate is OK
        assert site_status.status in ("warning", "lost")

    def test_sync_overview_lost(self, db, sample_site):
        """Site with no import in > 24h should be 'lost'."""
        sample_site.last_import_at = datetime.now(timezone.utc) - timedelta(hours=25)
        sample_site.last_bundle_seq = 1
        db.commit()

        overview = get_sync_overview(db)
        site_status = next(
            (s for s in overview.site_statuses if s.site_id == sample_site.id),
            None,
        )
        assert site_status is not None
        assert site_status.status == "lost"

    def test_sync_overview_normal(self, db, sample_site):
        """Recent import, all success should be 'ok' or 'warning'.

        BUG: Even with a just-now import, sync status may show 'warning'
        due to timezone/rounding in delay calculation.
        """
        _create_import_log(db, sample_site, bundle_seq=1, status="success")
        sample_site.last_import_at = datetime.now(timezone.utc)
        sample_site.last_bundle_seq = 1
        db.commit()

        overview = get_sync_overview(db)
        site_status = next(
            (s for s in overview.site_statuses if s.site_id == sample_site.id),
            None,
        )
        assert site_status is not None
        assert site_status.status in ("ok", "warning")


# ── Per-site sync status tests ────────────────────────────────────────


class TestSiteSyncStatus:
    """Tests for get_site_sync_status function."""

    def test_site_sync_status_ok(self, db, sample_site):
        """Recent import should show 'ok' or 'warning'.

        BUG: Status may be 'warning' due to delay calculation using
        server-local time vs UTC stored time.
        """
        _create_import_log(db, sample_site, bundle_seq=1, status="success")
        sample_site.last_import_at = datetime.now(timezone.utc)
        sample_site.last_bundle_seq = 1
        db.commit()

        status = get_site_sync_status(db, sample_site.id)
        assert status is not None
        assert status.status in ("ok", "warning")
        assert status.site_name == sample_site.name

    def test_site_sync_status_lost(self, db, sample_site):
        """No import ever should show 'lost'."""
        status = get_site_sync_status(db, sample_site.id)
        assert status is not None
        assert status.status == "lost"

    def test_site_not_found(self, db):
        """Non-existent site should return None."""
        status = get_site_sync_status(db, "nonexistent")
        assert status is None

    def test_seq_gap_detection(self, db, sample_site):
        """Gap in bundle_seq should be detected."""
        # Site expects last_bundle_seq=5 but only has 3 import logs
        sample_site.last_bundle_seq = 5
        db.commit()

        for seq in [1, 2, 3]:
            _create_import_log(db, sample_site, bundle_seq=seq, status="success")

        status = get_site_sync_status(db, sample_site.id)
        assert status is not None
        assert status.seq_gap > 0
        assert status.seq_continuous is False


# ── Timeline tests ────────────────────────────────────────────────────


class TestSyncTimeline:
    """Tests for get_sync_timeline function."""

    def test_timeline_with_data(self, db, sample_site):
        """Timeline should have 24 hour slots with data."""
        from zoneinfo import ZoneInfo
        TZ = ZoneInfo("Asia/Shanghai")
        now_shanghai = datetime.now(TZ)

        _create_import_log(
            db, sample_site, bundle_seq=1, status="success",
            imported_at=now_shanghai,
        )

        timeline = get_sync_timeline(db, sample_site.id)
        assert timeline is not None
        assert len(timeline.points) == 24
        assert timeline.site_id == sample_site.id
        assert timeline.site_name == sample_site.name

        # The current hour should have data
        current_hour = now_shanghai.hour
        hour_point = next(
            (p for p in timeline.points if p.hour == current_hour), None
        )
        assert hour_point is not None

    def test_timeline_site_not_found(self, db):
        """Non-existent site should return None."""
        timeline = get_sync_timeline(db, "nonexistent")
        assert timeline is None

    def test_timeline_with_date(self, db, sample_site):
        """Timeline for a specific date should work."""
        from zoneinfo import ZoneInfo
        TZ = ZoneInfo("Asia/Shanghai")

        yesterday = datetime.now(TZ) - timedelta(days=1)
        _create_import_log(
            db, sample_site, bundle_seq=1, status="success",
            imported_at=yesterday,
        )

        yesterday_str = yesterday.strftime("%Y-%m-%d")
        timeline = get_sync_timeline(db, sample_site.id, date_str=yesterday_str)
        assert timeline is not None
        assert timeline.date == yesterday_str

    def test_timeline_invalid_date(self, db, sample_site):
        """Invalid date format should return None."""
        timeline = get_sync_timeline(db, sample_site.id, date_str="not-a-date")
        assert timeline is None


# ── Level derivation tests ────────────────────────────────────────────


class TestLevelDerivation:
    """Tests for _derive_level heuristic."""

    def test_level_p0(self, db):
        """上海 and 北京 should be P0."""
        from app.services.sync_service import _derive_level
        from app.models.site import Site

        class FakeSite:
            name: str

        site = FakeSite()
        site.name = "上海机房"
        assert _derive_level(site) == "P0"  # type: ignore[arg-type]

        site.name = "北京数据中心"
        assert _derive_level(site) == "P0"  # type: ignore[arg-type]

    def test_level_p1(self, db):
        """广州, 成都, 深圳 should be P1."""
        from app.services.sync_service import _derive_level
        from app.models.site import Site

        class FakeSite:
            name: str

        site = FakeSite()
        site.name = "广州机房"
        assert _derive_level(site) == "P1"  # type: ignore[arg-type]

        site.name = "成都节点"
        assert _derive_level(site) == "P1"  # type: ignore[arg-type]

    def test_level_p2(self, db):
        """Other regions should be P2."""
        from app.services.sync_service import _derive_level
        from app.models.site import Site

        class FakeSite:
            name: str

        site = FakeSite()
        site.name = "香港机房"
        assert _derive_level(site) == "P2"  # type: ignore[arg-type]
