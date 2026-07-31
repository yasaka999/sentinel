import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Alert, Severity, AlertListParams } from '../types/alert';
import { listAlerts, ackAlert } from '../api/alerts';
import { listSites } from '../api/sites';
import type { Site } from '../types/site';
import SeverityBadge from '../components/SeverityBadge';

/* ── Utility Functions ────────────────────────────────────── */

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) {
    const m = Math.floor(seconds / 60);
    return `${m}m`;
  }
  if (seconds < 86400) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  return h > 0 ? `${d}d ${h}h` : `${d}d`;
}

function formatTimestamp(dateStr: string): string {
  const d = new Date(dateStr);
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/* ── Status Badge ────────────────────────────────────────── */

function StatusBadge({ status }: { status: Alert['status'] }) {
  if (status === 'problem') {
    return (
      <span className="text-rose-600 dark:text-rose-300 text-[11px] flex items-center gap-1">
        <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-blink inline-block" />
        活跃
      </span>
    );
  }
  if (status === 'ack') {
    return (
      <span className="text-sky-600 dark:text-sky-300 text-[11px] flex items-center gap-1">
        <svg className="w-2.5 h-2.5" viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
        </svg>
        已确认
      </span>
    );
  }
  return (
    <span className="text-emerald-600 dark:text-emerald-300 text-[11px] flex items-center gap-1">
      <svg className="w-2.5 h-2.5" viewBox="0 0 20 20" fill="currentColor">
        <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
      </svg>
      已恢复
    </span>
  );
}

/* ── Sev Filter Options ──────────────────────────────────── */

const severityOptions: { value: Severity; label: string }[] = [
  { value: 5, label: '灾难' },
  { value: 4, label: '高' },
  { value: 3, label: '严重' },
  { value: 2, label: '警告' },
  { value: 1, label: '信息' },
];

const statusOptions: { value: string; label: string }[] = [
  { value: '', label: '全部' },
  { value: 'problem', label: '活跃告警' },
  { value: 'ack', label: '已确认' },
  { value: 'recovered', label: '已恢复' },
];

const timeRangeOptions: { value: string; label: string }[] = [
  { value: '', label: '全部时间' },
  { value: '1h', label: '最近 1 小时' },
  { value: '24h', label: '最近 24 小时' },
  { value: '7d', label: '最近 7 天' },
];

/* ── Ack Dialog ──────────────────────────────────────────── */

function AckDialog({
  alerts,
  onClose,
  onSuccess,
}: {
  alerts: Alert[];
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [ackUser, setAckUser] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = useCallback(async () => {
    if (!ackUser.trim()) return;
    setLoading(true);
    setError(null);
    try {
      await Promise.all(
        alerts.map((a) => ackAlert(a.alert_id, ackUser.trim(), note.trim() || undefined)),
      );
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : '确认失败');
    } finally {
      setLoading(false);
    }
  }, [ackUser, note, alerts, onSuccess]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-white dark:bg-[#0b1222] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-2xl p-6 w-[420px] animate-rise shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-slate-800 dark:text-slate-100 text-section mb-1">确认告警</h2>
        <p className="text-slate-400 dark:text-slate-500 text-[11px] mb-5">
          将确认选中的 {alerts.length} 条告警
        </p>

        <div className="space-y-4">
          <div>
            <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">
              确认人 <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              value={ackUser}
              onChange={(e) => setAckUser(e.target.value)}
              placeholder="请输入您的姓名"
              className="w-full bg-slate-50 dark:bg-[#060b18] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-lg px-3 py-2.5 text-[13px] text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition"
              required
              autoFocus
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">备注</label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="处理备注..."
              rows={3}
              className="w-full bg-slate-50 dark:bg-[#060b18] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-lg px-3 py-2.5 text-[13px] text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition resize-none"
            />
          </div>
          {error && (
            <div className="text-rose-600 dark:text-rose-300 text-[11px] bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 pt-5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-lg text-[13px] text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition"
          >
            取消
          </button>
          <button
            onClick={handleConfirm}
            disabled={!ackUser.trim() || loading}
            className="px-4 py-2.5 rounded-lg bg-sky-500/15 border border-sky-500/30 hover:bg-sky-500/25 text-sky-600 dark:text-sky-300 text-[13px] font-medium transition flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {loading ? (
              <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            ) : (
              <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
              </svg>
            )}
            确认
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Single Ack Dialog (for hover action) ────────────────── */

function SingleAckDialog({
  alert,
  onClose,
  onSuccess,
}: {
  alert: Alert;
  onClose: () => void;
  onSuccess: () => void;
}) {
  return (
    <AckDialog
      alerts={[alert]}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
}

/* ── Main Alerts Page ────────────────────────────────────── */

const PAGE_SIZE = 20;

function Alerts() {
  const navigate = useNavigate();

  // Filter state
  const [siteId, setSiteId] = useState('');
  const [selectedSeverities, setSelectedSeverities] = useState<Severity[]>([]);
  const [status, setStatus] = useState('problem');
  const [host, setHost] = useState('');
  const [timeRange, setTimeRange] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);

  // Data state
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [total, setTotal] = useState(0);
  const [severityCounts, setSeverityCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sites, setSites] = useState<Site[]>([]);

  // Selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Ack dialog state
  const [ackAlerts, setAckAlerts] = useState<Alert[] | null>(null);
  const [singleAckAlert, setSingleAckAlert] = useState<Alert | null>(null);

  // Fetch sites for dropdown
  useEffect(() => {
    listSites({ limit: 100 })
      .then((res) => setSites(res.items))
      .catch(() => { /* silently fail */ });
  }, []);

  // Fetch alerts
  const fetchAlerts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: AlertListParams = { page, page_size: PAGE_SIZE };
      if (siteId) params.site_id = siteId;
      if (selectedSeverities.length > 0) {
        params.severities = selectedSeverities.join(',');
      }
      if (status) params.status = status;
      if (host.trim()) params.host = host.trim();
      if (timeRange) params.time_range = timeRange;
      if (keyword.trim()) params.keyword = keyword.trim();
      const data = await listAlerts(params);
      setAlerts(data.items);
      setTotal(data.total);
      setSeverityCounts(data.severity_counts);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载告警失败');
    } finally {
      setLoading(false);
    }
  }, [siteId, selectedSeverities, status, host, timeRange, keyword, page]);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  // Reset page when filter changes
  useEffect(() => {
    setPage(1);
  }, [siteId, selectedSeverities, status, host, timeRange, keyword]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Selection helpers
  const allSelected = useMemo(
    () => alerts.length > 0 && alerts.every((a) => selectedIds.has(a.alert_id)),
    [alerts, selectedIds],
  );

  const toggleSelectAll = useCallback(() => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(alerts.map((a) => a.alert_id)));
    }
  }, [allSelected, alerts]);

  const toggleSelect = useCallback((alertId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(alertId)) {
        next.delete(alertId);
      } else {
        next.add(alertId);
      }
      return next;
    });
  }, []);

  const handleBatchAck = useCallback(() => {
    const selected = alerts.filter((a) => selectedIds.has(a.alert_id));
    if (selected.length > 0) setAckAlerts(selected);
  }, [alerts, selectedIds]);

  const handleAckSuccess = useCallback(() => {
    setAckAlerts(null);
    setSingleAckAlert(null);
    setSelectedIds(new Set());
    fetchAlerts();
  }, [fetchAlerts]);

  // Summary text values
  const disasterCount = severityCounts['5'] ?? 0;
  const highCount = severityCounts['4'] ?? 0;
  const avgCount = severityCounts['3'] ?? 0;
  const warnCount = severityCounts['2'] ?? 0;

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-rise">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-slate-800 dark:text-slate-100 text-page-title">告警列表</h1>
            <p className="text-slate-400 dark:text-slate-500 text-[12px] mt-0.5">
              {loading ? (
                '加载中...'
              ) : (
                <>
                  共 <span className="text-slate-300 dark:text-slate-600 font-mono">{total}</span> 条告警
                  {disasterCount > 0 && <span> · <span className="text-rose-600 dark:text-rose-300 font-mono">{disasterCount}</span> 灾难</span>}
                  {highCount > 0 && <span> · <span className="text-orange-600 dark:text-orange-300 font-mono">{highCount}</span> 严重</span>}
                  {avgCount > 0 && <span> · <span className="text-yellow-600 dark:text-yellow-300 font-mono">{avgCount}</span> 警告</span>}
                  {warnCount > 0 && <span> · <span className="text-amber-600 dark:text-amber-300 font-mono">{warnCount}</span> 提醒</span>}
                </>
              )}
            </p>
          </div>
          <button
            onClick={handleBatchAck}
            disabled={selectedIds.size === 0}
            className="px-3.5 py-2 rounded-lg bg-cyan-500/15 border border-cyan-500/30 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-300 text-[12px] font-medium transition flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <svg className="w-3 h-3" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
            </svg>
            批量确认
          </button>
        </div>

        <div className="grid grid-cols-6 gap-3">
          {/* Site select */}
          <div>
            <label className="text-[11px] text-slate-400 dark:text-slate-500 mb-1.5 block">站点</label>
            <select
              value={siteId}
              onChange={(e) => setSiteId(e.target.value)}
              className="w-full bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-[12px] text-slate-300 dark:text-slate-600 focus:outline-none focus:border-cyan-500/50 transition"
            >
              <option value="">全部站点</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>

          {/* Severity multi-select */}
          <div>
            <label className="text-[11px] text-slate-400 dark:text-slate-500 mb-1.5 block">严重程度</label>
            <div className="relative">
              <select
                value=""
                onChange={(e) => {
                  const val = parseInt(e.target.value) as Severity;
                  if (!isNaN(val) && !selectedSeverities.includes(val)) {
                    setSelectedSeverities([...selectedSeverities, val]);
                  }
                }}
                className="w-full bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-[12px] text-slate-300 dark:text-slate-600 focus:outline-none focus:border-cyan-500/50 transition"
              >
                <option value="">
                  {selectedSeverities.length > 0
                    ? `已选 ${selectedSeverities.length} 项`
                    : '全部'}
                </option>
                {severityOptions
                  .filter((o) => !selectedSeverities.includes(o.value))
                  .map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
              </select>
              {selectedSeverities.length > 0 && (
                <div className="flex gap-1 mt-1 flex-wrap">
                  {selectedSeverities.map((sev) => {
                    const opt = severityOptions.find((o) => o.value === sev);
                    return (
                      <button
                        key={sev}
                        onClick={() => setSelectedSeverities(selectedSeverities.filter((s) => s !== sev))}
                        className="text-[10px] text-slate-400 dark:text-slate-500 bg-slate-200/60 dark:bg-slate-800/60 rounded px-1.5 py-0.5 hover:text-slate-700 dark:hover:text-slate-200 transition flex items-center gap-0.5"
                      >
                        {opt?.label}
                        <svg className="w-2 h-2" viewBox="0 0 20 20" fill="currentColor">
                          <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                        </svg>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Status select */}
          <div>
            <label className="text-[11px] text-slate-400 dark:text-slate-500 mb-1.5 block">状态</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-[12px] text-slate-300 dark:text-slate-600 focus:outline-none focus:border-cyan-500/50 transition"
            >
              {statusOptions.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          {/* Host input */}
          <div>
            <label className="text-[11px] text-slate-400 dark:text-slate-500 mb-1.5 block">主机</label>
            <input
              type="text"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              placeholder="主机名..."
              className="w-full bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-[12px] text-slate-300 dark:text-slate-600 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 transition"
            />
          </div>

          {/* Time range */}
          <div>
            <label className="text-[11px] text-slate-400 dark:text-slate-500 mb-1.5 block">时间范围</label>
            <select
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value)}
              className="w-full bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-[12px] text-slate-300 dark:text-slate-600 focus:outline-none focus:border-cyan-500/50 transition"
            >
              {timeRangeOptions.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          {/* Keyword search */}
          <div>
            <label className="text-[11px] text-slate-400 dark:text-slate-500 mb-1.5 block">关键字</label>
            <div className="relative">
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-300 dark:text-slate-600" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2 9a7 7 0 1112.452 4.391l3.328 3.329a.75.75 0 11-1.06 1.06l-3.329-3.328A7 7 0 012 9z" clipRule="evenodd" />
              </svg>
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="主机/触发器..."
                className="w-full bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg pl-9 pr-3 py-2 text-[12px] text-slate-300 dark:text-slate-600 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 transition"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl px-4 py-3 text-rose-600 dark:text-rose-300 text-[13px] animate-rise">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl overflow-hidden animate-rise" style={{ animationDelay: '0.05s' }}>
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-[11px] text-slate-400 dark:text-slate-500 uppercase tracking-wider border-b border-slate-200/60 dark:border-slate-800/60">
              <th className="px-4 py-3 text-left w-10">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleSelectAll}
                  className="accent-cyan-500"
                />
              </th>
              <th className="px-4 py-3 text-left">严重度</th>
              <th className="px-4 py-3 text-left">站点</th>
              <th className="px-4 py-3 text-left">主机</th>
              <th className="px-4 py-3 text-left">触发器</th>
              <th className="px-4 py-3 text-left">持续</th>
              <th className="px-4 py-3 text-left">事件时间</th>
              <th className="px-4 py-3 text-left">入库时间</th>
              <th className="px-4 py-3 text-left">状态</th>
              <th className="px-4 py-3 text-center w-20">操作</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-b border-slate-200/40 dark:border-slate-800/40">
                  {Array.from({ length: 10 }).map((_, j) => (
                    <td key={j} className="px-4 py-3">
                      <div className="h-3 bg-slate-200/60 dark:bg-slate-800/60 rounded animate-pulse w-full" />
                    </td>
                  ))}
                </tr>
              ))
            ) : alerts.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-16 text-center">
                  <div className="flex flex-col items-center">
                    <div className="w-12 h-12 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 flex items-center justify-center mb-3">
                      <svg className="w-5 h-5 text-slate-400 dark:text-slate-500" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M10 1.944A11.954 11.954 0 012.166 5C2.056 5.649 2 6.319 2 7c0 5.225 3.34 9.67 8 11.317C14.66 16.67 18 12.225 18 7c0-.682-.057-1.35-.166-2.001A11.954 11.954 0 0110 1.944z" clipRule="evenodd" />
                      </svg>
                    </div>
                    <p className="text-slate-400 dark:text-slate-500 text-[13px]">暂无法警数据</p>
                    <p className="text-slate-300 dark:text-slate-600 text-[11px] mt-0.5">调整筛选条件或等待新告警产生</p>
                  </div>
                </td>
              </tr>
            ) : (
              alerts.map((alert, i) => (
                <tr
                  key={alert.alert_id}
                  className="border-b border-slate-200/40 dark:border-slate-800/40 hover:bg-slate-200/20 dark:hover:bg-slate-800/20 transition group animate-rise"
                  style={{ animationDelay: `${i * 0.02}s` }}
                >
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(alert.alert_id)}
                      onChange={() => toggleSelect(alert.alert_id)}
                      className="accent-cyan-500"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <SeverityBadge severity={alert.severity} label={alert.severity_label} />
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-slate-300 dark:text-slate-600">{alert.site_name}</span>
                  </td>
                  <td className="px-4 py-3">
                    <div>
                      <span className="text-slate-700 dark:text-slate-200 font-medium">{alert.host ?? '—'}</span>
                      {alert.host_ip && (
                        <span className="block text-[11px] text-slate-400 dark:text-slate-500">{alert.host_ip}</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 max-w-[280px]">
                    <button
                      onClick={() => navigate(`/alerts/${encodeURIComponent(alert.alert_id)}`)}
                      className="text-slate-300 dark:text-slate-600 hover:text-cyan-600 dark:text-cyan-300 transition text-left truncate block w-full"
                      title={alert.message ?? ''}
                    >
                      {alert.message ?? '—'}
                    </button>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-400 dark:text-slate-500 text-[12px]">
                    {formatDuration(alert.duration_seconds)}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-400 dark:text-slate-500 text-[12px]">
                    {formatTimestamp(alert.first_seen_at)}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-400 dark:text-slate-500 text-[12px]">
                    {formatTimestamp(alert.last_seen_at)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={alert.status} />
                  </td>
                  <td className="px-4 py-3 text-center">
                    <div className="flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100 transition">
                      <button
                        onClick={() => setSingleAckAlert(alert)}
                        className="text-slate-400 dark:text-slate-500 hover:text-sky-400 text-[12px] transition"
                        title="确认"
                      >
                        <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                        </svg>
                      </button>
                      <button
                        onClick={() => navigate(`/alerts/${encodeURIComponent(alert.alert_id)}`)}
                        className="text-slate-400 dark:text-slate-500 hover:text-slate-300 dark:hover:text-slate-600 text-[12px] transition"
                        title="详情"
                      >
                        <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                          <path d="M6 10a3 3 0 116 0 3 3 0 01-6 0z" />
                          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm.75-11.25a.75.75 0 00-1.5 0v.01a.75.75 0 001.5 0V6.75zm-.75 2.5a.75.75 0 00-1.5 0v4.5a.75.75 0 001.5 0v-4.5z" clipRule="evenodd" />
                        </svg>
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Pagination */}
        {!loading && alerts.length > 0 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-slate-200/60 dark:border-slate-800/60 text-[12px] text-slate-400 dark:text-slate-500">
            <span>
              显示 {(page - 1) * PAGE_SIZE + 1}-{Math.min(page * PAGE_SIZE, total)} 条，共 {total} 条
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="px-2.5 py-1 rounded text-slate-300 dark:text-slate-600 hover:text-slate-300 dark:hover:text-slate-600 transition disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <svg className="w-3 h-3" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z" clipRule="evenodd" />
                </svg>
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  className={`px-2.5 py-1 rounded transition ${
                    p === page
                      ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 font-mono'
                      : 'text-slate-300 dark:text-slate-600 hover:text-slate-300 dark:hover:text-slate-600'
                  }`}
                >
                  {p}
                </button>
              ))}
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="px-2.5 py-1 rounded text-slate-300 dark:text-slate-600 hover:text-slate-300 dark:hover:text-slate-600 transition disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <svg className="w-3 h-3" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" />
                </svg>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Ack Dialogs */}
      {ackAlerts && (
        <AckDialog
          alerts={ackAlerts}
          onClose={() => setAckAlerts(null)}
          onSuccess={handleAckSuccess}
        />
      )}
      {singleAckAlert && (
        <SingleAckDialog
          alert={singleAckAlert}
          onClose={() => setSingleAckAlert(null)}
          onSuccess={handleAckSuccess}
        />
      )}
    </div>
  );
}

export default Alerts;
