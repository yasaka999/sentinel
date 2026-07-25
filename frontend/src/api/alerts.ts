import apiClient from './client';
import type { AlertListParams, AlertListResponse, AlertDetail, AlertStatusHistoryItem } from '../types/alert';

export async function listAlerts(params?: AlertListParams): Promise<AlertListResponse> {
  const res = await apiClient.get('/alerts', { params });
  return res.data;
}

export async function getAlertDetail(alertId: string): Promise<AlertDetail> {
  const encoded = encodeURIComponent(alertId);
  const res = await apiClient.get(`/alerts/${encoded}`);
  return res.data;
}

export async function ackAlert(
  alertId: string,
  ackUser: string,
  note?: string,
): Promise<AlertDetail> {
  const encoded = encodeURIComponent(alertId);
  const body: { ack_user: string; note?: string } = { ack_user: ackUser };
  if (note) body.note = note;
  const res = await apiClient.post(`/alerts/${encoded}/ack`, body);
  return res.data;
}

export async function updateAlertNote(alertId: string, note: string): Promise<AlertDetail> {
  const encoded = encodeURIComponent(alertId);
  const res = await apiClient.patch(`/alerts/${encoded}/note`, { note });
  return res.data;
}

export async function getAlertHistory(alertId: string): Promise<AlertStatusHistoryItem[]> {
  const encoded = encodeURIComponent(alertId);
  const res = await apiClient.get(`/alerts/${encoded}/history`);
  return res.data;
}
