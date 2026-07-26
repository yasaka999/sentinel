import { useState, useEffect, useCallback, useMemo } from 'react';
import type {
  SyncOverview,
  SyncTimelineResponse,
  SyncStatus,
} from '../types/sync';
import { getSyncOverview, getSyncTimeline } from '../api/sync';

/* ── Status Config ────────────────────────────────────────── */

interface StatusStyle {
  dot: string;
  text: string;
  bg: string;
  border: string;
  label: string;
}

const statusConfig: Record<SyncStatus, StatusStyle> = {
  ok: {
    dot: 'bg-emerald-400',
    text: 'text-emerald-600 dark:text-emerald-300',
    bg: 'bg-emerald-500/10',
    border: 'border-emerald-500/20',
    label: '正常',
  },
  warning: {
    dot: 'bg-amber-400',
    text: 'text-amber-600 dark:text-amber-300',
    bg: 'bg-amber-500/10',
    border: 'border-amber-500/20',
    label: '延迟',
  },
  critical: {
    dot: 'bg-rose-400',
    text: 'text-rose-600 dark:text-rose-300',
    bg: 'bg-rose-500/10',
    border: 'border-rose-500/20',
    label: '异常',
  },
  lost: {
    dot: 'bg-rose-400',
    text: 'text-rose-600 dark:text-rose-300',
    bg: 'bg-rose-500/10',
    border: 'border-rose-500/20',
    label: '失联',
  },
};

/* ── Utility Functions ────────────────────────────────────── */

function formatNumber(n: number): string {
  return n.toLocaleString('en-US');
}

function getDelayColor(minutes: number | null, label: string): string {
  if (label === '失联' || minutes === null) return 'text-rose-600 dark:text-rose-300';
  if (minutes > 120) return 'text-rose-600 dark:text-rose-300';
  if (minutes > 10) return 'text-amber-600 dark:text-amber-300';
  return 'text-slate-300 dark:text-slate-600';
}



/* ── Region & Status Filter Options ──────────────────────── */

const statusFilterOptions: { value: SyncStatus | ''; label: string }[] = [
  { value: '', label: '全部状态' },
  { value: 'ok', label: '正常' },
  { value: 'warning', label: '延迟' },
  { value: 'critical', label: '异常' },
  { value: 'lost', label: '失联' },
];

/* ── KPI Card Icons (inline SVG) ─────────────────────────── */

