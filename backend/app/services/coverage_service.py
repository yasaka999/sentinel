"""Coverage inventory service — matrix, gaps, deviations, overview."""

import json
import math
import re

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.inventory import InventoryItem
from app.models.metric_group import MetricGroup
from app.models.site import Site
from app.schemas.coverage import (
    CellDetailResponse,
    CellHostDetail,
    ComplianceItem,
    ComplianceResponse,
    CoverageGap,
    CoverageGapListResponse,
    CoverageMatrixResponse,
    CoverageOverview,
    GroupedCoverageMatrixResponse,
    GroupedCoverageOverviewResponse,
    GroupedMatrixGroup,
    GroupSummary,
    MatrixCell,
    MatrixSite,
    SiteCompliance,
    SiteCoverageSummary,
    ThresholdDeviation,
    ThresholdDeviationEntry,
    ThresholdDeviationListResponse,
    UnmappedKey,
    UnmappedKeyListResponse,
)
from app.schemas.inventory import InventoryItemResponse, InventoryListResponse
from app.services.zabbix_mapping import (
    get_all_categories,
    get_baseline_threshold,
    get_unmapped_keys as _get_unmapped_keys_raw,
    map_item_key_to_category,
)

# ── Impact mapping ─────────────────────────────────────────────────────

_IMPACT_HIGH: set[str] = {
    "MySQL 可用性", "主机存活 ping", "内存使用率", "证书过期天数", "SSH 登录检测"
}
_IMPACT_MEDIUM: set[str] = {
    "MySQL 慢查询", "Swap 使用率", "网络流入带宽", "网络流出带宽",
    "磁盘 IO", "磁盘使用率", "NTP 时钟偏移",
}


def _assess_impact(category: str) -> str:
    """Map a metric_category to its impact level."""
    if category in _IMPACT_HIGH:
        return "高"
    if category in _IMPACT_MEDIUM:
        return "中"
    return "低"


# ── Threshold helpers ──────────────────────────────────────────────────


def _extract_numeric(s: str) -> float | None:
    """Extract a float from a string like '90%', '8000', '2s'."""
    m = re.search(r"[\d.]+", s)
    return float(m.group()) if m else None


def _parse_actual_threshold(thresholds_json: str | None) -> str | None:
    """Parse JSON thresholds, preferring 'high' > 'warning' > first value."""
    if not thresholds_json:
        return None
    try:
        data = json.loads(thresholds_json)
        if isinstance(data, dict):
            for key in ("high", "warning"):
                if key in data:
                    return str(data[key])
            if data:
                return str(next(iter(data.values())))
    except (json.JSONDecodeError, StopIteration):
        pass
    return None


def _check_deviation(
    thresholds_json: str | None, baseline: str
) -> tuple[str, str | None, bool]:
    """Compare actual threshold against baseline.

    Returns (status, actual_value, has_deviation).
    status is 'covered' or 'deviation'.
    """
    actual = _parse_actual_threshold(thresholds_json)
    if actual is None:
        return ("deviation", None, True)

    baseline = baseline.strip()
    baseline_num: float | None = None
    if baseline and baseline[0] in (">", "<"):
        baseline_num = _extract_numeric(baseline[1:])

    if baseline_num is None:
        # Non-numeric baseline: string equality
        eq = actual.strip().lower() == baseline.strip().lower()
        return ("covered" if eq else "deviation", actual, not eq)

    actual_num = _extract_numeric(actual)
    if actual_num is None:
        return ("deviation", actual, True)

    return (
        ("covered", actual, False)
        if actual_num == baseline_num
        else ("deviation", actual, True)
    )


def _get_deviation_direction(thresholds_json: str | None, baseline: str) -> str:
    """Determine deviation direction: '高' if actual > baseline, '低' if <."""
    actual = _parse_actual_threshold(thresholds_json)
    if actual is None:
        return "低"

    baseline_num: float | None = None
    if baseline and baseline[0] in (">", "<"):
        baseline_num = _extract_numeric(baseline[1:])
    if baseline_num is None:
        return "低"

    actual_num = _extract_numeric(actual)
    if actual_num is None:
        return "低"

    return "高" if actual_num > baseline_num else "低"


