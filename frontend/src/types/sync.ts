export type SyncStatus = 'ok' | 'warning' | 'critical' | 'lost';

export interface SyncSiteStatus {
  site_id: string;
  site_name: string;
  region: string;
  level: string;
  channel: string;
  last_sync: string;
  last_sync_at: string | null;
  data_delay_minutes: number | null;
  data_delay_label: string;
  last_bundle_seq: number | null;
  seq_gap: number;
  seq_continuous: boolean;
  today_package_count: number;
  today_success_count: number;
  today_failed_count: number;
  success_rate: number;
  status: SyncStatus;
  status_label: string;
}

export interface SyncOverview {
  today_total_packages: number;
  today_success_packages: number;
  today_failed_packages: number;
  overall_success_rate: number;
  max_delay_minutes: number | null;
  max_delay_site: string | null;
  total_seq_gaps: number;
  normal_sites: number;
  warning_sites: number;
  critical_sites: number;
  lost_sites: number;
  site_statuses: SyncSiteStatus[];
}

export interface SyncTimelinePoint {
  hour: number;
  hour_label: string;
  package_count: number;
  alert_count: number;
  has_gap: boolean;
}

export interface SyncTimelineResponse {
  site_id: string;
  site_name: string;
  date: string;
  points: SyncTimelinePoint[];
  total_packages: number;
  total_alerts: number;
}