function PackageIcon() {
  return (
    <svg className="w-4 h-4 text-cyan-400" viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M10 1.636L2.628 4.002a.5.5 0 00-.348.472V9.27a9.5 9.5 0 002.649 6.662l4.365 3.97a1 1 0 001.412 0l4.366-3.97a9.5 9.5 0 002.648-6.663V4.474a.5.5 0 00-.348-.472L10 1.636zM10 4.11l5 1.612v3.547a7.5 7.5 0 01-2.096 5.268L10 17.157l-2.904-2.62a7.5 7.5 0 01-2.096-5.268V5.722l5-1.612z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function ExclamationIcon() {
  return (
    <svg className="w-4 h-4 text-rose-400" viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-5a.75.75 0 01.75.75v4.5a.75.75 0 01-1.5 0v-4.5A.75.75 0 0110 5zm0 10a1 1 0 100-2 1 1 0 000 2z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg className="w-4 h-4 text-amber-400" viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M10 18a8 8 0 100-16 8 8 0 000 16zm.75-13a.75.75 0 00-1.5 0v5c0 .414.336.75.75.75h4a.75.75 0 000-1.5h-3.25V5z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg className="w-4 h-4 text-emerald-400" viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function ServerIcon({ className }: { className: string }) {
  return (
    <svg className={`w-3 h-3 ${className}`} viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M2 5a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 01-2 2H4a2 2 0 01-2-2V5zm14 1a1 1 0 11-2 0 1 1 0 012 0zM2 13a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 01-2 2H4a2 2 0 01-2-2v-2zm14 1a1 1 0 11-2 0 1 1 0 012 0z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function CircleCheckSmall() {
  return (
    <svg className="w-2.5 h-2.5 text-emerald-400" viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function CircleXSmall() {
  return (
    <svg className="w-2.5 h-2.5 text-rose-400" viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.28 7.22a.75.75 0 00-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 101.06 1.06L10 11.06l1.72 1.72a.75.75 0 101.06-1.06L11.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L10 8.94 8.28 7.22z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg className="w-3.5 h-3.5 text-cyan-400" viewBox="0 0 20 20" fill="currentColor">
      <path d="M15.5 2A1.5 1.5 0 0014 3.5v13a1.5 1.5 0 001.5 1.5h1a1.5 1.5 0 001.5-1.5v-13A1.5 1.5 0 0016.5 2h-1zM9.5 6A1.5 1.5 0 008 7.5v9A1.5 1.5 0 009.5 18h1a1.5 1.5 0 001.5-1.5v-9A1.5 1.5 0 0010.5 6h-1zM3.5 10A1.5 1.5 0 002 11.5v5A1.5 1.5 0 003.5 18h1A1.5 1.5 0 006 16.5v-5A1.5 1.5 0 004.5 10h-1z" />
    </svg>
  );
}

/* ── Main Component ───────────────────────────────────────── */

function Sync() {
  // Data state
  const [overview, setOverview] = useState<SyncOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Timeline state
  const [selectedSiteId, setSelectedSiteId] = useState<string>('');
  const [timeline, setTimeline] = useState<SyncTimelineResponse | null>(null);
  const [timelineLoading, setTimelineLoading] = useState(false);

  // Filter state
  const [regionFilter, setRegionFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<SyncStatus | ''>('');

  // Fetch overview
  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getSyncOverview();
      setOverview(data);
      // Set default selected site to first site
      const firstSite = data.site_statuses[0];
      if (firstSite && !selectedSiteId) {
        setSelectedSiteId(firstSite.site_id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载同步概览失败');
    } finally {
      setLoading(false);
    }
  }, [selectedSiteId]);

  useEffect(() => {
    fetchOverview();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch timeline when site changes
  const fetchTimeline = useCallback(async (siteId: string) => {
    if (!siteId) return;
    setTimelineLoading(true);
    try {
      const data = await getSyncTimeline(siteId);
      setTimeline(data);
    } catch {
      setTimeline(null);
    } finally {
      setTimelineLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedSiteId) {
      fetchTimeline(selectedSiteId);
    }
  }, [selectedSiteId, fetchTimeline]);

  // Derived data
  const regions = useMemo(() => {
    if (!overview) return [];
    const regionSet = new Set<string>();
    overview.site_statuses.forEach((s) => {
      if (s.region) regionSet.add(s.region);
    });
    return Array.from(regionSet).sort();
  }, [overview]);

  const filteredSites = useMemo(() => {
    if (!overview) return [];
    return overview.site_statuses.filter((site) => {
      if (regionFilter && site.region !== regionFilter) return false;
      if (statusFilter && site.status !== statusFilter) return false;
      return true;
    });
  }, [overview, regionFilter, statusFilter]);

  const selectedSiteName = useMemo(() => {
    if (!overview || !selectedSiteId) return '';
    const site = overview.site_statuses.find((s) => s.site_id === selectedSiteId);
    return site?.site_name ?? '';
  }, [overview, selectedSiteId]);

  // Timeline chart derived data
  const maxPackageCount = useMemo(() => {
    if (!timeline) return 1;
    const max = Math.max(...timeline.points.map((p) => p.package_count), 1);
    return max;
  }, [timeline]);

  const handleRowClick = useCallback((siteId: string) => {
    setSelectedSiteId(siteId);
  }, []);

  // Gap-affected sites text
  const gapSitesText = useMemo(() => {
    if (!overview || overview.total_seq_gaps === 0) return '无断号站点';
    const gapSites = overview.site_statuses.filter((s) => s.seq_gap > 0);
    return gapSites
      .slice(0, 3)
      .map((s) => `${s.site_name.replace('机房', '')} ${s.seq_gap}`)
      .join(' · ');
  }, [overview]);

  if (loading && !overview) {
    return (
      <div className="space-y-5">
        {/* Skeleton header */}
        <div className="flex items-end justify-between animate-rise">
          <div>
            <div className="h-6 w-40 bg-slate-200/60 dark:bg-slate-800/60 rounded animate-pulse" />
            <div className="h-3 w-64 bg-slate-200/60 dark:bg-slate-800/60 rounded mt-2 animate-pulse" />
          </div>
          <div className="flex gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-7 w-20 bg-slate-200/60 dark:bg-slate-800/60 rounded-lg animate-pulse" />
            ))}
          </div>
        </div>
        {/* Skeleton KPI */}
        <div className="grid grid-cols-4 gap-4 animate-rise" style={{ animationDelay: '0.05s' }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-pulse"
            >
              <div className="h-3 w-20 bg-slate-200/60 dark:bg-slate-800/60 rounded mb-3" />
              <div className="h-8 w-24 bg-slate-200/60 dark:bg-slate-800/60 rounded mb-2" />
              <div className="h-3 w-32 bg-slate-200/60 dark:bg-slate-800/60 rounded" />
            </div>
          ))}
        </div>
        {/* Skeleton table */}
        <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-rise" style={{ animationDelay: '0.1s' }}>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex gap-4 py-3 border-b border-slate-200/40 dark:border-slate-800/40 last:border-0">
              {Array.from({ length: 8 }).map((_, j) => (
                <div key={j} className="h-3 bg-slate-200/60 dark:bg-slate-800/60 rounded animate-pulse flex-1" />
              ))}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl px-4 py-3 text-rose-600 dark:text-rose-300 text-[13px] animate-rise">
        {error}
      </div>
    );
  }

  if (!overview) return null;

  const isEmpty = overview.site_statuses.length === 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-end justify-between animate-rise">
        <div>
          <h1 className="text-slate-800 dark:text-slate-100 text-page-title">站点同步监控</h1>
          <p className="text-slate-400 dark:text-slate-500 text-[13px] mt-1">
            各站点离线包同步健康度 · 序列号连续性 · 数据延迟监控
          </p>
        </div>
        <div className="flex items-center gap-3 text-[12px]">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span className="text-emerald-600 dark:text-emerald-300">
              正常 <span className="font-mono">{overview.normal_sites}</span>
            </span>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-blink" />
            <span className="text-amber-600 dark:text-amber-300">
              延迟 <span className="font-mono">{overview.warning_sites}</span>
            </span>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/20">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-blink" />
            <span className="text-rose-600 dark:text-rose-300">
              失联 <span className="font-mono">{overview.lost_sites}</span>
            </span>
          </div>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-4 gap-4">
        {/* 今日已收包 */}
        <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-rise">
          <div className="flex items-center gap-2 text-slate-400 dark:text-slate-500 text-[12px] mb-2">
            <PackageIcon />
            今日已收包
          </div>
          <div className="font-mono text-3xl font-bold text-slate-800 dark:text-slate-100">
            {formatNumber(overview.today_total_packages)}
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-2">
            成功{' '}
            <span className="text-emerald-600 dark:text-emerald-300 font-mono">
              {formatNumber(overview.today_success_packages)}
            </span>
            {' · '}
            失败{' '}
            <span className="text-rose-600 dark:text-rose-300 font-mono">
              {formatNumber(overview.today_failed_packages)}
            </span>
          </div>
        </div>

        {/* 序列号断号 */}
        <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-rise" style={{ animationDelay: '0.05s' }}>
          <div className="flex items-center gap-2 text-slate-400 dark:text-slate-500 text-[12px] mb-2">
            <ExclamationIcon />
            序列号断号
          </div>
          <div className={`font-mono text-3xl font-bold ${overview.total_seq_gaps > 0 ? 'text-rose-600 dark:text-rose-300' : 'text-slate-800 dark:text-slate-100'}`}>
            {overview.total_seq_gaps}
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-2">{gapSitesText}</div>
        </div>

        {/* 最大同步延迟 */}
        <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-rise" style={{ animationDelay: '0.1s' }}>
          <div className="flex items-center gap-2 text-slate-400 dark:text-slate-500 text-[12px] mb-2">
            <ClockIcon />
            最大同步延迟
          </div>
          <div className="flex items-baseline gap-1">
            <span
              className={`font-mono text-3xl font-bold ${
                overview.max_delay_minutes !== null && overview.max_delay_minutes > 120
                  ? 'text-rose-600 dark:text-rose-300'
                  : overview.max_delay_minutes !== null && overview.max_delay_minutes > 10
                    ? 'text-amber-600 dark:text-amber-300'
                    : 'text-slate-800 dark:text-slate-100'
              }`}
            >
              {overview.max_delay_minutes !== null
                ? Math.round(overview.max_delay_minutes)
                : '—'}
            </span>
            <span className="text-[12px] text-slate-400 dark:text-slate-500">分钟</span>
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-2">
            {overview.max_delay_site ?? '—'} · 阈值 10 min
          </div>
        </div>

        {/* 导入成功率 */}
        <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-rise" style={{ animationDelay: '0.15s' }}>
          <div className="flex items-center gap-2 text-slate-400 dark:text-slate-500 text-[12px] mb-2">
            <CheckIcon />
            导入成功率
          </div>
          <div className="font-mono text-3xl font-bold text-emerald-600 dark:text-emerald-300">
            {overview.overall_success_rate.toFixed(1)}
            <span className="text-[14px]">%</span>
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-2">
            {formatNumber(overview.today_success_packages)} / {formatNumber(overview.today_total_packages)} 包
            {overview.today_failed_packages > 0 && (
              <> · {formatNumber(overview.today_failed_packages)} 包失败</>
            )}
          </div>
        </div>
      </div>

      {/* Empty state */}
      {isEmpty && (
        <div className="flex flex-col items-center justify-center py-20 bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl animate-rise" style={{ animationDelay: '0.2s' }}>
          <div className="w-16 h-16 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 flex items-center justify-center mb-4">
            <ServerIcon className="text-slate-400 dark:text-slate-500" />
          </div>
          <p className="text-slate-400 dark:text-slate-500 text-[13px] mb-1">暂无站点数据</p>
          <p className="text-slate-300 dark:text-slate-600 text-[11px]">请先注册站点</p>
        </div>
      )}

      {/* Site sync status table */}
      {!isEmpty && (
        <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl overflow-hidden animate-rise" style={{ animationDelay: '0.2s' }}>
          {/* Table header with filters */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200/60 dark:border-slate-800/60">
            <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[15px]">站点同步状态明细</h2>
            <div className="flex items-center gap-2 text-[12px]">
              <select
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                className="bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-1.5 text-slate-400 dark:text-slate-500 focus:outline-none focus:border-cyan-500/50 transition"
              >
                <option value="">全部区域</option>
                {regions.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as SyncStatus | '')}
                className="bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-1.5 text-slate-400 dark:text-slate-500 focus:outline-none focus:border-cyan-500/50 transition"
              >
                {statusFilterOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Table */}
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-[11px] text-slate-400 dark:text-slate-500 uppercase tracking-wider border-b border-slate-200/60 dark:border-slate-800/60">
                <th className="px-6 py-3 text-left">站点</th>
                <th className="px-6 py-3 text-left">通道</th>
                <th className="px-6 py-3 text-left">最后同步</th>
                <th className="px-6 py-3 text-left">数据延迟</th>
                <th className="px-6 py-3 text-left">序列号</th>
                <th className="px-6 py-3 text-left">连续性</th>
                <th className="px-6 py-3 text-left">今日包数</th>
                <th className="px-6 py-3 text-left">状态</th>
                <th className="px-6 py-3 text-center w-16">操作</th>
              </tr>
            </thead>
            <tbody>
              {filteredSites.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-12 text-center">
                    <p className="text-slate-400 dark:text-slate-500 text-[13px]">无匹配站点</p>
                    <p className="text-slate-300 dark:text-slate-600 text-[11px] mt-0.5">调整筛选条件</p>
                  </td>
                </tr>
              ) : (
                filteredSites.map((site, i) => {
                  const st = statusConfig[site.status];
                  const isSelected = site.site_id === selectedSiteId;
                  return (
                    <tr
                      key={site.site_id}
                      onClick={() => handleRowClick(site.site_id)}
                      className={`border-b border-slate-200/40 dark:border-slate-800/40 hover:bg-slate-200/20 dark:hover:bg-slate-800/20 transition cursor-pointer animate-rise group ${
                        isSelected ? 'bg-slate-200/15 dark:bg-slate-800/15' : ''
                      }`}
                      style={{ animationDelay: `${i * 0.03}s` }}
                    >
                      {/* 站点 */}
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-2">
                          <div className={`w-8 h-8 rounded-lg ${st.bg} ${st.border} border flex items-center justify-center`}>
                            <ServerIcon className={st.text} />
                          </div>
                          <div>
                            <div className="text-slate-700 dark:text-slate-200 font-medium text-[13px]">
                              {site.site_name}
                            </div>
                            <div className="text-[10px] text-slate-400 dark:text-slate-500">
                              {site.region} · {site.level}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* 通道 */}
                      <td className="px-6 py-3.5">
                        <span className="flex items-center gap-1.5 text-slate-400 dark:text-slate-500 text-[12px]">
                          <svg className="w-2.5 h-2.5 text-slate-300 dark:text-slate-600" viewBox="0 0 20 20" fill="currentColor">
                            <path d="M3.5 2A1.5 1.5 0 002 3.5V5c0 1.149.499 2.669 1.37 4.092C4.252 10.53 5.416 12.024 6.65 13.267c1.234 1.243 2.728 2.407 4.166 3.289C12.241 17.511 13.86 18 15 18h1.5a1.5 1.5 0 001.5-1.5V15a1.5 1.5 0 00-1.5-1.5h-1c-.446 0-.996-.166-1.71-.482a10.67 10.67 0 01-2.52-1.63 10.61 10.61 0 01-2.376-2.375A10.67 10.67 0 017.48 6.71C7.166 5.996 7 5.446 7 5V4a1.5 1.5 0 00-1.5-1.5h-2z" />
                          </svg>
                          Web 上传
                        </span>
                      </td>

                      {/* 最后同步 */}
                      <td className="px-6 py-3.5 font-mono text-slate-400 dark:text-slate-500 text-[12px]">
                        {site.last_sync}
                      </td>

                      {/* 数据延迟 */}
                      <td className={`px-6 py-3.5 font-mono text-[12px] ${getDelayColor(site.data_delay_minutes, site.data_delay_label)}`}>
                        {site.data_delay_label}
                      </td>

                      {/* 序列号 */}
                      <td className="px-6 py-3.5">
                        {site.seq_gap > 0 ? (
                          <span className="text-rose-600 dark:text-rose-300 font-mono font-medium text-[12px]">
                            {site.last_bundle_seq ?? '—'}
                            <svg className="w-2.5 h-2.5 inline ml-0.5" viewBox="0 0 20 20" fill="currentColor">
                              <path
                                fillRule="evenodd"
                                d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625l6.28-10.875z"
                                clipRule="evenodd"
                              />
                            </svg>
                            {' '}断 {site.seq_gap}
                          </span>
                        ) : (
                          <span className="text-slate-300 dark:text-slate-600 font-mono text-[12px]">
                            {site.last_bundle_seq ?? '—'}
                          </span>
                        )}
                      </td>

                      {/* 连续性 */}
                      <td className="px-6 py-3.5">
                        {site.seq_continuous ? (
                          <span className="text-emerald-600 dark:text-emerald-300 text-[12px] flex items-center gap-1">
                            <CircleCheckSmall />
                            连续
                          </span>
                        ) : (
                          <span className="text-rose-600 dark:text-rose-300 text-[12px] flex items-center gap-1">
                            <CircleXSmall />
                            断号 {site.seq_gap}
                          </span>
                        )}
                      </td>

                      {/* 今日包数 */}
                      <td className="px-6 py-3.5 font-mono text-slate-400 dark:text-slate-500 text-[12px]">
                        {site.today_package_count}
                      </td>

                      {/* 状态 */}
                      <td className="px-6 py-3.5">
                        <span className={`inline-flex items-center gap-1.5 ${st.bg} ${st.border} border rounded-full px-2.5 py-1`}>
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${st.dot} ${site.status !== 'ok' ? 'animate-blink' : ''}`}
                          />
                          <span className={`${st.text} text-[11px] font-medium`}>
                            {site.status_label}
                          </span>
                        </span>
                      </td>

                      {/* 操作 */}
                      <td className="px-6 py-3.5 text-center">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRowClick(site.site_id);
                          }}
                          className="text-slate-400 dark:text-slate-500 hover:text-cyan-400 text-[12px] transition"
                          title="查看时序"
                        >
                          <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                            <path d="M6 10a3 3 0 116 0 3 3 0 01-6 0z" />
                            <path
                              fillRule="evenodd"
                              d="M10 18a8 8 0 100-16 8 8 0 000 16zm.75-11.25a.75.75 0 00-1.5 0v.01a.75.75 0 001.5 0V6.75zm-.75 2.5a.75.75 0 00-1.5 0v4.5a.75.75 0 001.5 0v-4.5z"
                              clipRule="evenodd"
                            />
                          </svg>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* 24h Timeline Chart */}
      {!isEmpty && (
        <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-6 animate-rise" style={{ animationDelay: '0.25s' }}>
          {/* Chart header */}
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[15px] flex items-center gap-2">
              <ChartIcon />
              24 小时同步包到达时序
            </h2>
            <div className="flex items-center gap-4">
              {/* Site selector */}
              <select
                value={selectedSiteId}
                onChange={(e) => setSelectedSiteId(e.target.value)}
                className="bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-1.5 text-[12px] text-slate-300 dark:text-slate-600 focus:outline-none focus:border-cyan-500/50 transition"
              >
                {overview.site_statuses.map((site) => (
                  <option key={site.site_id} value={site.site_id}>
                    {site.site_name}
                  </option>
                ))}
              </select>
              {/* Legend */}
              <div className="flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-sm bg-cyan-400" />
                  正常到达
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-sm bg-rose-400" />
                  断号/验签失败
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-sm bg-slate-700" />
                  未到达
                </span>
              </div>
            </div>
          </div>

          {/* Chart */}
          {timelineLoading ? (
            <div className="flex items-end gap-[3px] h-32">
              {Array.from({ length: 24 }).map((_, i) => (
                <div
                  key={i}
                  className="flex-1 bg-slate-200/40 dark:bg-slate-800/40 rounded-sm animate-pulse"
                  style={{ height: `${20 + Math.random() * 60}%` }}
                />
              ))}
            </div>
          ) : timeline ? (
            <>
              <div className="flex items-end gap-[3px] h-32">
                {timeline.points.map((point) => {
                  const heightPct =
                    maxPackageCount > 0
                      ? (point.package_count / maxPackageCount) * 100
                      : 0;
                  let barColor: string;
                  let opacity: string;

                  if (point.package_count === 0) {
                    barColor = 'bg-slate-700';
                    opacity = 'opacity-30';
                  } else if (point.has_gap) {
                    barColor = 'bg-rose-400';
                    opacity = 'opacity-80';
                  } else {
                    barColor = 'bg-cyan-400';
                    opacity = 'opacity-60';
                  }

                  return (
                    <div
                      key={point.hour}
                      className={`flex-1 ${barColor} rounded-sm transition-all hover:opacity-100 ${opacity}`}
                      style={{ height: `${Math.max(heightPct, 2)}%` }}
                      title={`${point.hour_label}: ${point.package_count} 包${point.has_gap ? ' · 断号' : ''}`}
                    />
                  );
                })}
              </div>
              {/* X-axis labels */}
              <div className="flex justify-between mt-2 text-[10px] text-slate-300 dark:text-slate-600 font-mono">
                <span>00:00</span>
                <span>04:00</span>
                <span>08:00</span>
                <span>12:00</span>
                <span>16:00</span>
                <span>20:00</span>
                <span>24:00</span>
              </div>
              {/* Summary */}
              <div className="flex items-center gap-4 mt-3 pt-3 border-t border-slate-200/40 dark:border-slate-800/40 text-[11px] text-slate-400 dark:text-slate-500">
                <span>
                  {selectedSiteName} · {timeline.date}
                </span>
                <span>
                  总计 <span className="text-slate-300 dark:text-slate-600 font-mono">{timeline.total_packages}</span> 包
                </span>
                {timeline.total_alerts > 0 && (
                  <span>
                    告警 <span className="text-amber-600 dark:text-amber-300 font-mono">{timeline.total_alerts}</span>
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className="flex items-center justify-center h-32 text-slate-400 dark:text-slate-500 text-[13px]">
              选择站点查看时序数据
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default Sync;
