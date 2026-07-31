import apiClient from './client'
import type {
  CoverageOverview,
  CoverageMatrixResponse,
  CoverageGap,
  ThresholdDeviation,
  UnmappedKey,
  CellDetailResponse,
  GroupedCoverageMatrixResponse,
  GroupSummary,
  ComplianceResponse,
} from '../types/coverage'

export async function getCoverageOverview(): Promise<CoverageOverview> {
  const res = await apiClient.get('/coverage/overview')
  return res.data
}

export async function getGroupedCoverageOverview(): Promise<CoverageOverview & { group_summaries: GroupSummary[] }> {
  const res = await apiClient.get('/coverage/overview', {
    params: { grouped: 'true' },
  })
  return res.data
}

export async function getCoverageMatrix(
  siteIds?: string[],
  grouped?: boolean,
): Promise<CoverageMatrixResponse | GroupedCoverageMatrixResponse> {
  const params: Record<string, string> = {}
  if (siteIds && siteIds.length > 0) {
    params.site_ids = siteIds.join(',')
  }
  if (grouped) {
    params.grouped = 'true'
  }
  const res = await apiClient.get('/coverage/matrix', { params })
  return res.data
}

export async function getCoverageGaps(siteId?: string): Promise<{ items: CoverageGap[]; total: number }> {
  const params: Record<string, string> = {}
  if (siteId) params.site_id = siteId
  const res = await apiClient.get('/coverage/gaps', { params })
  return res.data
}

export async function getThresholdDeviations(siteId?: string): Promise<{ items: ThresholdDeviation[]; total: number }> {
  const params: Record<string, string> = {}
  if (siteId) params.site_id = siteId
  const res = await apiClient.get('/coverage/thresholds', { params })
  return res.data
}

export async function getUnmappedKeys(siteId?: string): Promise<{ items: UnmappedKey[]; total: number }> {
  const params: Record<string, string> = {}
  if (siteId) params.site_id = siteId
  const res = await apiClient.get('/coverage/unmapped-keys', { params })
  return res.data
}

export async function getCellDetail(siteId: string, metricCategory: string): Promise<CellDetailResponse> {
  const res = await apiClient.get('/coverage/cell-detail', {
    params: { site_id: siteId, metric_category: metricCategory },
  })
  return res.data
}

export async function getCompliance(siteId?: string): Promise<ComplianceResponse> {
  const params: Record<string, string> = {}
  if (siteId) params.site_id = siteId
  const res = await apiClient.get('/coverage/compliance', { params })
  return res.data
}
