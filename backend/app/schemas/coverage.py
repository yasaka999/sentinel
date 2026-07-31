"""Pydantic v2 schemas for coverage inventory API."""

from pydantic import BaseModel


# ── Matrix schemas ─────────────────────────────────────────────────────


class MatrixCell(BaseModel):
    """A single cell in the coverage matrix: one category × one site."""

    status: str  # "covered" | "deviation" | "missing" | "partial"
    value: str | None = None  # threshold value if covered
    has_deviation: bool = False
    covered_hosts: int = 0  # how many hosts have this category
    total_hosts: int = 0  # total hosts in this site


class MatrixSite(BaseModel):
    """Site info in coverage matrix."""

    site_id: str
    site_name: str


class CoverageMatrixResponse(BaseModel):
    """Full coverage matrix response — matches frontend contract.

    categories: category names (row headers)
    sites: site list (column headers)
    matrix: 2D array [category_idx][site_idx] → MatrixCell
    baseline_thresholds: parallel to categories, the baseline threshold string
    total: total category count (or None)
    """

    sites: list[MatrixSite]
    categories: list[str]
    matrix: list[list[MatrixCell]]
    baseline_thresholds: list[str]
    total: int | None = None


# ── Gap schemas ────────────────────────────────────────────────────────


class CoverageGap(BaseModel):
    """A monitoring gap: a category missing for a site."""

    metric_category: str
    site_id: str
    site_name: str
    impact: str  # "高" | "中" | "低"
    reason: str
    affected_hosts: int


class CoverageGapListResponse(BaseModel):
    """List of coverage gaps."""

    items: list[CoverageGap]
    total: int


# ── Threshold deviation schemas ────────────────────────────────────────


class ThresholdDeviationEntry(BaseModel):
    """A single site deviation for a metric_category."""

    site_id: str
    site_name: str
    actual_threshold: str
    direction: str  # "高" | "低"


class ThresholdDeviation(BaseModel):
    """Threshold deviations for one metric_category across sites."""

    metric_category: str
    baseline_threshold: str
    deviations: list[ThresholdDeviationEntry]


class ThresholdDeviationListResponse(BaseModel):
    """List of threshold deviations."""

    items: list[ThresholdDeviation]
    total: int


# ── Unmapped key schemas ───────────────────────────────────────────────


class UnmappedKey(BaseModel):
    """An item_key that could not be mapped to any category."""

    item_key: str
    count: int
    sample_host: str
    site_name: str


class UnmappedKeyListResponse(BaseModel):
    """List of unmapped keys."""

    items: list[UnmappedKey]
    total: int


# ── Overview schemas ───────────────────────────────────────────────────


class SiteCoverageSummary(BaseModel):
    """Per-site coverage summary."""

    site_id: str
    site_name: str
    covered_count: int
    deviation_count: int
    missing_count: int
    coverage_rate: float


class CoverageOverview(BaseModel):
    """Top-level coverage overview aggregate."""

    total_categories: int
    full_coverage_sites: int
    gap_count: int
    deviation_count: int
    coverage_rate: float
    site_summaries: list[SiteCoverageSummary]


# ── Grouped coverage schemas ────────────────────────────────────────────


class GroupedMatrixGroup(BaseModel):
    """A metric group with its categories and group-level aggregated cells."""

    group_id: int
    group_name: str
    group_display_name: str
    color: str | None
    sort_order: int
    categories: list[str]  # 该分组下的类别名
    group_cells: list[MatrixCell]  # 平行于 sites，分组级聚合


class GroupedCoverageMatrixResponse(BaseModel):
    """Coverage matrix with grouping dimension.

    sites / categories / matrix / baseline_thresholds — same as flat matrix.
    groups — grouped view parallel to sites, with group-level cells.
    category_group_map — mapping from category_name → group_id.
    """

    sites: list[MatrixSite]
    groups: list[GroupedMatrixGroup]
    categories: list[str]
    matrix: list[list[MatrixCell]]
    baseline_thresholds: list[str]
    category_group_map: dict[str, int]
    total: int | None = None


class GroupSummary(BaseModel):
    """Per-group summary in coverage overview."""

    group_id: int
    group_name: str
    group_display_name: str
    color: str | None
    category_count: int
    avg_coverage_rate: float


class GroupedCoverageOverviewResponse(BaseModel):
    """Coverage overview with group_summary.

    Extends CoverageOverview fields plus group_summary.
    """

    total_categories: int
    full_coverage_sites: int
    gap_count: int
    deviation_count: int
    coverage_rate: float
    site_summaries: list[SiteCoverageSummary]
    group_summary: list[GroupSummary]


# ── Cell detail schemas ────────────────────────────────────────────────


class CellHostDetail(BaseModel):
    """One host's status for a specific metric category."""

    host: str
    has_monitoring: bool  # whether this host has items in this category
    item_count: int  # how many items in this category
    last_value: str | None = None
    threshold: str | None = None


class CellDetailResponse(BaseModel):
    """Host-level detail for a matrix cell."""

    site_id: str
    site_name: str
    metric_category: str
    baseline_threshold: str
    total_hosts: int
    covered_hosts: int
    hosts: list[CellHostDetail]


# ── Compliance (per-site baseline deployment) schemas ───────────────────


class ComplianceItem(BaseModel):
    """One baseline metric category's compliance status for a site."""

    metric_category: str
    group_name: str | None = None
    status: str  # "compliant" | "missing" | "partial" | "deviation"
    baseline_threshold: str
    actual_threshold: str | None = None
    covered_hosts: int = 0
    total_hosts: int = 0


class SiteCompliance(BaseModel):
    """Per-site baseline compliance summary with item-level breakdown."""

    site_id: str
    site_name: str
    total_items: int
    compliant_count: int
    missing_count: int
    partial_count: int
    deviation_count: int
    compliance_rate: float
    non_compliant_items: list[ComplianceItem]


class ComplianceResponse(BaseModel):
    """Compliance overview across all sites, with per-site breakdown."""

    total_sites: int
    total_baseline_items: int
    overall_compliance_rate: float
    fully_compliant_sites: int
    sites: list[SiteCompliance]
