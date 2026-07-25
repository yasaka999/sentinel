export interface BaselineConfig {
  id: string
  metric_category: string
  item_key_patterns: string
  baseline_threshold: string
  is_enabled: boolean
  sort_order: number
  description: string | null
  created_at: string
  updated_at: string
}

export interface BaselineConfigListResponse {
  items: BaselineConfig[]
  total: number
}

export interface BaselineConfigCreateInput {
  metric_category: string
  item_key_patterns: string
  baseline_threshold: string
  is_enabled?: boolean
  sort_order?: number
  description?: string
}

export interface BaselineConfigUpdateInput {
  metric_category?: string
  item_key_patterns?: string
  baseline_threshold?: string
  is_enabled?: boolean
  sort_order?: number
  description?: string
}

export interface BaselineConfigListParams {
  enabled_only?: boolean
  skip?: number
  limit?: number
}
