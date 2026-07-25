import apiClient from './client'
import type {
  BaselineConfig,
  BaselineConfigListResponse,
  BaselineConfigCreateInput,
  BaselineConfigUpdateInput,
  BaselineConfigListParams,
} from '../types/settings'

export async function listBaselineConfigs(
  params?: BaselineConfigListParams,
): Promise<BaselineConfigListResponse> {
  const response = await apiClient.get<BaselineConfigListResponse>('/settings/baseline', {
    params,
  })
  return response.data
}

export async function getBaselineConfig(id: string): Promise<BaselineConfig> {
  const response = await apiClient.get<BaselineConfig>(`/settings/baseline/${id}`)
  return response.data
}

export async function createBaselineConfig(
  data: BaselineConfigCreateInput,
): Promise<BaselineConfig> {
  const response = await apiClient.post<BaselineConfig>('/settings/baseline', data)
  return response.data
}

export async function updateBaselineConfig(
  id: string,
  data: BaselineConfigUpdateInput,
): Promise<BaselineConfig> {
  const response = await apiClient.patch<BaselineConfig>(`/settings/baseline/${id}`, data)
  return response.data
}

export async function deleteBaselineConfig(id: string): Promise<void> {
  await apiClient.delete(`/settings/baseline/${id}`)
}

export async function seedDefaultBaselineConfigs(): Promise<{
  seeded: number
  message: string
}> {
  const response = await apiClient.post<{ seeded: number; message: string }>(
    '/settings/baseline/seed',
  )
  return response.data
}
