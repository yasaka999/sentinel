import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import type { AlertDetail as AlertDetailType, AlertStatusHistoryItem } from '../types/alert';
import type { Severity } from '../types/alert';
import { getAlertDetail, ackAlert, updateAlertNote } from '../api/alerts';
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

function formatDelaySeconds(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}分${seconds % 60}秒`;
  return `${Math.floor(seconds / 3600)}小时`;
}

function formatTimestamp(dateStr: string): string {
  const d = new Date(dateStr);
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatTime(dateStr: string): string {
  const d = new Date(dateStr);
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/* ── Status Badge ────────────────────────────────────────── */

function StatusBadge({ status }: { status: 'problem' | 'ack' | 'recovered' }) {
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

/* ── Ack Dialog ──────────────────────────────────────────── */

function AckDialog({
  alertId,
  onClose,
  onSuccess,
}: {
  alertId: string;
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
      await ackAlert(alertId, ackUser.trim(), note.trim() || undefined);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : '确认失败');
    } finally {
      setLoading(false);
    }
  }, [ackUser, note, alertId, onSuccess]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-white dark:bg-[#0b1222] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-2xl p-6 w-[420px] animate-rise shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-slate-800 dark:text-slate-100 text-section mb-1">确认告警</h2>
        <p className="text-slate-400 dark:text-slate-500 text-[11px] mb-5">确认后告警状态将变为"已确认"</p>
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

/* ── Timeline Entry ──────────────────────────────────────── */

function TimelineEntry({ item, isLast }: { item: AlertStatusHistoryItem; isLast: boolean }) {
  const isSiteImport = item.source === 'site_import';
  const isProblem = item.new_status === 'problem';
  const isRecovered = item.new_status === 'recovered';
  const isAck =
    item.source === 'center_ack' ||
    (item.old_status === 'problem' && item.new_status === 'ack');

  let iconColor = 'rose';
  let label = '状态变更';
  let bgClass = 'bg-rose-500/15';
  let borderClass = 'border-rose-500/40';
  let textClass = 'text-rose-400';
  let iconPath = 'M11.983 1.907a.75.75 0 00-1.292-.657l-8.5 9.5A.75.75 0 002.75 12h6.572l-1.305 6.093a.75.75 0 001.292.657l8.5-9.5A.75.75 0 0017.25 8h-6.572l1.305-6.093z';

  if (isSiteImport && isProblem) {
    iconColor = 'rose';
    label = '告警产生';
    bgClass = 'bg-rose-500/15';
    borderClass = 'border-rose-500/40';
    textClass = 'text-rose-400';
    iconPath = 'M11.983 1.907a.75.75 0 00-1.292-.657l-8.5 9.5A.75.75 0 002.75 12h6.572l-1.305 6.093a.75.75 0 001.292.657l8.5-9.5A.75.75 0 0017.25 8h-6.572l1.305-6.093z';
  } else if (isSiteImport && isRecovered) {
    iconColor = 'emerald';
    label = '告警恢复';
    bgClass = 'bg-emerald-500/15';
    borderClass = 'border-emerald-500/40';
    textClass = 'text-emerald-400';
    iconPath = 'M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z';
  } else if (isAck) {
    iconColor = 'sky';
    label = item.old_status === 'problem' && item.new_status === 'ack' ? '值班人员确认' : '中心确认';
    bgClass = 'bg-sky-500/15';
    borderClass = 'border-sky-500/40';
    textClass = 'text-sky-400';
    iconPath = 'M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z';
  }

  // Suppress unused var
  void iconColor;

  return (
    <div className={`flex gap-4 ${isLast ? '' : 'pb-6'} relative`}>
      {!isLast && (
        <div className="absolute left-[15px] top-10 bottom-0 w-px bg-slate-100 dark:bg-slate-800" />
      )}
      <div className={`w-8 h-8 rounded-full ${bgClass} border ${borderClass} flex items-center justify-center shrink-0 z-10`}>
        <svg className={`w-3 h-3 ${textClass}`} viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d={iconPath} clipRule="evenodd" />
        </svg>
      </div>
      <div className="flex-1 pt-1">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-slate-700 dark:text-slate-200 font-medium text-[13px]">{label}</span>
          <span className="text-[11px] text-slate-400 dark:text-slate-500 font-mono">{formatTime(item.changed_at)}</span>
        </div>
        {item.source === 'site_import' && (
          <p className="text-slate-400 dark:text-slate-500 text-[12px]">
            {isProblem ? '站点系统检测到告警条件满足' : '站点系统检测到告警已恢复'}
          </p>
        )}
        {item.source === 'center_ack' && (
          <p className="text-slate-400 dark:text-slate-500 text-[12px]">
            告警已由中心标记为已确认
          </p>
        )}
      </div>
    </div>
  );
}

/* ── JSON Viewer ─────────────────────────────────────────── */

function JsonView({ data }: { data: Record<string, unknown> }) {
  const json = JSON.stringify(data, null, 2);

  const highlight = (line: string): string => {
    // Key-value pairs
    const keyMatch = line.match(/^(\s*)"([^"]+)"(\s*):/);
    if (keyMatch) {
      const key = keyMatch[2];
      const rest = line.slice(keyMatch[0].length);
      // String value
      const strMatch = rest.match(/^\s*"(.*)"$/);
      if (strMatch) {
        return `${keyMatch[1] ?? ''}<span class="text-cyan-600 dark:text-cyan-300">"${key}"</span>${keyMatch[3] ?? ''}: <span class="text-emerald-600 dark:text-emerald-300">"${strMatch[1]}"</span>`;
      }
      // Number value
      const numMatch = rest.match(/^\s*(\d+\.?\d*)$/);
      if (numMatch) {
        return `${keyMatch[1] ?? ''}<span class="text-cyan-600 dark:text-cyan-300">"${key}"</span>${keyMatch[3] ?? ''}: <span class="text-amber-600 dark:text-amber-300">${numMatch[1]}</span>`;
      }
      // Boolean/null
      const boolMatch = rest.match(/^\s*(true|false|null)$/);
      if (boolMatch) {
        return `${keyMatch[1] ?? ''}<span class="text-cyan-600 dark:text-cyan-300">"${key}"</span>${keyMatch[3] ?? ''}: <span class="text-violet-600 dark:text-violet-300">${boolMatch[1]}</span>`;
      }
      return `${keyMatch[1] ?? ''}<span class="text-cyan-600 dark:text-cyan-300">"${key}"</span>${keyMatch[3] ?? ''}:${rest}`;
    }
    return line;
  };

  return (
    <pre className="bg-[#070d1c] rounded-xl p-4 text-[12px] overflow-x-auto border border-slate-200/60 dark:border-slate-800/60 font-mono leading-relaxed">
      {json.split('\n').map((line, i) => (
        <div key={i} dangerouslySetInnerHTML={{ __html: highlight(line) || line }} />
      ))}
    </pre>
  );
}

/* ── Main AlertDetail Page ───────────────────────────────── */

function AlertDetail() {
  const { alertId } = useParams<{ alertId: string }>();
  const navigate = useNavigate();
  const decodedId = alertId ? decodeURIComponent(alertId) : '';

  const [alert, setAlert] = useState<AlertDetailType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAckDialog, setShowAckDialog] = useState(false);
  const [editingNote, setEditingNote] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  const fetchAlert = useCallback(async () => {
    if (!decodedId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getAlertDetail(decodedId);
      setAlert(data);
      setNoteText(data.center_note ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载告警详情失败');
    } finally {
      setLoading(false);
    }
  }, [decodedId]);

  useEffect(() => {
    fetchAlert();
  }, [fetchAlert]);

  const handleAckSuccess = useCallback(() => {
    setShowAckDialog(false);
    fetchAlert();
  }, [fetchAlert]);

  const handleSaveNote = useCallback(async () => {
    if (!decodedId) return;
    setSavingNote(true);
    try {
      await updateAlertNote(decodedId, noteText);
      setEditingNote(false);
      fetchAlert();
    } catch {
      // silently fail
    } finally {
      setSavingNote(false);
    }
  }, [decodedId, noteText, fetchAlert]);

  const handleCopyJson = useCallback(() => {
    if (!alert) return;
    navigator.clipboard.writeText(JSON.stringify(alert, null, 2)).catch(() => {
      /* noop */
    });
  }, [alert]);

  // Compute sync delay
  const getSyncDelay = useCallback(() => {
    if (!alert) return null;
    const firstSeen = new Date(alert.first_seen_at).getTime();
    const lastSeen = new Date(alert.last_seen_at).getTime();
    const delaySec = Math.round((lastSeen - firstSeen) / 1000);
    return delaySec >= 0 ? delaySec : null;
  }, [alert]);

  // Sort history chronologically (oldest first)
  const history = useMemo(() => {
    if (!alert) return [];
    return [...alert.status_history].sort(
      (a, b) => new Date(a.changed_at).getTime() - new Date(b.changed_at).getTime(),
    );
  }, [alert]);

  // JSON payload (exclude non-raw fields)
  const rawPayload = useMemo(() => {
    if (!alert) return {};
    const { status_history, related_alerts, ...rest } = alert;
    void status_history;
    void related_alerts;
    return rest;
  }, [alert]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="flex items-center gap-3 text-slate-400 dark:text-slate-500">
          <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <span className="text-[13px]">加载告警详情...</span>
        </div>
      </div>
    );
  }

  if (error || !alert) {
    return (
      <div className="flex flex-col items-center justify-center py-20 animate-rise">
        <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl px-5 py-4 text-rose-600 dark:text-rose-300 text-[13px] max-w-md">
          {error ?? '未找到告警'}
        </div>
        <button
          onClick={() => navigate('/alerts')}
          className="mt-4 text-cyan-400 hover:text-cyan-600 dark:text-cyan-300 text-[12px] transition"
        >
          返回告警列表
        </button>
      </div>
    );
  }

  const syncDelay = getSyncDelay();

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between animate-rise">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/alerts')}
            className="w-9 h-9 rounded-lg bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 flex items-center justify-center text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 transition"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M7.793 2.232a.75.75 0 01-.025 1.06L3.622 7.25h10.003a5.375 5.375 0 010 10.75H10.75a.75.75 0 010-1.5h2.875a3.875 3.875 0 000-7.75H3.622l4.146 3.957a.75.75 0 01-1.036 1.085l-5.5-5.25a.75.75 0 010-1.085l5.5-5.25a.75.75 0 011.06.025z" clipRule="evenodd" />
            </svg>
          </button>
          <div>
            <div className="flex items-center gap-2 mb-1">
              <SeverityBadge severity={alert.severity as Severity} label={alert.severity_label} />
              <span className="text-slate-400 dark:text-slate-500 text-[12px]">{alert.site_name}</span>
              <StatusBadge status={alert.status} />
            </div>
            <h1 className="text-slate-800 dark:text-slate-100 text-[18px] font-semibold">{alert.message ?? '未命名告警'}</h1>
            <p className="text-slate-400 dark:text-slate-500 text-[12px] mt-0.5">
              告警 ID: <span className="font-mono">{alert.alert_id}</span> · 来源系统: {alert.source_system}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button className="px-3.5 py-2 rounded-lg bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 text-[12px] transition flex items-center gap-2">
            <svg className="w-3 h-3" viewBox="0 0 20 20" fill="currentColor">
              <path d="M13 4.5a2.5 2.5 0 11.702 1.737L6.97 9.604a2.51 2.51 0 010 .794l6.733 3.365a2.5 2.5 0 11-.671 1.341L6.299 11.74a2.5 2.5 0 110-3.48l6.733-3.365A2.5 2.5 0 0113 4.5z" />
            </svg>
            分享
          </button>
          <button
            onClick={() => setShowAckDialog(true)}
            className="px-3.5 py-2 rounded-lg bg-sky-500/15 border border-sky-500/30 hover:bg-sky-500/25 text-sky-600 dark:text-sky-300 text-[12px] font-medium transition flex items-center gap-2"
          >
            <svg className="w-3 h-3" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
            </svg>
            确认告警
          </button>
        </div>
      </div>

      {/* Grid layout */}
      <div className="grid grid-cols-12 gap-5">
        {/* Left Column */}
        <div className="col-span-8 space-y-5">
          {/* Event Timeline */}
          <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-6 animate-rise" style={{ animationDelay: '0.05s' }}>
            <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[15px] mb-5 flex items-center gap-2">
              <svg className="w-3.5 h-3.5 text-cyan-400" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M3 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z" clipRule="evenodd" />
              </svg>
              事件时间线
            </h2>
            <div className="space-y-0 relative">
              {history.length === 0 ? (
                <p className="text-slate-400 dark:text-slate-500 text-[12px] py-4">暂无事件记录</p>
              ) : (
                history.map((item, i) => (
                  <TimelineEntry
                    key={item.id}
                    item={item}
                    isLast={i === history.length - 1}
                  />
                ))
              )}
              {/* Waiting state for active alerts */}
              {alert.status === 'problem' && (
                <div className={`flex gap-4 ${history.length > 0 ? '' : ''} relative`}>
                  <div className="w-8 h-8 rounded-full bg-slate-700/40 border border-slate-600/40 flex items-center justify-center shrink-0 z-10">
                    <svg className="w-3 h-3 text-slate-400 dark:text-slate-500" viewBox="0 0 20 20" fill="currentColor">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm.75-10.75a.75.75 0 00-1.5 0v3.5a.75.75 0 001.5 0v-3.5z" clipRule="evenodd" />
                    </svg>
                  </div>
                  <div className="flex-1 pt-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-slate-400 dark:text-slate-500 font-medium text-[13px]">等待恢复</span>
                      <span className="text-[11px] text-slate-400 dark:text-slate-500 font-mono">已持续 {formatDuration(alert.duration_seconds)}</span>
                    </div>
                    <p className="text-slate-400 dark:text-slate-500 text-[12px]">尚未收到恢复信号，告警仍在排查处理中。</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Host Context */}
          {alert.host && (
            <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-6 animate-rise" style={{ animationDelay: '0.1s' }}>
              <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[15px] mb-4 flex items-center gap-2">
                <svg className="w-3.5 h-3.5 text-cyan-400" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M2 5a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 01-2 2H4a2 2 0 01-2-2V5zm14 1a1 1 0 11-2 0 1 1 0 012 0zM2 13a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 01-2 2H4a2 2 0 01-2-2v-2zm14 1a1 1 0 11-2 0 1 1 0 012 0z" clipRule="evenodd" />
                </svg>
                主机上下文 · {alert.host}
                {alert.host_ip && <span className="text-slate-400 dark:text-slate-500 font-normal ml-1.5 text-[13px]">{alert.host_ip}</span>}
              </h2>
              {alert.related_alerts.length > 0 ? (
                <>
                  <div className="text-[12px] text-slate-400 dark:text-slate-500 mb-2">相关告警</div>
                  <table className="w-full text-[12px]">
                    <thead>
                      <tr className="text-[10px] text-slate-400 dark:text-slate-500 uppercase tracking-wider border-b border-slate-200/60 dark:border-slate-800/60">
                        <th className="px-3 py-2 text-left">严重度</th>
                        <th className="px-3 py-2 text-left">触发器</th>
                        <th className="px-3 py-2 text-left">状态</th>
                        <th className="px-3 py-2 text-left">持续</th>
                      </tr>
                    </thead>
                    <tbody>
                      {alert.related_alerts.map((ra) => (
                        <tr key={ra.alert_id} className="border-b border-slate-200/40 dark:border-slate-800/40">
                          <td className="px-3 py-2">
                            <SeverityBadge severity={ra.severity as Severity} label={ra.severity_label} />
                          </td>
                          <td className="px-3 py-2 text-slate-300 dark:text-slate-600">{ra.message ?? '—'}</td>
                          <td className="px-3 py-2">
                            <StatusBadge status={ra.status} />
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-400 dark:text-slate-500">{formatDuration(ra.duration_seconds)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              ) : (
                <p className="text-slate-400 dark:text-slate-500 text-[12px]">暂无相关告警</p>
              )}
            </div>
          )}

          {/* Raw Payload */}
          <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-6 animate-rise" style={{ animationDelay: '0.15s' }}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[15px] flex items-center gap-2">
                <svg className="w-3.5 h-3.5 text-cyan-400" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M12.316 3.051a1 1 0 01.633 1.265l-4 12a1 1 0 11-1.898-.632l4-12a1 1 0 011.265-.633zM5.707 6.293a1 1 0 010 1.414L3.414 10l2.293 2.293a1 1 0 11-1.414 1.414l-3-3a1 1 0 010-1.414l3-3a1 1 0 011.414 0zm8.586 0a1 1 0 011.414 0l3 3a1 1 0 010 1.414l-3 3a1 1 0 11-1.414-1.414L16.586 10l-2.293-2.293a1 1 0 010-1.414z" clipRule="evenodd" />
                </svg>
                原始告警载荷
              </h2>
              <button
                onClick={handleCopyJson}
                className="text-[11px] text-slate-400 dark:text-slate-500 hover:text-cyan-400 transition flex items-center gap-1"
              >
                <svg className="w-3 h-3" viewBox="0 0 20 20" fill="currentColor">
                  <path d="M7 3.5A1.5 1.5 0 018.5 2h3.879a1.5 1.5 0 011.06.44l3.122 3.12A1.5 1.5 0 0117 6.622V12.5a1.5 1.5 0 01-1.5 1.5h-1v-3.379a3 3 0 00-.879-2.121L10.5 5.379A3 3 0 008.379 4.5H7v-1zm0 3v-.379a1.5 1.5 0 00-.379.094L3.5 7.879A1.5 1.5 0 003 9v5.5A1.5 1.5 0 004.5 16h5a1.5 1.5 0 001.5-1.5V9a1.5 1.5 0 00-1.5-1.5H7z" />
                </svg>
                复制 JSON
              </button>
            </div>
            <JsonView data={rawPayload} />
          </div>
        </div>

        {/* Right Column */}
        <div className="col-span-4 space-y-5">
          {/* Alert Attributes */}
          <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-rise" style={{ animationDelay: '0.05s' }}>
            <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[14px] mb-4">告警属性</h2>
            <dl className="space-y-3 text-[12px]">
              <div className="flex justify-between">
                <dt className="text-slate-400 dark:text-slate-500">来源系统</dt>
                <dd className="text-slate-300 dark:text-slate-600">{alert.source_system}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-400 dark:text-slate-500">触发器 ID</dt>
                <dd className="text-slate-300 dark:text-slate-600 font-mono">{alert.source_eventid}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-400 dark:text-slate-500">严重程度</dt>
                <dd>
                  <SeverityBadge severity={alert.severity as Severity} label={alert.severity_label} />
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-400 dark:text-slate-500">事件时间</dt>
                <dd className="text-slate-300 dark:text-slate-600 font-mono">{formatTimestamp(alert.first_seen_at)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-400 dark:text-slate-500">入库时间</dt>
                <dd className="text-slate-300 dark:text-slate-600 font-mono">{formatTimestamp(alert.last_seen_at)}</dd>
              </div>
              {syncDelay !== null && (
                <div className="flex justify-between">
                  <dt className="text-slate-400 dark:text-slate-500">同步延迟</dt>
                  <dd className={syncDelay > 60 ? 'text-rose-600 dark:text-rose-300 font-mono' : 'text-amber-600 dark:text-amber-300 font-mono'}>
                    {formatDelaySeconds(syncDelay)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-slate-400 dark:text-slate-500">持续时间</dt>
                <dd className="text-rose-600 dark:text-rose-300 font-mono">{formatDuration(alert.duration_seconds)}</dd>
              </div>
              {alert.item_key && (
                <div className="flex justify-between">
                  <dt className="text-slate-400 dark:text-slate-500">Item Key</dt>
                  <dd className="text-slate-300 dark:text-slate-600 font-mono text-[11px] truncate max-w-[180px]" title={alert.item_key}>
                    {alert.item_key}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          {/* Actions */}
          <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-rise" style={{ animationDelay: '0.1s' }}>
            <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[14px] mb-4">处理动作</h2>
            <div className="space-y-2">
              <button
                onClick={() => setShowAckDialog(true)}
                className="w-full px-4 py-2.5 rounded-lg bg-sky-500/15 border border-sky-500/30 hover:bg-sky-500/25 text-sky-600 dark:text-sky-300 text-[13px] font-medium transition flex items-center justify-center gap-2"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                </svg>
                确认此告警
              </button>
              {alert.center_note && !editingNote && (
                <div className="bg-slate-200/40 dark:bg-slate-800/40 rounded-lg p-3 border border-slate-300/40 dark:border-slate-700/40 mt-3">
                  <p className="text-slate-300 dark:text-slate-600 text-[12px]">{alert.center_note}</p>
                  {alert.center_ack_user && (
                    <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-1.5">— {alert.center_ack_user}</div>
                  )}
                  <button
                    onClick={() => {
                      setNoteText(alert.center_note ?? '');
                      setEditingNote(true);
                    }}
                    className="text-[10px] text-cyan-400 hover:text-cyan-600 dark:text-cyan-300 mt-2 transition"
                  >
                    编辑备注
                  </button>
                </div>
              )}
              {editingNote && (
                <div className="mt-3 space-y-2">
                  <textarea
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="处理备注..."
                    rows={4}
                    className="w-full bg-slate-50 dark:bg-[#060b18] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-lg px-3 py-2.5 text-[13px] text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition resize-none"
                    autoFocus
                  />
                  <div className="flex gap-2 justify-end">
                    <button
                      onClick={() => setEditingNote(false)}
                      className="px-3 py-1.5 rounded-lg text-[11px] text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition"
                    >
                      取消
                    </button>
                    <button
                      onClick={handleSaveNote}
                      disabled={savingNote}
                      className="px-3 py-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-300 text-[11px] font-medium transition disabled:opacity-40"
                    >
                      {savingNote ? '保存中...' : '保存'}
                    </button>
                  </div>
                </div>
              )}
              {!alert.center_note && !editingNote && (
                <button
                  onClick={() => setEditingNote(true)}
                  className="w-full px-4 py-2.5 rounded-lg bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 text-[13px] transition flex items-center justify-center gap-2 mt-2"
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                    <path d="M2.695 14.763l-1.262 3.154a.5.5 0 00.65.65l3.155-1.262a4 4 0 001.343-.885L17.5 5.5a2.121 2.121 0 00-3-3L3.58 13.42a4 4 0 00-.885 1.343z" />
                  </svg>
                  添加备注
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Ack Dialog */}
      {showAckDialog && (
        <AckDialog
          alertId={decodedId}
          onClose={() => setShowAckDialog(false)}
          onSuccess={handleAckSuccess}
        />
      )}
    </div>
  );
}

export default AlertDetail;
