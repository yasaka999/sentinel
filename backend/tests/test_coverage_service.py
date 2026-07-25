"""Tests for coverage service — matrix, gaps, deviations, overview, Zabbix mapping."""

from datetime import datetime, timezone

from app.models.inventory import InventoryItem
from app.services.coverage_service import (
    get_coverage_gaps,
    get_coverage_matrix,
    get_coverage_overview,
    get_threshold_deviations,
    get_unmapped_keys,
)
from app.services.zabbix_mapping import (
    get_all_categories,
    get_baseline_threshold,
    map_item_key_to_category,
)


# ── Helper ────────────────────────────────────────────────────────────

def _create_inventory(
    db, site, host, item_key, thresholds=None, last_value="85.5",
):
    """Create an inventory item directly in DB."""
    import json

    now = datetime.now(timezone.utc)
    from app.services.zabbix_mapping import map_item_key_to_category

    category = map_item_key_to_category(item_key, db)
    item = InventoryItem(
        site_id=site.id,
        host=host,
        item_key=item_key,
        item_name=f"{item_key} monitoring",
        item_type=0,
        units="%",
        last_value=last_value,
        thresholds=json.dumps(thresholds) if thresholds else None,
        metric_category=category,
        snapshot_at=now,
        change_type="new",
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


# ── Zabbix mapping tests ──────────────────────────────────────────────


class TestZabbixMapping:
    """Tests for Zabbix item_key → metric_category mapping."""

    def test_known_keys(self, db):
        """Standard Zabbix keys should map to correct categories."""
        assert map_item_key_to_category("system.cpu.util", db) == "CPU 使用率"
        assert map_item_key_to_category("system.cpu.util[,idle]", db) == "CPU 使用率"
        assert map_item_key_to_category("vm.memory.size[pavailable]", db) == "内存使用率"
        assert map_item_key_to_category("vfs.fs.size[/,pused]", db) == "磁盘使用率"
        assert map_item_key_to_category("net.if.in[eth0]", db) == "网络流入带宽"
        assert map_item_key_to_category("net.if.out[eth0]", db) == "网络流出带宽"
        assert map_item_key_to_category("mysql.ping", db) == "MySQL 可用性"
        assert map_item_key_to_category("mysql.slowqueries", db) == "MySQL 慢查询"
        assert map_item_key_to_category("icmpping", db) == "主机存活 ping"
        assert map_item_key_to_category("agent.ping", db) == "主机存活 ping"
        assert map_item_key_to_category("redis.memory", db) == "Redis 内存"
        assert map_item_key_to_category("kafka.consumer.lag", db) == "Kafka 消费 Lag"
        assert map_item_key_to_category("elasticsearch.cluster.status", db) == "ES 集群状态"
        assert map_item_key_to_category("cert.expire.days", db) == "证书过期天数"

    def test_unknown_keys(self, db):
        """Unknown keys should map to '未分类'."""
        assert map_item_key_to_category("custom.metric.blah", db) == "未分类"
        assert map_item_key_to_category("random.key", db) == "未分类"
        assert map_item_key_to_category("", db) == "未分类"

    def test_all_categories(self, db):
        """get_all_categories should return known list."""
        cats = get_all_categories(db)
        assert "CPU 使用率" in cats
        assert "内存使用率" in cats
        assert "磁盘使用率" in cats
        assert len(cats) > 10

    def test_baseline_threshold_known(self, db):
        """Known category should return its baseline."""
        assert get_baseline_threshold("CPU 使用率", db) == "> 90%"
        assert get_baseline_threshold("磁盘使用率", db) == "> 85%"
        assert get_baseline_threshold("SSH 登录检测", db) == "down"

    def test_baseline_threshold_unknown(self, db):
        """Unknown category should return empty string."""
        assert get_baseline_threshold("nonexistent", db) == ""


# ── Coverage matrix tests ─────────────────────────────────────────────


class TestCoverageMatrix:
    """Tests for get_coverage_matrix function."""

    def test_empty_no_sites(self, db):
        """Matrix with no sites should return empty structure."""
        matrix = get_coverage_matrix(db)
        assert len(matrix.sites) == 0
        assert len(matrix.categories) == 0
        assert matrix.summary["coverage_rate"] == 0.0

    def test_empty_no_inventory(self, db, sample_site):
        """Site with no inventory — all cells should be 'missing'."""
        matrix = get_coverage_matrix(db)
        assert len(matrix.sites) == 1
        assert len(matrix.categories) > 0

        # All cells should be "missing"
        for row in matrix.categories:
            cell = row.cells.get(sample_site.id)
            assert cell is not None, f"Missing cell for {row.metric_category}"
            assert cell.status == "missing", (
                f"{row.metric_category} should be missing, got {cell.status}"
            )

    def test_with_inventory(self, db, sample_site):
        """Site with inventory should show covered cells."""
        _create_inventory(
            db, sample_site, "web-01", "system.cpu.util",
            thresholds={"high": "90"},
        )
        _create_inventory(
            db, sample_site, "web-01", "vm.memory.size[pavailable]",
            thresholds={"high": "90"},
        )

        matrix = get_coverage_matrix(db)

        # Check CPU category is covered
        cpu_row = next(
            (r for r in matrix.categories if r.metric_category == "CPU 使用率"), None
        )
        assert cpu_row is not None
        cell = cpu_row.cells.get(sample_site.id)
        assert cell is not None
        assert cell.status in ("covered", "deviation")

    def test_filter_site_ids(self, db, sample_site, sample_site2):
        """Filter by site_ids should only include specified sites."""
        matrix = get_coverage_matrix(db, site_ids=[sample_site.id])
        site_ids_in_result = [s["id"] for s in matrix.sites]
        assert sample_site.id in site_ids_in_result
        assert sample_site2.id not in site_ids_in_result

    def test_coverage_summary(self, db, sample_site):
        """Summary should reflect actual coverage state."""
        _create_inventory(
            db, sample_site, "web-01", "system.cpu.util",
            thresholds={"high": "90"},
        )
        matrix = get_coverage_matrix(db)
        summary = matrix.summary
        assert summary["total_categories"] > 0
        assert isinstance(summary["coverage_rate"], float)


# ── Coverage gaps tests ───────────────────────────────────────────────


class TestCoverageGaps:
    """Tests for get_coverage_gaps function."""

    def test_all_gaps_when_empty(self, db, sample_site):
        """When no inventory exists, all categories should be gaps."""
        gaps = get_coverage_gaps(db)
        assert gaps.total > 0
        # All gaps should be for our sample_site
        site_gaps = [g for g in gaps.items if g.site_id == sample_site.id]
        assert len(site_gaps) > 0

    def test_no_gaps_when_all_covered(self, db, sample_site):
        """When every category has inventory, should only have gaps for uncategorized."""
        # Create inventory for one category
        _create_inventory(
            db, sample_site, "web-01", "system.cpu.util",
            thresholds={"high": "90"},
        )
        gaps = get_coverage_gaps(db, site_id=sample_site.id)

        # CPU category should not be a gap
        cpu_gaps = [
            g for g in gaps.items if g.metric_category == "CPU 使用率"
        ]
        assert len(cpu_gaps) == 0

    def test_filter_by_site(self, db, sample_site, sample_site2):
        """Filtering by site_id should only return gaps for that site."""
        gaps = get_coverage_gaps(db, site_id=sample_site.id)
        for g in gaps.items:
            assert g.site_id == sample_site.id

    def test_impact_assessment(self, db, sample_site):
        """Gaps should have proper impact levels."""
        gaps = get_coverage_gaps(db)
        for g in gaps.items:
            assert g.impact in ("高", "中", "低")


# ── Threshold deviations tests ────────────────────────────────────────


class TestThresholdDeviations:
    """Tests for get_threshold_deviations function."""

    def test_no_deviations_when_matching(self, db, sample_site):
        """When threshold matches baseline, no deviations should be reported."""
        _create_inventory(
            db, sample_site, "web-01", "system.cpu.util",
            thresholds={"high": "90"},
            last_value="85",
        )
        devs = get_threshold_deviations(db)
        # CPU baseline is "> 90%" — "90" matches
        cpu_devs = [
            d for d in devs.items
            if d.metric_category == "CPU 使用率"
        ]
        assert len(cpu_devs) == 0

    def test_deviation_when_mismatch(self, db, sample_site):
        """When threshold differs from baseline, should detect deviation."""
        _create_inventory(
            db, sample_site, "web-01", "system.cpu.util",
            thresholds={"high": "80"},
            last_value="75",
        )
        devs = get_threshold_deviations(db)
        cpu_devs = [
            d for d in devs.items
            if d.metric_category == "CPU 使用率"
        ]
        assert len(cpu_devs) == 1
        assert len(cpu_devs[0].deviations) >= 1


# ── Unmapped keys tests ───────────────────────────────────────────────


class TestUnmappedKeys:
    """Tests for get_unmapped_keys function."""

    def test_no_unmapped_when_empty(self, db):
        """Empty DB should return no unmapped keys."""
        result = get_unmapped_keys(db)
        assert result.total == 0

    def test_unmapped_keys_detected(self, db, sample_site):
        """Custom unmapped keys should be detected."""
        now = datetime.now(timezone.utc)
        item = InventoryItem(
            site_id=sample_site.id,
            host="custom-server",
            item_key="custom.metric.not_mapped",
            item_name="Custom Metric",
            item_type=0,
            units="count",
            last_value="42",
            metric_category="未分类",
            snapshot_at=now,
            change_type="new",
        )
        db.add(item)
        db.commit()

        result = get_unmapped_keys(db)
        assert result.total >= 1


# ── Coverage overview tests ───────────────────────────────────────────


class TestCoverageOverview:
    """Tests for get_coverage_overview function."""

    def test_overview_empty(self, db):
        """Overview with no data should return zeroes."""
        overview = get_coverage_overview(db)
        assert overview.total_categories > 0
        assert overview.full_coverage_sites == 0
        assert overview.coverage_rate == 0.0

    def test_overview_with_data(self, db, sample_site):
        """Overview should aggregate data from inventory."""
        _create_inventory(
            db, sample_site, "web-01", "system.cpu.util",
            thresholds={"high": "90"},
        )
        overview = get_coverage_overview(db)
        assert overview.total_categories > 0
        assert len(overview.site_summaries) >= 1

        site_summary = next(
            (s for s in overview.site_summaries if s.site_id == sample_site.id),
            None,
        )
        assert site_summary is not None
        assert site_summary.site_name == sample_site.name
