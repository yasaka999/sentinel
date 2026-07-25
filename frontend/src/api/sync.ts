import apiClient from './client';
import type { SyncOverview, SyncSiteStatus, SyncTimelineResponse } from '../types/sync';

export async function getSyncOverview(): Promise<SyncOverview> {
  const res = await apiClient.get('/sync/overview');
  return res.data;
}

export async function getSiteSyncStatus(siteId: string): Promise<SyncSiteStatus> {
  const encoded = encodeURIComponent(siteId);
  const res = await apiClient.get(`/sync/sites/${encoded}/status`);
  return res.data;
}

export async function getSyncTimeline(
  siteId: string,
  date?: string,
): Promise<SyncTimelineResponse> {
  const encoded = encodeURIComponent(siteId);
  const res = await apiClient.get(`/sync/sites/${encoded}/timeline`, {
    params: date ? { date } : undefined,
  });
  return res.data;
}