# ── Matrix ─────────────────────────────────────────────────────────────


def get_coverage_matrix(
    db: Session, site_ids: list[str] | None = None, grouped: bool = False
) -> CoverageMatrixResponse | GroupedCoverageMatrixResponse:
    """Build the full coverage matrix (categories × sites).

    Returns a 2D matrix where matrix[cat_idx][site_idx] → MatrixCell,
    matching the frontend contract.

    When grouped=True, also returns group-level aggregation and
    category_group_map via GroupedCoverageMatrixResponse.
    """
    categories = get_all_categories(db)

    # Active sites
    site_query = db.query(Site).filter(Site.status == "active")
    if site_ids:
        site_query = site_query.filter(Site.id.in_(site_ids))
    sites: list[Site] = site_query.order_by(Site.name).all()

    if not sites:
        if grouped:
            return GroupedCoverageMatrixResponse(
                sites=[],
                groups=[],
                categories=[],
                matrix=[],
                baseline_thresholds=[],
                category_group_map={},
                total=0,
            )
        return CoverageMatrixResponse(
            sites=[],
            categories=[],
            matrix=[],
            baseline_thresholds=[],
            total=0,
        )

    site_id_list = [s.id for s in sites]

    # Fetch all relevant inventory items in one query
    items = (
        db.query(InventoryItem)
        .filter(
            InventoryItem.site_id.in_(site_id_list),
            InventoryItem.metric_category.in_(categories),
            InventoryItem.change_type != "removed",
        )
        .all()
    )

    # Count total hosts per site (all categories, not just matched ones)
    site_total_hosts: dict[str, int] = {}
    host_count_rows = (
        db.query(
            InventoryItem.site_id,
            func.count(func.distinct(InventoryItem.host)),
        )
        .filter(
            InventoryItem.site_id.in_(site_id_list),
            InventoryItem.change_type != "removed",
        )
        .group_by(InventoryItem.site_id)
        .all()
    )
    for site_id, count in host_count_rows:
        site_total_hosts[site_id] = count

    # Count covered hosts per (site, category) and collect threshold
    cat_host_counts: dict[tuple[str, str], int] = {}
    cat_host_rows = (
        db.query(
            InventoryItem.site_id,
            InventoryItem.metric_category,
            func.count(func.distinct(InventoryItem.host)),
        )
        .filter(
            InventoryItem.site_id.in_(site_id_list),
            InventoryItem.metric_category.in_(categories),
            InventoryItem.change_type != "removed",
        )
        .group_by(InventoryItem.site_id, InventoryItem.metric_category)
        .all()
    )
    for site_id, cat, count in cat_host_rows:
        cat_host_counts[(site_id, cat)] = count

    # Build lookup: (site_id, category) → best threshold JSON
    lookup: dict[tuple[str, str], str | None] = {}
    for item in items:
        key = (item.site_id, item.metric_category)
        if key not in lookup or lookup[key] is None:
            lookup[key] = item.thresholds

    # matrix[cat_idx][site_idx] → MatrixCell, parallel to categories[] and sites[]
    matrix: list[list[MatrixCell]] = []
    baseline_thresholds: list[str] = []

    for cat in categories:
        baseline = get_baseline_threshold(cat, db)
        baseline_thresholds.append(baseline)
        row: list[MatrixCell] = []
        for site in sites:
            key = (site.id, cat)
            total = site_total_hosts.get(site.id, 0)
            covered = cat_host_counts.get(key, 0)
            if key not in lookup or total == 0:
                row.append(
                    MatrixCell(
                        status="missing",
                        value=None,
                        has_deviation=False,
                        covered_hosts=0,
                        total_hosts=total,
                    )
                )
            else:
                status, val, has_dev = _check_deviation(lookup[key], baseline)
                if 0 < covered < total:
                    status = "partial"
                row.append(
                    MatrixCell(
                        status=status,
                        value=val,
                        has_deviation=has_dev,
                        covered_hosts=covered,
                        total_hosts=total,
                    )
                )
        matrix.append(row)

    site_models = sites
    site_list = [MatrixSite(site_id=s.id, site_name=s.name) for s in site_models]

    if not grouped:
        return CoverageMatrixResponse(
            sites=site_list,
            categories=list(categories),
            matrix=matrix,
            baseline_thresholds=baseline_thresholds,
            total=len(categories),
        )

    # --- Grouped mode: build category→group mapping and group-level cells ---

    from app.models.baseline_config import BaselineConfig

    active_configs = (
        db.query(BaselineConfig)
        .filter(
            BaselineConfig.is_enabled == True,
            BaselineConfig.metric_category.in_(categories),
        )
        .all()
    )

    category_group_map: dict[str, int] = {}
    group_categories: dict[int, list[str]] = {}
    for cfg in active_configs:
        if cfg.group_id is not None:
            category_group_map[cfg.metric_category] = cfg.group_id
            group_categories.setdefault(cfg.group_id, []).append(cfg.metric_category)

    # Fetch all (site_id, host, metric_category) tuples for group categories
    # so we can compute strict-mode per-host intersections
    group_cat_set: set[str] = set()
    for cats in group_categories.values():
        group_cat_set.update(cats)

    host_cat_rows = (
        db.query(
            InventoryItem.site_id,
            InventoryItem.host,
            InventoryItem.metric_category,
        )
        .filter(
            InventoryItem.site_id.in_(site_id_list),
            InventoryItem.metric_category.in_(group_cat_set),
            InventoryItem.change_type != "removed",
        )
        .distinct()
        .all()
    )

    # host_cats: (site_id, host) → set of categories that host has
    host_cats: dict[tuple[str, str], set[str]] = {}
    for sid, host, mcat in host_cat_rows:
        host_cats.setdefault((sid, host), set()).add(mcat)

    # Fetch all enabled metric groups
    metric_groups = (
        db.query(MetricGroup)
        .filter(MetricGroup.is_enabled == True)
        .order_by(MetricGroup.sort_order)
        .all()
    )

    # Build group-level cells (parallel to sites, strict mode)
    groups_payload: list[GroupedMatrixGroup] = []
    for mg in metric_groups:
        g_cats = group_categories.get(mg.id, [])
        g_cells: list[MatrixCell] = []

        for site in site_models:
            total = site_total_hosts.get(site.id, 0)
            if total == 0 or not g_cats:
                g_cells.append(
                    MatrixCell(
                        status="missing",
                        value=None,
                        has_deviation=False,
                        covered_hosts=0,
                        total_hosts=total,
                    )
                )
                continue

            # Strict mode: count hosts that have ALL g_cats
            needed = set(g_cats)
            covered = 0
            for host in sorted(
                {h for (sid, h) in host_cats if sid == site.id}
            ):
                host_cat_set = host_cats.get((site.id, host), set())
                if needed.issubset(host_cat_set):
                    covered += 1

            if covered == 0:
                status = "missing"
            elif covered == total:
                status = "covered"
            else:
                status = "partial"

            g_cells.append(
                MatrixCell(
                    status=status,
                    value=None,
                    has_deviation=False,
                    covered_hosts=covered,
                    total_hosts=total,
                )
            )

        groups_payload.append(
            GroupedMatrixGroup(
                group_id=mg.id,
                group_name=mg.name,
                group_display_name=mg.display_name,
                color=mg.color,
                sort_order=mg.sort_order,
                categories=g_cats,
                group_cells=g_cells,
            )
        )

    return GroupedCoverageMatrixResponse(
        sites=site_list,
        groups=groups_payload,
        categories=list(categories),
        matrix=matrix,
        baseline_thresholds=baseline_thresholds,
        category_group_map=category_group_map,
        total=len(categories),
    )


