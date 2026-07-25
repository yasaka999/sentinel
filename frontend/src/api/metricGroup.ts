import apiClient from './client'
import type {
  MetricGroup,
  MetricGroupCreateInput,
  MetricGroupUpdateInput,
  MetricGroupListResponse,
  MetricGroupReorderItem,
  MetricGroupSeedResponse,
} from '../types/metricGroup'

export async function listMetricGroups(): Promise<MetricGroupListResponse> {
  const response = await apiClient.get<MetricGroupListResponse>('/settings/metric-groups')
  return response.data
}

export async function getMetricGroup(id: number): Promise<MetricGroup> {
  const response = await apiClient.get<MetricGroup>(`/settings/metric-groups/${id}`)
  return response.data
}

export async function createMetricGroup(data: MetricGroupCreateInput): Promise<MetricGroup> {
  const response = await apiClient.post<MetricGroup>('/settings/metric-groups', data)
  return response.data
}

export async function updateMetricGroup(
  id: number,
  data: MetricGroupUpdateInput,
): Promise<MetricGroup> {
  const response = await apiClient.patch<MetricGroup>(`/settings/metric-groups/${id}`, data)
  return response.data
}

export async function deleteMetricGroup(id: number): Promise<void> {
  await apiClient.delete(`/settings/metric-groups/${id}`)
}

export async function reorderMetricGroups(items: MetricGroupReorderItem[]): Promise<void> {
  await apiClient.post('/settings/metric-groups/reorder', { items })
}

export async function seedMetricGroups(): Promise<MetricGroupSeedResponse> {
  const response = await apiClient.post<MetricGroupSeedResponse>('/settings/metric-groups/seed')
  return response.data
}
