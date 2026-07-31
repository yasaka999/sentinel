export type CellStatus = 'covered' | 'deviation' | 'missing' | 'partial'

export interface MatrixCell {
  status: CellStatus
  value: string | null
  has_deviation: boolean
  covered_hosts: number
  total_hosts: number
}

export interface CoverageMatrixResponse {
  sites: Array<{
    site_id: string
    site_name: string
    region?: string
    level?: string
    status?: string
    status_label?: string
    active_alerts?: number
    total_hosts?: number
    last_sync?: string
    data_delay_label?: string
    health_score?: number
    coverage_rate?: number
  }>
  categories: string[]
  matrix: Array<Array<MatrixCell>>
  baseline_thresholds: string[]
  total: number | null
}

export interface CoverageGap {
  metric_category: string
  site_id: string
  site_name: string
  impact: '高' | '中' | '低'
  reason: string
  affected_hosts: number
}

export interface ThresholdDeviation {
  metric_category: string
  baseline_threshold: string
  deviations: {
    site_id: string
    site_name: string
    actual_threshold: string
    direction: '高' | '低'
  }[]
}

export interface UnmappedKey {
  item_key: string
  count: number
  sample_host: string
  site_name: string
}

export interface SiteSummary {
  site_id: string
  site_name: string
  covered_count: number
  deviation_count: number
  missing_count: number
  coverage_rate: number
}

export interface CoverageOverview {
  total_categories: number
  full_coverage_sites: number
  gap_count: number
  deviation_count: number
  coverage_rate: number
  site_summaries: SiteSummary[]
}

export interface CellHostDetail {
  host: string
  has_monitoring: boolean
  item_count: number
  last_value: string | null
  threshold: string | null
}

export interface CellDetailResponse {
  site_id: string
  site_name: string
  metric_category: string
  baseline_threshold: string
  total_hosts: number
  covered_hosts: number
  hosts: CellHostDetail[]
}

export interface GroupedMatrixGroup {
  group_id: number
  group_name: string
  group_display_name: string
  color: string | null
  sort_order: number
  categories: string[]
  group_cells: MatrixCell[]
}

export interface GroupedCoverageMatrixResponse {
  sites: CoverageMatrixResponse['sites']
  groups: GroupedMatrixGroup[]
  categories: string[]
  matrix: MatrixCell[][]
  baseline_thresholds: string[]
  category_group_map: Record<string, number>
  total: number | null
}

export interface GroupSummary {
  group_id: number
  group_name: string
  group_display_name: string
  color: string | null
  category_count: number
  avg_coverage_rate: number
}

export interface ComplianceItem {
  metric_category: string
  group_name: string | null
  status: 'compliant' | 'missing' | 'partial' | 'deviation'
  baseline_threshold: string
  actual_threshold: string | null
  covered_hosts: number
  total_hosts: number
}

export interface SiteCompliance {
  site_id: string
  site_name: string
  total_items: number
  compliant_count: number
  missing_count: number
  partial_count: number
  deviation_count: number
  compliance_rate: number
  non_compliant_items: ComplianceItem[]
}

export interface ComplianceResponse {
  total_sites: number
  total_baseline_items: number
  overall_compliance_rate: number
  fully_compliant_sites: number
  sites: SiteCompliance[]
}