def get_cell_detail(
    db: Session, site_id: str, metric_category: str
) -> CellDetailResponse:
    """Get host-level detail for a matrix cell (site × category)."""
    site = db.query(Site).filter(Site.id == site_id).first()
    if not site:
        raise ValueError(f"Site {site_id} not found")

    baseline = get_baseline_threshold(metric_category, db)

    # All distinct hosts in this site (active items only)
    all_hosts_rows = (
        db.query(InventoryItem.host)
        .filter(
            InventoryItem.site_id == site_id,
            InventoryItem.change_type != "removed",
        )
        .distinct()
        .all()
    )
    all_hosts = sorted({row[0] for row in all_hosts_rows})

    # Items for this category in this site
    cat_items = (
        db.query(InventoryItem)
        .filter(
            InventoryItem.site_id == site_id,
            InventoryItem.metric_category == metric_category,
            InventoryItem.change_type != "removed",
        )
        .all()
    )

    # Group by host: count items, get last_value and threshold
    host_data: dict[str, dict] = {}
    for item in cat_items:
        if item.host not in host_data:
            host_data[item.host] = {
                "item_count": 0,
                "last_value": None,
                "threshold": None,
            }
        host_data[item.host]["item_count"] += 1
        if host_data[item.host]["last_value"] is None and item.last_value:
            host_data[item.host]["last_value"] = item.last_value
        if host_data[item.host]["threshold"] is None and item.thresholds:
            host_data[item.host]["threshold"] = _parse_actual_threshold(
                item.thresholds
            )

    hosts: list[CellHostDetail] = []
    covered_count = 0
    for host in all_hosts:
        if host in host_data:
            covered_count += 1
            data = host_data[host]
            hosts.append(
                CellHostDetail(
                    host=host,
                    has_monitoring=True,
                    item_count=data["item_count"],
                    last_value=data["last_value"],
                    threshold=data["threshold"],
                )
            )
        else:
            hosts.append(
                CellHostDetail(
                    host=host,
                    has_monitoring=False,
                    item_count=0,
                    last_value=None,
                    threshold=None,
                )
            )

    return CellDetailResponse(
        site_id=site_id,
        site_name=site.name,
        metric_category=metric_category,
        baseline_threshold=baseline,
        total_hosts=len(all_hosts),
        covered_hosts=covered_count,
        hosts=hosts,
    )


