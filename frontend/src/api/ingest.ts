import apiClient from './client'
import type {
  IngestPreview,
  IngestResult,
  ImportLog,
  ImportLogListResponse,
  ImportLogListParams,
} from '../types/ingest'

export async function previewPackage(file: File): Promise<IngestPreview> {
  const formData = new FormData()
  formData.append('file', file)
  const response = await apiClient.post<IngestPreview>('/ingest/preview', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return response.data
}

export async function ingestPackage(file: File): Promise<IngestResult> {
  const formData = new FormData()
  formData.append('file', file)
  const response = await apiClient.post<IngestResult>('/ingest', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return response.data
}

export async function listImportLogs(params?: ImportLogListParams): Promise<ImportLogListResponse> {
  const response = await apiClient.get<ImportLogListResponse>('/ingest/logs', { params })
  return response.data
}

export async function getImportLog(id: number): Promise<ImportLog> {
  const response = await apiClient.get<ImportLog>(`/ingest/logs/${id}`)
  return response.data
}
