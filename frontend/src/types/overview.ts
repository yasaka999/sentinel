export interface OverviewSummary {
  active_alerts: number;
  new_alerts_24h: number;
  recovered_alerts_24h: number;
  alerts_by_severity: Record<string, number>;
  total_sites: number;
  active_sites: number;
  normal_sites: number;
  warning_sites: number;
  critical_sites: number;
  lost_sites: number;
  avg_delay_minutes: number | null;
  coverage_rate: number;
  coverage_gaps: number;
  total_hosts: number;
}

export interface AlertDistribution {
  severity: string;
  label: string;
  count: number;
  color: string;
}

export type SiteStatus = 'ok' | 'warning' | 'critical' | 'lost';

export interface SiteGridItem {
  site_id: string;
  site_name: string;
  region: string;
  level: string;
  status: SiteStatus;
  status_label: string;
  active_alerts: number;
  total_hosts: number;
  last_sync: string;
  data_delay_label: string;
  health_score: number;
  coverage_rate: number | null;
  map_lat: number | null;
  map_lng: number | null;
}

export interface SiteGridResponse {
  sites: SiteGridItem[];
  total: number;
}

export interface TrendPoint {
  date: string;
  date_label: string;
  new_alerts: number;
  recovered_alerts: number;
  total_active: number;
}

export interface TrendResponse {
  points: TrendPoint[];
  total_new: number;
  total_recovered: number;
}