# ── Gaps ───────────────────────────────────────────────────────────────


def get_coverage_gaps(
    db: Session, site_id: str | None = None
) -> CoverageGapListResponse:
    """Find all (metric_category, site) combinations with no monitoring data."""
    categories = get_all_categories(db)

    site_query = db.query(Site).filter(Site.status == "active")
    if site_id:
        site_query = site_query.filter(Site.id == site_id)
    sites: list[Site] = site_query.all()

    if not sites:
        return CoverageGapListResponse(items=[], total=0)

    site_id_list = [s.id for s in sites]
    site_map = {s.id: s.name for s in sites}

    # All existing (site, category) pairs
    existing = set(
        (row.site_id, row.metric_category)
        for row in db.query(InventoryItem.site_id, InventoryItem.metric_category)
        .filter(
            InventoryItem.site_id.in_(site_id_list),
            InventoryItem.metric_category.in_(categories),
            InventoryItem.change_type != "removed",
        )
        .distinct()
        .all()
    )

    # Host counts per site
    host_counts: dict[str, int] = {}
    host_rows = (
        db.query(
            InventoryItem.site_id,
            func.count(func.distinct(InventoryItem.host)),
        )
        .filter(
            InventoryItem.site_id.in_(site_id_list),
            InventoryItem.change_type != "removed",
        )
        .group_by(InventoryItem.site_id)
        .all()
    )
    for row in host_rows:
        host_counts[row[0]] = row[1]

    gaps: list[CoverageGap] = []
    for site in sites:
        for cat in categories:
            if (site.id, cat) not in existing:
                affected = host_counts.get(site.id, 0)
                gaps.append(
                    CoverageGap(
                        metric_category=cat,
                        site_id=site.id,
                        site_name=site_map[site.id],
                        impact=_assess_impact(cat),
                        reason=f"{cat}监控缺失，{affected}台主机无该项监控",
                        affected_hosts=affected,
                    )
                )

    return CoverageGapListResponse(items=gaps, total=len(gaps))


