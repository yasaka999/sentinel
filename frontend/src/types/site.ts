export interface Site {
  id: string
  name: string
  region: string | null
  contact: string | null
  zabbix_version: string | null
  site_token: string
  status: 'active' | 'inactive' | 'decommissioned'
  last_bundle_seq: number
  last_import_at: string | null
  map_lat: number | null
  map_lng: number | null
  created_at: string
  updated_at: string
}

export interface SiteListResponse {
  items: Site[]
  total: number
}

export interface SiteSyncStatus {
  site_id: string
  site_name: string
  region: string
  level: string
  channel: string
  last_sync: string
  last_sync_at: string | null
  data_delay_minutes: number | null
  data_delay_label: string
  last_bundle_seq: number | null
  seq_gap: number
  seq_continuous: boolean
  today_package_count: number
  today_success_count: number
  today_failed_count: number
  success_rate: number
  status: string
  status_label: string
}

export interface SiteCreateInput {
  name: string
  region?: string
  contact?: string
  zabbix_version?: string
  map_lat?: number
  map_lng?: number
}

export interface SiteUpdateInput {
  name?: string
  region?: string
  contact?: string
  zabbix_version?: string
  status?: 'active' | 'inactive' | 'decommissioned'
  map_lat?: number
  map_lng?: number
}

export interface SiteListParams {
  name?: string
  region?: string
  status?: 'active' | 'inactive' | 'decommissioned'
  skip?: number
  limit?: number
}
