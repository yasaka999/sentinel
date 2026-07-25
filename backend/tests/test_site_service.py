"""Tests for site service — CRUD, token management, sync status."""

import pytest

from app.schemas.site import SiteCreate, SiteUpdate
from app.services.site_service import (
    create_site,
    get_site,
    get_sync_status,
    list_sites,
    reset_token,
    update_site,
)


# ── Create site tests ─────────────────────────────────────────────────


class TestCreateSite:
    """Tests for create_site function."""

    def test_create_site(self, db):
        """Create site should return site with all fields."""
        data = SiteCreate(
            name="上海机房",
            region="华东",
            contact="admin@sh.example.com",
            zabbix_version="6.0.15",
        )
        site = create_site(db, data)

        assert site.id is not None
        assert len(site.id) == 32  # uuid4().hex
        assert site.name == "上海机房"
        assert site.region == "华东"
        assert site.contact == "admin@sh.example.com"
        assert site.zabbix_version == "6.0.15"
        assert site.status == "active"
        assert site.last_bundle_seq == 0

    def test_create_site_generates_token(self, db):
        """Token should be auto-generated (32 hex chars)."""
        data = SiteCreate(name="Test")
        site = create_site(db, data)

        assert site.site_token is not None
        assert len(site.site_token) == 32
        # Token should be hex
        int(site.site_token, 16)  # should not raise ValueError

    def test_create_site_minimal(self, db):
        """Create with just name should work."""
        data = SiteCreate(name="Minimal")
        site = create_site(db, data)

        assert site.name == "Minimal"
        assert site.region is None
        assert site.contact is None

    def test_create_site_unique_tokens(self, db):
        """Each site should get a different token."""
        s1 = create_site(db, SiteCreate(name="Site 1"))
        s2 = create_site(db, SiteCreate(name="Site 2"))
        assert s1.site_token != s2.site_token


# ── Get site tests ────────────────────────────────────────────────────


class TestGetSite:
    """Tests for get_site function."""

    def test_get_site(self, db):
        """Should return site by id."""
        site = create_site(db, SiteCreate(name="Test"))
        found = get_site(db, site.id)
        assert found is not None
        assert found.id == site.id
        assert found.name == "Test"

    def test_get_site_not_found(self, db):
        """Non-existent id should return None."""
        found = get_site(db, "nonexistent")
        assert found is None


# ── List sites tests ──────────────────────────────────────────────────


class TestListSites:
    """Tests for list_sites function."""

    def test_list_sites(self, db):
        """Should list all sites with pagination."""
        create_site(db, SiteCreate(name="Site A"))
        create_site(db, SiteCreate(name="Site B"))

        items, total = list_sites(db)
        assert total == 2
        assert len(items) == 2

    def test_list_sites_filter_by_name(self, db):
        """Filter by name should work."""
        create_site(db, SiteCreate(name="上海机房"))
        create_site(db, SiteCreate(name="北京机房"))

        items, total = list_sites(db, name="上海")
        assert total == 1
        assert items[0].name == "上海机房"

    def test_list_sites_filter_by_region(self, db):
        """Filter by region should work."""
        create_site(db, SiteCreate(name="Site A", region="华东"))
        create_site(db, SiteCreate(name="Site B", region="华北"))

        items, total = list_sites(db, region="华东")
        assert total == 1
        assert items[0].region == "华东"

    def test_list_sites_filter_by_status(self, db):
        """Filter by status should work."""
        create_site(db, SiteCreate(name="Active"))
        # Update second site to inactive
        site2 = create_site(db, SiteCreate(name="Inactive"))
        update_site(db, site2.id, SiteUpdate(status="inactive"))

        items, total = list_sites(db, status="inactive")
        assert total == 1
        assert items[0].name == "Inactive"

    def test_list_sites_pagination(self, db):
        """Pagination should work."""
        for i in range(5):
            create_site(db, SiteCreate(name=f"Site {i}"))

        items, total = list_sites(db, skip=0, limit=2)
        assert total == 5
        assert len(items) == 2

    def test_list_sites_empty(self, db):
        """Empty DB should return empty list."""
        items, total = list_sites(db)
        assert total == 0
        assert len(items) == 0


# ── Update site tests ─────────────────────────────────────────────────


class TestUpdateSite:
    """Tests for update_site function."""

    def test_update_site(self, db):
        """Should update specified fields."""
        site = create_site(db, SiteCreate(name="Old Name"))
        updated = update_site(db, site.id, SiteUpdate(name="New Name"))
        assert updated is not None
        assert updated.name == "New Name"

    def test_update_site_status(self, db):
        """Should update status."""
        site = create_site(db, SiteCreate(name="Test"))
        updated = update_site(db, site.id, SiteUpdate(status="inactive"))
        assert updated is not None
        assert updated.status == "inactive"

    def test_update_site_not_found(self, db):
        """Non-existent id should return None."""
        updated = update_site(db, "nonexistent", SiteUpdate(name="X"))
        assert updated is None

    def test_update_site_partial(self, db):
        """Updating some fields should not affect others."""
        site = create_site(
            db,
            SiteCreate(name="Test", region="华东", contact="test@example.com"),
        )
        updated = update_site(db, site.id, SiteUpdate(name="Updated"))
        assert updated is not None
        assert updated.name == "Updated"
        assert updated.region == "华东"  # Unchanged
        assert updated.contact == "test@example.com"  # Unchanged


# ── Reset token tests ─────────────────────────────────────────────────


class TestResetToken:
    """Tests for reset_token function."""

    def test_reset_token(self, db):
        """Should generate new token."""
        site = create_site(db, SiteCreate(name="Test"))
        old_token = site.site_token

        new_token = reset_token(db, site.id)
        assert new_token is not None
        assert new_token != old_token
        assert len(new_token) == 32

        # Verify DB updated
        db.refresh(site)
        assert site.site_token == new_token

    def test_reset_token_not_found(self, db):
        """Non-existent id should return None."""
        result = reset_token(db, "nonexistent")
        assert result is None


# ── Sync status tests ─────────────────────────────────────────────────


class TestGetSyncStatus:
    """Tests for get_sync_status function."""

    def test_get_sync_status_new_site(self, db):
        """New site with no imports should have 0 values."""
        site = create_site(db, SiteCreate(name="New Site"))
        status = get_sync_status(db, site.id)

        assert status is not None
        assert status.data_delay_minutes is None
        assert status.active_alerts_count == 0
        assert status.success_rate_7d == 0.0
        assert status.last_bundle_seq == 0

    def test_get_sync_status_not_found(self, db):
        """Non-existent site should return None."""
        status = get_sync_status(db, "nonexistent")
        assert status is None


# ── Deactivate site tests ─────────────────────────────────────────────


class TestDeactivateSite:
    """Tests for site deactivation."""

    def test_deactivate_site(self, db):
        """Should set status to inactive."""
        site = create_site(db, SiteCreate(name="Test"))
        updated = update_site(db, site.id, SiteUpdate(status="inactive"))
        assert updated is not None
        assert updated.status == "inactive"

        # Verify via get
        found = get_site(db, site.id)
        assert found is not None
        assert found.status == "inactive"
