import apiClient from './client'
import type {
  Site,
  SiteListResponse,
  SiteSyncStatus,
  SiteCreateInput,
  SiteUpdateInput,
  SiteListParams,
} from '../types/site'

export async function listSites(params?: SiteListParams): Promise<SiteListResponse> {
  const response = await apiClient.get<SiteListResponse>('/sites', { params })
  return response.data
}

export async function getSite(id: string): Promise<Site> {
  const response = await apiClient.get<Site>(`/sites/${id}`)
  return response.data
}

export async function createSite(data: SiteCreateInput): Promise<Site> {
  const response = await apiClient.post<Site>('/sites', data)
  return response.data
}

export async function updateSite(id: string, data: SiteUpdateInput): Promise<Site> {
  const response = await apiClient.patch<Site>(`/sites/${id}`, data)
  return response.data
}

export async function resetSiteToken(id: string): Promise<Site> {
  const response = await apiClient.post<Site>(`/sites/${id}/reset-token`)
  return response.data
}

export async function getSiteSyncStatus(id: string): Promise<SiteSyncStatus> {
  const response = await apiClient.get<SiteSyncStatus>(`/sync/sites/${id}/status`)
  return response.data
}

export async function deleteSite(siteId: string): Promise<void> {
  await apiClient.delete(`/sites/${siteId}`)
}

export async function getExporterConfig(siteId: string): Promise<Blob> {
  const response = await apiClient.get<Blob>(`/sites/${siteId}/exporter-config`, {
    responseType: 'blob',
  })
  return response.data
}

export async function getExporterScript(siteId: string): Promise<Blob> {
  const response = await apiClient.get<Blob>(`/sites/${siteId}/exporter-script`, {
    responseType: 'blob',
  })
  return response.data
}

export async function getExporterShellScript(siteId: string): Promise<Blob> {
  const response = await apiClient.get<Blob>(`/sites/${siteId}/exporter-script-shell`, {
    responseType: 'blob',
  })
  return response.data
}
