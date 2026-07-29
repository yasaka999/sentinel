export interface IngestPreview {
  site_id: string
  site_name: string
  bundle_seq: number
  alerts_count: number
  inventory_count: number
  package_type: 'alerts' | 'inventory' | 'both'
  cursor_range: { first_eventid: string; last_eventid: string }
  validation_status: 'valid' | 'invalid'
  validation_errors: string[]
  sequence_gap: string | null
}

export interface IngestResult {
  site_id: string
  bundle_seq: number
  status: 'success' | 'failed' | 'duplicate'
  alerts_imported: number
  alerts_updated: number
  inventory_imported: number
  sequence_gap: string | null
  imported_at: string
}

export interface ImportLog {
  id: number
  site_id: string
  bundle_seq: number
  package_type: string
  alerts_count: number
  status: 'success' | 'failed' | 'duplicate'
  failure_reason: string | null
  sequence_gap: string | null
  file_path: string | null
  imported_at: string
}

export interface ImportLogListResponse {
  items: ImportLog[]
  total: number
}

export interface ImportLogListParams {
  site_id?: string
  status?: 'success' | 'failed' | 'duplicate'
  skip?: number
  limit?: number
}
