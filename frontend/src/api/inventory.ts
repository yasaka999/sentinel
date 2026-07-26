import apiClient from './client'
import type { InventoryListResponse } from '../types/inventory'

export interface InventoryListParams {
  site_id?: string
  host?: string
  metric_category?: string
  item_key?: string
  has_trigger?: boolean
  page?: number
  page_size?: number
  include_removed?: boolean
}

export async function getInventoryList(params: InventoryListParams): Promise<InventoryListResponse> {
  const res = await apiClient.get<InventoryListResponse>('/coverage/inventory', { params })
  return res.data
}