# ── Threshold deviations ───────────────────────────────────────────────


def get_threshold_deviations(
    db: Session, site_id: str | None = None
) -> ThresholdDeviationListResponse:
    """Find all metric_categories with threshold deviations across sites."""
    categories = get_all_categories(db)

    site_query = db.query(Site).filter(Site.status == "active")
    if site_id:
        site_query = site_query.filter(Site.id == site_id)
    sites: list[Site] = site_query.all()

    if not sites:
        return ThresholdDeviationListResponse(items=[], total=0)

    site_map = {s.id: s.name for s in sites}
    site_id_list = [s.id for s in sites]

    items = (
        db.query(InventoryItem)
        .filter(
            InventoryItem.site_id.in_(site_id_list),
            InventoryItem.metric_category.in_(categories),
            InventoryItem.change_type != "removed",
        )
        .all()
    )

    # (site_id, category) → thresholds_json
    lookup: dict[tuple[str, str], str | None] = {}
    for item in items:
        key = (item.site_id, item.metric_category)
        if key not in lookup or lookup[key] is None:
            lookup[key] = item.thresholds

    # Group deviations by category
    dev_map: dict[str, list[ThresholdDeviationEntry]] = {}

    for cat in categories:
        baseline = get_baseline_threshold(cat, db)
        for site in sites:
            key = (site.id, cat)
            if key not in lookup:
                continue
            status, actual_val, has_dev = _check_deviation(lookup[key], baseline)
            if has_dev and actual_val is not None:
                direction = _get_deviation_direction(lookup[key], baseline)
                entry = ThresholdDeviationEntry(
                    site_id=site.id,
                    site_name=site_map[site.id],
                    actual_threshold=actual_val,
                    direction=direction,
                )
                dev_map.setdefault(cat, []).append(entry)

    result: list[ThresholdDeviation] = []
    total = 0
    for cat, entries in dev_map.items():
        baseline = get_baseline_threshold(cat, db)
        result.append(
            ThresholdDeviation(
                metric_category=cat,
                baseline_threshold=baseline,
                deviations=entries,
            )
        )
        total += len(entries)

    return ThresholdDeviationListResponse(items=result, total=total)


# ── Unmapped keys ──────────────────────────────────────────────────────


def get_unmapped_keys(
    db: Session, site_id: str | None = None
) -> UnmappedKeyListResponse:
    """List item_keys that could not be mapped to a known category."""
    raw = _get_unmapped_keys_raw(db, site_id)
    items = [
        UnmappedKey(
            item_key=r["item_key"],  # type: ignore[arg-type]
            count=r["count"],  # type: ignore[arg-type]
            sample_host=r["sample_host"],  # type: ignore[arg-type]
            site_name=r["site_name"],  # type: ignore[arg-type]
        )
        for r in raw
    ]
    return UnmappedKeyListResponse(items=items, total=len(items))


# ── Overview ───────────────────────────────────────────────────────────


