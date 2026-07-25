import apiClient from './client';
import type {
  OverviewSummary,
  AlertDistribution,
  SiteGridResponse,
  TrendResponse,
} from '../types/overview';

export async function getOverviewSummary(): Promise<OverviewSummary> {
  const res = await apiClient.get('/overview/summary');
  return res.data;
}

export async function getAlertDistribution(): Promise<AlertDistribution[]> {
  const res = await apiClient.get('/overview/alert-distribution');
  return res.data;
}

export async function getSiteGrid(): Promise<SiteGridResponse> {
  const res = await apiClient.get('/overview/site-grid');
  return res.data;
}

export async function getTrend(days = 7): Promise<TrendResponse> {
  const res = await apiClient.get('/overview/trend', { params: { days } });
  return res.data;
}
