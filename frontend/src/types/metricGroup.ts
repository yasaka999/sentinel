export interface MetricGroup {
  id: number
  name: string
  display_name: string
  description: string | null
  sort_order: number
  is_enabled: boolean
  color: string | null
  category_count: number
  created_at: string
  updated_at: string
}

export interface MetricGroupCreateInput {
  name: string
  display_name: string
  description?: string
  sort_order?: number
  is_enabled?: boolean
  color?: string
}

export interface MetricGroupUpdateInput {
  name?: string
  display_name?: string
  description?: string
  sort_order?: number
  is_enabled?: boolean
  color?: string
}

export interface MetricGroupListResponse {
  items: MetricGroup[]
  total: number
}

export interface MetricGroupReorderItem {
  id: number
  sort_order: number
}

export interface MetricGroupSeedResponse {
  message: string
  groups: MetricGroup[]
}