def get_grouped_overview(db: Session, category_group_map: dict[str, int]) -> list[GroupSummary]:
    """Compute per-group summary: category_count and avg_coverage_rate."""
    metric_groups = (
        db.query(MetricGroup)
        .filter(MetricGroup.is_enabled == True)
        .order_by(MetricGroup.sort_order)
        .all()
    )

    # Build group→categories reverse map
    group_cat_map: dict[int, list[str]] = {}
    for cat, gid in category_group_map.items():
        group_cat_map.setdefault(gid, []).append(cat)

    # For rate computation, fetch covered/total host counts per (site, category)
    sites = db.query(Site).filter(Site.status == "active").all()
    site_id_list = [s.id for s in sites]

    cat_host_totals: dict[tuple[str, str], tuple[int, int]] = {}
    if site_id_list and group_cat_map:
        all_group_cats = list({c for cats in group_cat_map.values() for c in cats})

        total_rows = (
            db.query(
                InventoryItem.site_id,
                InventoryItem.metric_category,
                func.count(func.distinct(InventoryItem.host)),
            )
            .filter(
                InventoryItem.site_id.in_(site_id_list),
                InventoryItem.metric_category.in_(all_group_cats),
                InventoryItem.change_type != "removed",
            )
            .group_by(InventoryItem.site_id, InventoryItem.metric_category)
            .all()
        )
        covered_totals: dict[tuple[str, str], int] = {}
        for sid, cat, cnt in total_rows:
            covered_totals[(sid, cat)] = cnt

        site_total_hosts: dict[str, int] = {}
        host_rows = (
            db.query(
                InventoryItem.site_id,
                func.count(func.distinct(InventoryItem.host)),
            )
            .filter(
                InventoryItem.site_id.in_(site_id_list),
                InventoryItem.change_type != "removed",
            )
            .group_by(InventoryItem.site_id)
            .all()
        )
        for sid, cnt in host_rows:
            site_total_hosts[sid] = cnt

        for sid in site_id_list:
            for cat in all_group_cats:
                covered = covered_totals.get((sid, cat), 0)
                total = site_total_hosts.get(sid, 0)
                cat_host_totals[(sid, cat)] = (covered, total)

    summaries: list[GroupSummary] = []
    for mg in metric_groups:
        g_cats = group_cat_map.get(mg.id, [])
        category_count = len(g_cats)

        if not g_cats or not site_id_list:
            summaries.append(
                GroupSummary(
                    group_id=mg.id,
                    group_name=mg.name,
                    group_display_name=mg.display_name,
                    color=mg.color,
                    category_count=category_count,
                    avg_coverage_rate=0.0,
                )
            )
            continue

        rates: list[float] = []
        for cat in g_cats:
            total_covered = 0
            total_hosts = 0
            for sid in site_id_list:
                c, t = cat_host_totals.get((sid, cat), (0, 0))
                total_covered += c
                total_hosts += t
            rate = round(total_covered / total_hosts, 4) if total_hosts > 0 else 0.0
            rates.append(rate)

        avg = round(sum(rates) / len(rates), 4) if rates else 0.0
        summaries.append(
            GroupSummary(
                group_id=mg.id,
                group_name=mg.name,
                group_display_name=mg.display_name,
                color=mg.color,
                category_count=category_count,
                avg_coverage_rate=avg,
            )
        )

    return summaries


