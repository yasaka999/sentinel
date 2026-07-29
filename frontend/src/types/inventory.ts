export interface InventoryItem {
  id: number
  site_id: string
  site_name: string
  host: string
  host_ip: string | null
  item_key: string
  item_name: string | null
  item_type: number | null
  units: string | null
  last_value: string | null
  thresholds: string | null
  metric_category: string
  snapshot_at: string
  change_type: string
}

export interface InventoryListResponse {
  items: InventoryItem[]
  total: number
  page: number
  page_size: number
  pages: number
}
