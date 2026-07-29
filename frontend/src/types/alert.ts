export type Severity = 0 | 1 | 2 | 3 | 4 | 5;
export type AlertStatus = 'problem' | 'ack' | 'recovered';

export interface AlertStatusHistoryItem {
  id: number;
  alert_id: string;
  old_status: string | null;
  new_status: string;
  changed_at: string;
  source: 'site_import' | 'center_ack';
}

export interface Alert {
  alert_id: string;
  site_id: string;
  site_name: string;
  source_system: string;
  source_eventid: string;
  host: string | null;
  host_ip: string | null;
  item_key: string | null;
  severity: Severity;
  severity_label: string;
  status: AlertStatus;
  status_label: string;
  message: string | null;
  first_seen_at: string;
  last_seen_at: string;
  recovered_at: string | null;
  center_acked_at: string | null;
  center_ack_user: string | null;
  center_note: string | null;
  duration_seconds: number;
  created_at: string;
  updated_at: string;
}

export interface AlertDetail extends Alert {
  status_history: AlertStatusHistoryItem[];
  related_alerts: Alert[];
}

export interface AlertListResponse {
  items: Alert[];
  total: number;
  severity_counts: Record<string, number>;
  status_counts: Record<string, number>;
}

export interface AlertListParams {
  site_id?: string;
  severity?: number;
  severities?: string;
  status?: string;
  host?: string;
  item_key?: string;
  keyword?: string;
  time_range?: string;
  sort_by?: string;
  sort_order?: string;
  page?: number;
  page_size?: number;
}