def get_coverage_overview(db: Session) -> GroupedCoverageOverviewResponse:
    """Aggregate coverage statistics across all sites, with group_summary."""
    matrix = get_coverage_matrix(db)
    categories = get_all_categories(db)

    site_stats: dict[str, dict[str, object]] = {}
    for site in matrix.sites:
        site_stats[site.site_id] = {
            "site_id": site.site_id,
            "site_name": site.site_name,
            "covered_count": 0,
            "deviation_count": 0,
            "missing_count": 0,
        }

    covered = deviation = missing = 0
    for cat_idx, row in enumerate(matrix.matrix):
        for site_idx, cell in enumerate(row):
            site = matrix.sites[site_idx]
            if cell.status == "covered":
                site_stats[site.site_id]["covered_count"] = site_stats[site.site_id]["covered_count"] + 1  # type: ignore[operator]
                covered += 1
            elif cell.status == "deviation":
                site_stats[site.site_id]["deviation_count"] = site_stats[site.site_id]["deviation_count"] + 1  # type: ignore[operator]
                deviation += 1
            elif cell.status == "partial":
                site_stats[site.site_id]["covered_count"] = site_stats[site.site_id]["covered_count"] + 1  # type: ignore[operator]
                covered += 1
            else:
                site_stats[site.site_id]["missing_count"] = site_stats[site.site_id]["missing_count"] + 1  # type: ignore[operator]
                missing += 1

    total_cells = len(categories) * len(matrix.sites)
    coverage_rate = round(covered / total_cells, 4) if total_cells else 0.0

    total_per_site = len(categories)
    for st in site_stats.values():
        covered_c = int(st["covered_count"])  # type: ignore[arg-type]
        st["coverage_rate"] = (
            round(covered_c / total_per_site, 4) if total_per_site else 0.0
        )

    full_coverage = sum(
        1
        for s in site_stats.values()
        if int(s["deviation_count"]) == 0 and int(s["missing_count"]) == 0  # type: ignore[arg-type]
    )

    # Build category_group_map for group_summary
    from app.models.baseline_config import BaselineConfig

    active_configs = (
        db.query(BaselineConfig)
        .filter(BaselineConfig.is_enabled == True)
        .all()
    )
    category_group_map: dict[str, int] = {}
    for cfg in active_configs:
        if cfg.group_id is not None:
            category_group_map[cfg.metric_category] = cfg.group_id

    group_summary = get_grouped_overview(db, category_group_map)

    return GroupedCoverageOverviewResponse(
        total_categories=len(categories),
        full_coverage_sites=full_coverage,
        gap_count=missing,
        deviation_count=deviation,
        coverage_rate=coverage_rate,
        site_summaries=[
            SiteCoverageSummary(
                site_id=str(s["site_id"]),
                site_name=str(s["site_name"]),
                covered_count=int(s["covered_count"]),  # type: ignore[arg-type]
                deviation_count=int(s["deviation_count"]),  # type: ignore[arg-type]
                missing_count=int(s["missing_count"]),  # type: ignore[arg-type]
                coverage_rate=float(s["coverage_rate"]),  # type: ignore[arg-type]
            )
            for s in site_stats.values()
        ],
        group_summary=group_summary,
    )


# ── Compliance (per-site baseline deployment) ───────────────────────────


def get_site_compliance(db: Session, site_id: str | None = None) -> ComplianceResponse:
    """Per-site baseline deployment compliance.

    Reuses the coverage matrix to produce, for each site:
      - compliance_rate (compliant_items / total_baseline_items)
      - non_compliant_items: list of missing / partial / deviation items
        with baseline threshold and host coverage ratio
    """
    from app.models.baseline_config import BaselineConfig

    matrix = get_coverage_matrix(db, site_ids=[site_id] if site_id else None)
    categories = get_all_categories(db)

    category_group_map: dict[str, int] = {}
    group_name_map: dict[str, str] = {}
    active_configs = (
        db.query(BaselineConfig, MetricGroup)
        .outerjoin(MetricGroup, BaselineConfig.group_id == MetricGroup.id)
        .filter(BaselineConfig.is_enabled == True)
        .all()
    )
    for cfg, grp in active_configs:
        if cfg.group_id is not None:
            category_group_map[cfg.metric_category] = cfg.group_id
            group_name_map[cfg.metric_category] = grp.display_name if grp else None

    sites_compliance: list[SiteCompliance] = []
    total_compliant_cells = 0
    total_cells = 0
    fully_compliant = 0

    for site in matrix.sites:
        site_idx = matrix.sites.index(site)
        compliant = missing = partial = deviation = 0
        non_compliant: list[ComplianceItem] = []

        for cat_idx, cat_name in enumerate(categories):
            cell = matrix.matrix[cat_idx][site_idx] if cat_idx < len(matrix.matrix) else None
            baseline = matrix.baseline_thresholds[cat_idx] if cat_idx < len(matrix.baseline_thresholds) else "—"
            total_cells += 1

            if cell is None or cell.status == "missing":
                missing += 1
                non_compliant.append(ComplianceItem(
                    metric_category=cat_name,
                    group_name=group_name_map.get(cat_name),
                    status="missing",
                    baseline_threshold=baseline,
                    actual_threshold=None,
                    covered_hosts=cell.covered_hosts if cell else 0,
                    total_hosts=cell.total_hosts if cell else 0,
                ))
            elif cell.status == "partial":
                partial += 1
                non_compliant.append(ComplianceItem(
                    metric_category=cat_name,
                    group_name=group_name_map.get(cat_name),
                    status="partial",
                    baseline_threshold=baseline,
                    actual_threshold=cell.value,
                    covered_hosts=cell.covered_hosts,
                    total_hosts=cell.total_hosts,
                ))
            elif cell.status == "deviation":
                deviation += 1
                non_compliant.append(ComplianceItem(
                    metric_category=cat_name,
                    group_name=group_name_map.get(cat_name),
                    status="deviation",
                    baseline_threshold=baseline,
                    actual_threshold=cell.value,
                    covered_hosts=cell.covered_hosts,
                    total_hosts=cell.total_hosts,
                ))
            else:
                compliant += 1
                total_compliant_cells += 1

        rate = round(compliant / len(categories), 4) if categories else 0.0
        if missing == 0 and deviation == 0 and partial == 0:
            fully_compliant += 1

        sites_compliance.append(SiteCompliance(
            site_id=site.site_id,
            site_name=site.site_name,
            total_items=len(categories),
            compliant_count=compliant,
            missing_count=missing,
            partial_count=partial,
            deviation_count=deviation,
            compliance_rate=rate,
            non_compliant_items=non_compliant,
        ))

    overall_rate = round(total_compliant_cells / total_cells, 4) if total_cells else 0.0

    return ComplianceResponse(
        total_sites=len(matrix.sites),
        total_baseline_items=len(categories),
        overall_compliance_rate=overall_rate,
        fully_compliant_sites=fully_compliant,
        sites=sites_compliance,
    )


# ── Inventory ───────────────────────────────────────────────────────────


def get_inventory_list(
    db: Session,
    site_id: str | None = None,
    host: str | None = None,
    metric_category: str | None = None,
    item_key: str | None = None,
    has_trigger: bool | None = None,
    page: int = 1,
    page_size: int = 20,
    include_removed: bool = False,
) -> InventoryListResponse:
    """Paginated list of inventory items with filtering and JOIN site name."""
    query = db.query(InventoryItem, Site.name.label("site_name")).join(
        Site, InventoryItem.site_id == Site.id
    )

    if not include_removed:
        query = query.filter(InventoryItem.change_type != "removed")

    if site_id:
        query = query.filter(InventoryItem.site_id == site_id)
    if host:
        query = query.filter(InventoryItem.host.ilike(f"%{host}%"))
    if metric_category:
        query = query.filter(InventoryItem.metric_category == metric_category)
    if item_key:
        query = query.filter(InventoryItem.item_key.ilike(f"%{item_key}%"))
    if has_trigger is True:
        query = query.filter(InventoryItem.thresholds.isnot(None))
    elif has_trigger is False:
        query = query.filter(InventoryItem.thresholds.is_(None))

    total = query.count()
    pages = max(1, math.ceil(total / page_size)) if page_size else 1

    rows = (
        query.order_by(InventoryItem.snapshot_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    items = [
        InventoryItemResponse(
            id=item.id,
            site_id=item.site_id,
            site_name=site_name,
            host=item.host,
            item_key=item.item_key,
            item_name=item.item_name,
            item_type=item.item_type,
            units=item.units,
            last_value=item.last_value,
            thresholds=item.thresholds,
            metric_category=item.metric_category,
            snapshot_at=item.snapshot_at,
            change_type=item.change_type,
        )
        for item, site_name in rows
    ]

    return InventoryListResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        pages=pages,
    )


def reclassify_inventory(db: Session, site_id: str | None = None) -> dict:
    conditions = [
        InventoryItem.metric_category == "未分类",
        InventoryItem.change_type != "removed",
    ]
    if site_id:
        conditions.append(InventoryItem.site_id == site_id)

    items = db.query(InventoryItem).filter(*conditions).all()
    total = len(items)
    reclassified = 0

    for item in items:
        new_cat = map_item_key_to_category(item.item_key, db)
        if new_cat != "未分类":
            item.metric_category = new_cat
            reclassified += 1

    db.commit()

    return {
        "total": total,
        "reclassified": reclassified,
        "still_unmapped": total - reclassified,
    }
