import React, { useState, useEffect, useCallback } from 'react'
import {
  getCoverageOverview,
  getCoverageMatrix,
  getCoverageGaps,
  getThresholdDeviations,
  getUnmappedKeys,
  getCellDetail,
  getCompliance,
} from '../api/coverage'
import type {
  CoverageOverview,
  CoverageMatrixResponse,
  CoverageGap,
  ThresholdDeviation,
  UnmappedKey,
  MatrixCell,
  CellDetailResponse,
  GroupedCoverageMatrixResponse,
  GroupedMatrixGroup,
  SiteCompliance,
  ComplianceItem,
} from '../types/coverage'

type TabKey = 'matrix' | 'groups' | 'thresholds' | 'changes' | 'compliance'

/* ── Inline SVG Icons ──────────────────────────────────── */

function GridIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path d="M5 3a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2V5a2 2 0 00-2-2H5zM5 11a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2v-2a2 2 0 00-2-2H5zM11 5a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V5zM11 13a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
    </svg>
  )
}

function CheckCircleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z"
        clipRule="evenodd"
      />
    </svg>
  )
}

function XCircleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.28 7.22a.75.75 0 00-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 101.06 1.06L10 11.06l1.72 1.72a.75.75 0 101.06-1.06L11.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L10 8.94 8.28 7.22z"
        clipRule="evenodd"
      />
    </svg>
  )
}

function WarningIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.168 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 6a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 6zm0 9a1 1 0 100-2 1 1 0 000 2z"
        clipRule="evenodd"
      />
    </svg>
  )
}

function SlidersIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path d="M14 3a1 1 0 011 1v1h1a1 1 0 110 2h-1v1a1 1 0 11-2 0V4a1 1 0 011-1zM3 7a1 1 0 011-1h5a1 1 0 110 2H4a1 1 0 01-1-1zm11 7a1 1 0 100 2h2a1 1 0 100-2h-2z" />
      <path d="M6 3a1 1 0 00-1 1v1H4a1 1 0 000 2h1v1a1 1 0 002 0V4a1 1 0 00-1-1z" />
      <path d="M3 15a1 1 0 011-1h7a1 1 0 110 2H4a1 1 0 01-1-1z" />
    </svg>
  )
}

function PercentIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M15.255 3.635a1 1 0 00-1.39 1.437L15.17 6.36a4.002 4.002 0 01-3.607 3.608l-1.288-1.287a1 1 0 00-1.437 1.39l.6.6A4 4 0 003 14a4 4 0 007.365-2.163l1.563 1.564a1 1 0 001.39-1.39l-1.563-1.563A6.003 6.003 0 0016.36 6.84l-.716-.716a1 1 0 00-.39-.49zM6.75 15a1.25 1.25 0 100-2.5 1.25 1.25 0 000 2.5zM13.25 7a1.25 1.25 0 100-2.5 1.25 1.25 0 000 2.5z"
        clipRule="evenodd"
      />
    </svg>
  )
}

function InfoIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a.75.75 0 000 1.5h.253a.25.25 0 01.244.304l-.459 2.066A1.75 1.75 0 0010.747 15H11a.75.75 0 000-1.5h-.253a.25.25 0 01-.244-.304l.459-2.066A1.75 1.75 0 009.253 9H9z"
        clipRule="evenodd"
      />
    </svg>
  )
}

function ArrowUpIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M10 17a.75.75 0 01-.75-.75V5.612L5.29 9.77a.75.75 0 01-1.08-1.04l5.25-5.5a.75.75 0 011.08 0l5.25 5.5a.75.75 0 11-1.08 1.04l-3.96-4.158V16.25A.75.75 0 0110 17z"
        clipRule="evenodd"
      />
    </svg>
  )
}

function ArrowDownIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M10 3a.75.75 0 01.75.75v10.638l3.96-4.158a.75.75 0 111.08 1.04l-5.25 5.5a.75.75 0 01-1.08 0l-5.25-5.5a.75.75 0 111.08-1.04l3.96 4.158V3.75A.75.75 0 0110 3z"
        clipRule="evenodd"
      />
    </svg>
  )
}

function ChevronRightIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
        clipRule="evenodd"
      />
    </svg>
  )
}

function FolderIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path d="M3.75 3A1.75 1.75 0 002 4.75v3.26a3.235 3.235 0 011.75-.51h12.5a3.235 3.235 0 011.75.51V6.75A1.75 1.75 0 0016.25 5h-4.628a1.75 1.75 0 01-1.371-.663L9.118 3H3.75z" />
      <path d="M2 10.25v4.5A1.75 1.75 0 003.75 16.5h12.5A1.75 1.75 0 0018 14.75v-4.516c0-.172-.025-.338-.07-.496a1.737 1.737 0 00-.93-.488 3.235 3.235 0 00-1.75.51H4.75c-.621 0-1.2-.168-1.75-.51A1.737 1.737 0 002 10.25z" />
    </svg>
  )
}

/* ── Loading Skeleton ──────────────────────────────────── */

function KpiSkeleton() {
  return (
    <div className="grid grid-cols-5 gap-4">
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-pulse"
          style={{ animationDelay: `${i * 0.05}s` }}
        >
          <div className="h-3 bg-slate-200/60 dark:bg-slate-800/60 rounded w-20 mb-3" />
          <div className="h-8 bg-slate-200/60 dark:bg-slate-800/60 rounded w-16 mb-2" />
          <div className="h-2.5 bg-slate-200/60 dark:bg-slate-800/60 rounded w-24" />
        </div>
      ))}
    </div>
  )
}

function MatrixSkeleton() {
  return (
    <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl overflow-hidden animate-rise">
      <div className="px-6 py-4 border-b border-slate-200/60 dark:border-slate-800/60">
        <div className="h-4 bg-slate-200/60 dark:bg-slate-800/60 rounded w-48 animate-pulse" />
      </div>
      <div className="p-6 space-y-3">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="flex gap-3 animate-pulse" style={{ animationDelay: `${i * 0.03}s` }}>
            <div className="h-8 bg-slate-200/60 dark:bg-slate-800/60 rounded w-28 shrink-0" />
            {Array.from({ length: 7 }).map((_, j) => (
              <div key={j} className="h-8 bg-slate-200/60 dark:bg-slate-800/60 rounded flex-1 min-w-[80px]" />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

/* ── KPI Card Components ───────────────────────────────── */

function KpiCard({
  label,
  value,
  valueColor,
  suffix,
  footnote,
  icon,
  delay,
}: {
  label: string
  value: number | string
  valueColor: string
  suffix?: string
  footnote: string
  icon: React.ReactNode
  delay: number
}) {
  return (
    <div
      className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-rise"
      style={{ animationDelay: `${delay}s` }}
    >
      <div className="text-slate-400 dark:text-slate-500 text-[12px] mb-2 flex items-center gap-2">
        {icon}
        {label}
      </div>
      <div className="flex items-baseline gap-1">
        <span className={`text-3xl font-bold ${valueColor}`}>{value}</span>
        {suffix && <span className="text-[12px] text-slate-400 dark:text-slate-500">{suffix}</span>}
      </div>
      <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-2">{footnote}</div>
    </div>
  )
}

function CoverageRateCard({
  rate,
  delay,
}: {
  rate: number
  delay: number
}) {
  return (
    <div
      className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-rise"
      style={{ animationDelay: `${delay}s` }}
    >
      <div className="text-slate-400 dark:text-slate-500 text-[12px] mb-2 flex items-center gap-2">
        <PercentIcon className="w-3.5 h-3.5 text-cyan-400" />
        整体达标率
      </div>
      <div className="flex items-baseline gap-1">
        <span className="text-3xl font-bold text-slate-800 dark:text-slate-100">{rate.toFixed(1)}</span>
        <span className="text-[12px] text-slate-400 dark:text-slate-500">%</span>
      </div>
      <div className="mt-2 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-violet-400 to-fuchsia-500 rounded-full transition-all duration-700"
          style={{ width: `${Math.min(100, rate)}%` }}
        />
      </div>
    </div>
  )
}

/* ── Cell Tooltip ───────────────────────────────────────── */

interface TooltipData {
  category: string
  siteName: string
  cell: MatrixCell
  baseline: string
}

function CellTooltip({ data, x, y }: { data: TooltipData; x: number; y: number }) {
  const statusLabel =
    data.cell.status === 'covered'
      ? '已覆盖'
      : data.cell.status === 'deviation'
        ? '阈值偏差'
        : data.cell.status === 'partial'
          ? '部分覆盖'
          : '缺失'
  const statusColor =
    data.cell.status === 'covered'
      ? 'text-emerald-600 dark:text-emerald-300'
      : data.cell.status === 'deviation'
        ? 'text-amber-600 dark:text-amber-300'
        : data.cell.status === 'partial'
          ? 'text-orange-600 dark:text-orange-300'
          : 'text-rose-600 dark:text-rose-300'

  return (
    <div
      className="fixed z-50 pointer-events-none bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2.5 shadow-xl text-[11px] min-w-[180px]"
      style={{ left: x, top: y - 8, transform: 'translate(-50%, -100%)' }}
    >
      <div className="text-slate-700 dark:text-slate-200 font-medium mb-1">{data.category}</div>
      <div className="text-slate-400 dark:text-slate-500 mb-0.5">{data.siteName}</div>
      <div className="flex items-center gap-2">
        <span className={statusColor}>{statusLabel}</span>
        {data.cell.value && (
          <span className="text-slate-300 dark:text-slate-600 font-mono">{data.cell.value}</span>
        )}
      </div>
      {data.cell.total_hosts > 0 && (
        <div className="text-slate-400 dark:text-slate-500 mt-0.5">
          主机覆盖: <span className="text-slate-700 dark:text-slate-200 font-mono">{data.cell.covered_hosts}/{data.cell.total_hosts}</span>
        </div>
      )}
      <div className="text-slate-400 dark:text-slate-500 mt-0.5">基线: <span className="text-violet-600 dark:text-violet-300 font-mono">{data.baseline}</span></div>
      <div className="absolute left-1/2 -translate-x-1/2 -bottom-1 w-2 h-2 bg-slate-50 dark:bg-slate-900 border-r border-b border-slate-300 dark:border-slate-700 rotate-45" />
    </div>
  )
}

/* ── Gap List Item ─────────────────────────────────────── */

const impactConfig: Record<string, { bg: string; text: string }> = {
  '高': { bg: 'bg-rose-500/15', text: 'text-rose-600 dark:text-rose-300' },
  '中': { bg: 'bg-amber-500/15', text: 'text-amber-600 dark:text-amber-300' },
  '低': { bg: 'bg-slate-500/15', text: 'text-slate-300 dark:text-slate-600' },
}

const defaultImpact = { bg: 'bg-slate-500/15', text: 'text-slate-300 dark:text-slate-600' }

function GapListItem({ gap }: { gap: CoverageGap }) {
  const impact = impactConfig[gap.impact] ?? defaultImpact
  return (
    <div className="flex items-start gap-3 p-3 rounded-xl bg-rose-500/5 border border-rose-500/15 hover:bg-rose-500/[.08] transition cursor-pointer">
      <div className="w-7 h-7 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0 mt-0.5">
        <XCircleIcon className="w-[11px] h-[11px] text-rose-400" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <span className="text-slate-700 dark:text-slate-200 text-[13px] font-medium">{gap.metric_category}</span>
          <span className={`text-[9px] px-1.5 py-0.5 rounded font-medium ${impact.bg} ${impact.text}`}>
            {gap.impact}风险
          </span>
        </div>
        <div className="text-[11px] text-slate-400 dark:text-slate-500">{gap.site_name}</div>
        <div className="text-[11px] text-slate-300 dark:text-slate-600 mt-0.5">{gap.reason}</div>
        {gap.affected_hosts > 0 && (
          <div className="text-[10px] text-slate-300 dark:text-slate-600 mt-0.5">影响 {gap.affected_hosts} 台主机</div>
        )}
      </div>
    </div>
  )
}

/* ── Threshold Deviation Item ──────────────────────────── */

function DeviationItem({ dev }: { dev: ThresholdDeviation }) {
  return (
    <div className="flex items-start gap-3 p-3 rounded-xl bg-amber-500/5 border border-amber-500/15 hover:bg-amber-500/[.08] transition cursor-pointer">
      <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0 mt-0.5">
        <SlidersIcon className="w-[11px] h-[11px] text-amber-400" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <span className="text-slate-700 dark:text-slate-200 text-[13px] font-medium">{dev.metric_category}</span>
        </div>
        <div className="text-[11px] text-slate-400 dark:text-slate-500">
          基线{' '}
          <span className="text-violet-600 dark:text-violet-300 font-mono">{dev.baseline_threshold}</span>
          {' '}
          {dev.deviations.map((d, i) => (
            <span key={d.site_id}>
              {i > 0 && ' · '}→ <span className="text-slate-300 dark:text-slate-600">{d.site_name}</span>{' '}
              <span className="text-amber-600 dark:text-amber-300 font-mono">{d.actual_threshold}</span>
              {d.direction === '高' ? (
                <ArrowUpIcon className="w-2.5 h-2.5 text-amber-400 inline-block ml-0.5" />
              ) : (
                <ArrowDownIcon className="w-2.5 h-2.5 text-amber-400 inline-block ml-0.5" />
              )}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

/* ── Empty State ───────────────────────────────────────── */

function EmptyState({ message, hint }: { message: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12">
      <div className="w-12 h-12 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 flex items-center justify-center mb-3">
        <GridIcon className="w-5 h-5 text-slate-400 dark:text-slate-500" />
      </div>
      <p className="text-slate-400 dark:text-slate-500 text-[13px]">{message}</p>
      {hint && <p className="text-slate-300 dark:text-slate-600 text-[11px] mt-0.5">{hint}</p>}
    </div>
  )
}

/* ── Compliance Panel ─────────────────────────────────── */

const complianceStatusConfig: Record<string, { label: string; text: string; bg: string; border: string }> = {
  missing: { label: '缺失', text: 'text-rose-600 dark:text-rose-300', bg: 'bg-rose-500/10', border: 'border-rose-500/30' },
  partial: { label: '部分覆盖', text: 'text-amber-600 dark:text-amber-300', bg: 'bg-amber-500/10', border: 'border-amber-500/30' },
  deviation: { label: '阈值偏差', text: 'text-orange-600 dark:text-orange-300', bg: 'bg-orange-500/10', border: 'border-orange-500/30' },
}

function getComplianceStatus(status: string): { label: string; text: string; bg: string; border: string } {
  return complianceStatusConfig[status] ?? { label: '未知', text: 'text-slate-400', bg: 'bg-slate-500/10', border: 'border-slate-500/30' }
}

function rateColor(rate: number): string {
  if (rate >= 0.9) return 'bg-emerald-500'
  if (rate >= 0.7) return 'bg-amber-500'
  return 'bg-rose-500'
}

function rateTextColor(rate: number): string {
  if (rate >= 0.9) return 'text-emerald-600 dark:text-emerald-300'
  if (rate >= 0.7) return 'text-amber-600 dark:text-amber-300'
  return 'text-rose-600 dark:text-rose-300'
}

function ComplianceItemRow({ item }: { item: ComplianceItem }) {
  const cfg = getComplianceStatus(item.status)
  return (
    <div className="flex items-start gap-3 px-4 py-2.5 border-b border-slate-200/40 dark:border-slate-800/40 last:border-0">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-slate-700 dark:text-slate-200 text-[13px] font-medium">{item.metric_category}</span>
          <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${cfg.bg} ${cfg.text} border ${cfg.border}`}>
            {cfg.label}
          </span>
          {item.group_name && (
            <span className="text-[10px] text-slate-400 dark:text-slate-500">{item.group_name}</span>
          )}
        </div>
        <div className="flex items-center gap-4 text-[11px] text-slate-400 dark:text-slate-500">
          <span>
            基线 <span className="text-violet-600 dark:text-violet-300 font-mono">{item.baseline_threshold}</span>
          </span>
          {item.actual_threshold && (
            <span>
              实际 <span className="text-orange-600 dark:text-orange-300 font-mono">{item.actual_threshold}</span>
            </span>
          )}
          <span>
            主机覆盖 <span className="font-mono text-slate-300 dark:text-slate-600">{item.covered_hosts}/{item.total_hosts}</span>
          </span>
        </div>
      </div>
    </div>
  )
}

function CompliancePanel({
  loading,
  sites,
  expandedSite,
  onToggleExpand,
}: {
  loading: boolean
  sites: SiteCompliance[] | null
  expandedSite: string | null
  onToggleExpand: (id: string | null) => void
}) {
  if (loading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-14 bg-slate-200/40 dark:bg-slate-800/40 rounded-xl animate-pulse" style={{ animationDelay: `${i * 0.05}s` }} />
        ))}
      </div>
    )
  }

  if (!sites || sites.length === 0) {
    return <EmptyState message="暂无合规数据" hint="请先导入站点快照" />
  }

  const sorted = [...sites].sort((a, b) => a.compliance_rate - b.compliance_rate)
  const totalItems = sites[0]?.total_items ?? 0
  const overallRate = sites.length > 0
    ? sites.reduce((sum, s) => sum + s.compliance_rate, 0) / sites.length
    : 0
  const fullyCompliant = sites.filter((s) => s.missing_count === 0 && s.partial_count === 0 && s.deviation_count === 0).length
  const totalMissing = sites.reduce((sum, s) => sum + s.missing_count, 0)
  const totalPartial = sites.reduce((sum, s) => sum + s.partial_count, 0)
  const totalDeviation = sites.reduce((sum, s) => sum + s.deviation_count, 0)

  return (
    <div className="space-y-4 animate-rise" style={{ animationDelay: '0.25s' }}>
      {/* Summary cards */}
      <div className="grid grid-cols-5 gap-3">
        <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-xl p-4">
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-1">基准指标</div>
          <div className="text-[20px] font-bold text-slate-800 dark:text-slate-100 font-mono">{totalItems}</div>
        </div>
        <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-xl p-4">
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-1">总体合规率</div>
          <div className={`text-[20px] font-bold font-mono ${rateTextColor(overallRate)}`}>
            {(overallRate * 100).toFixed(1)}%
          </div>
        </div>
        <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-xl p-4">
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-1">完全合规站点</div>
          <div className="text-[20px] font-bold text-emerald-600 dark:text-emerald-300 font-mono">{fullyCompliant}/{sites.length}</div>
        </div>
        <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-xl p-4">
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-1">缺失项合计</div>
          <div className="text-[20px] font-bold text-rose-600 dark:text-rose-300 font-mono">{totalMissing}</div>
        </div>
        <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-xl p-4">
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-1">偏差项合计</div>
          <div className="text-[20px] font-bold text-orange-600 dark:text-orange-300 font-mono">{totalDeviation + totalPartial}</div>
        </div>
      </div>

      {/* Site compliance table */}
      <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl overflow-hidden">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-[11px] text-slate-400 dark:text-slate-500 uppercase tracking-wider border-b border-slate-200/60 dark:border-slate-800/60">
              <th className="px-4 py-2.5 text-left">站点</th>
              <th className="px-4 py-2.5 text-left w-[200px]">合规率</th>
              <th className="px-4 py-2.5 text-center">合规/总数</th>
              <th className="px-4 py-2.5 text-center">缺失</th>
              <th className="px-4 py-2.5 text-center">部分</th>
              <th className="px-4 py-2.5 text-center">偏差</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((site, i) => {
              const isExpanded = expandedSite === site.site_id
              const hasIssues = site.non_compliant_items.length > 0
              return (
              <React.Fragment key={site.site_id}>
                <tr
                  className={`border-b border-slate-200/40 dark:border-slate-800/40 transition animate-rise ${hasIssues ? 'cursor-pointer hover:bg-slate-200/20 dark:hover:bg-slate-800/20' : ''}`}
                  style={{ animationDelay: `${i * 0.02}s` }}
                  onClick={() => hasIssues && onToggleExpand(isExpanded ? null : site.site_id)}
                >
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-200 font-medium">
                    {site.site_name}
                    {!hasIssues && (
                      <CheckCircleIcon className="w-3.5 h-3.5 text-emerald-400 inline-block ml-2" />
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2 rounded-full bg-slate-200/60 dark:bg-slate-800/60 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${rateColor(site.compliance_rate)}`}
                          style={{ width: `${site.compliance_rate * 100}%` }}
                        />
                      </div>
                      <span className={`text-[12px] font-mono font-medium ${rateTextColor(site.compliance_rate)}`}>
                        {(site.compliance_rate * 100).toFixed(0)}%
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-center font-mono text-slate-300 dark:text-slate-600">
                    {site.compliant_count}/{site.total_items}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {site.missing_count > 0 ? (
                      <span className="text-rose-600 dark:text-rose-300 font-mono font-medium">{site.missing_count}</span>
                    ) : (
                      <span className="text-slate-300 dark:text-slate-600">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {site.partial_count > 0 ? (
                      <span className="text-amber-600 dark:text-amber-300 font-mono font-medium">{site.partial_count}</span>
                    ) : (
                      <span className="text-slate-300 dark:text-slate-600">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {site.deviation_count > 0 ? (
                      <span className="text-orange-600 dark:text-orange-300 font-mono font-medium">{site.deviation_count}</span>
                    ) : (
                      <span className="text-slate-300 dark:text-slate-600">—</span>
                    )}
                  </td>
                </tr>
                {isExpanded && hasIssues && (
                  <tr>
                    <td colSpan={6} className="p-0">
                      <div className="bg-slate-50/50 dark:bg-slate-900/30 border-t border-slate-200/40 dark:border-slate-800/40">
                        <div className="px-4 py-2 text-[11px] text-slate-400 dark:text-slate-500 border-b border-slate-200/40 dark:border-slate-800/40">
                          不合规项 ({site.non_compliant_items.length})
                        </div>
                        {site.non_compliant_items.map((item) => (
                          <ComplianceItemRow key={`${site.site_id}-${item.metric_category}`} item={item} />
                        ))}
                      </div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/* ── Group Color Map ───────────────────────────────────── */

const GROUP_COLOR_MAP: Record<string, { text: string; dot: string; bg: string }> = {
  cyan: { text: 'text-cyan-400', dot: 'bg-cyan-500/80', bg: 'bg-cyan-500/10' },
  blue: { text: 'text-blue-400', dot: 'bg-blue-500/80', bg: 'bg-blue-500/10' },
  violet: { text: 'text-violet-400', dot: 'bg-violet-500/80', bg: 'bg-violet-500/10' },
  orange: { text: 'text-orange-400', dot: 'bg-orange-500/80', bg: 'bg-orange-500/10' },
  emerald: { text: 'text-emerald-400', dot: 'bg-emerald-500/80', bg: 'bg-emerald-500/10' },
  rose: { text: 'text-rose-400', dot: 'bg-rose-500/80', bg: 'bg-rose-500/10' },
  amber: { text: 'text-amber-400', dot: 'bg-amber-500/80', bg: 'bg-amber-500/10' },
  fuchsia: { text: 'text-fuchsia-400', dot: 'bg-fuchsia-500/80', bg: 'bg-fuchsia-500/10' },
  slate: { text: 'text-slate-400 dark:text-slate-500', dot: 'bg-slate-500/80', bg: 'bg-slate-500/10' },
}

/* ── Main Coverage Page ────────────────────────────────── */

function Coverage() {
  const [activeTab, setActiveTab] = useState<TabKey>('matrix')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Core data
  const [overview, setOverview] = useState<CoverageOverview | null>(null)
  const [matrix, setMatrix] = useState<CoverageMatrixResponse | null>(null)
  const [gaps, setGaps] = useState<CoverageGap[]>([])

  // Tab-specific data (loaded lazily)
  const [thresholds, setThresholds] = useState<ThresholdDeviation[]>([])
  const [unmapped, setUnmapped] = useState<UnmappedKey[]>([])
  const [loadingThresholds, setLoadingThresholds] = useState(false)
  const [loadingUnmapped, setLoadingUnmapped] = useState(false)

  // Compliance tab data
  const [compliance, setCompliance] = useState<SiteCompliance[] | null>(null)
  const [loadingCompliance, setLoadingCompliance] = useState(false)
  const [expandedComplianceSite, setExpandedComplianceSite] = useState<string | null>(null)

  // Tooltip state
  const [tooltip, setTooltip] = useState<{ data: TooltipData; x: number; y: number } | null>(null)

  // Cell detail modal state
  const [cellDetail, setCellDetail] = useState<CellDetailResponse | null>(null)
  const [loadingCellDetail, setLoadingCellDetail] = useState(false)

  // Grouped matrix state (for matrix tab with collapsible groups + group view tab)
  const [groupedMatrix, setGroupedMatrix] = useState<GroupedCoverageMatrixResponse | null>(null)
  const [loadingGrouped, setLoadingGrouped] = useState(false)
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({})
  const [groupDrilldown, setGroupDrilldown] = useState<{
    groupName: string
    siteName: string
    categories: string[]
    cells: MatrixCell[]
  } | null>(null)

  // ── Data Fetching ──

  const fetchCoreData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [overviewRes, matrixRes, gapRes] = await Promise.allSettled([
        getCoverageOverview(),
        getCoverageMatrix(),
        getCoverageGaps(),
      ])

      if (overviewRes.status === 'fulfilled') setOverview(overviewRes.value)
      if (matrixRes.status === 'fulfilled') setMatrix(matrixRes.value)
      if (gapRes.status === 'fulfilled') setGaps(gapRes.value.items)

      // Only error if all failed
      if (
        overviewRes.status === 'rejected' &&
        matrixRes.status === 'rejected' &&
        gapRes.status === 'rejected'
      ) {
        setError(overviewRes.reason instanceof Error ? overviewRes.reason.message : '加载数据失败')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载数据失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchCoreData()
  }, [fetchCoreData])

  // Lazy-load thresholds when switching to thresholds tab
  useEffect(() => {
    if (activeTab === 'thresholds' && thresholds.length === 0) {
      setLoadingThresholds(true)
      getThresholdDeviations()
        .then((res) => setThresholds(res.items))
        .catch(() => { /* silent fail */ })
        .finally(() => setLoadingThresholds(false))
    }
  }, [activeTab, thresholds.length])

  // Lazy-load unmapped keys when switching to changes tab
  useEffect(() => {
    if (activeTab === 'changes' && unmapped.length === 0) {
      setLoadingUnmapped(true)
      getUnmappedKeys()
        .then((res) => setUnmapped(res.items))
        .catch(() => { /* silent fail */ })
        .finally(() => setLoadingUnmapped(false))
    }
  }, [activeTab, unmapped.length])

  useEffect(() => {
    if (activeTab === 'compliance' && compliance === null) {
      setLoadingCompliance(true)
      getCompliance()
        .then((res) => setCompliance(res.sites))
        .catch(() => { /* silent fail */ })
        .finally(() => setLoadingCompliance(false))
    }
  }, [activeTab, compliance])

  useEffect(() => {
    if ((activeTab === 'matrix' || activeTab === 'groups') && !groupedMatrix) {
      setLoadingGrouped(true)
      getCoverageMatrix(undefined, true)
        .then((res) => {
          if ('groups' in res) {
            setGroupedMatrix(res as GroupedCoverageMatrixResponse)
          }
        })
        .catch(() => { /* silent fail */ })
        .finally(() => setLoadingGrouped(false))
    }
  }, [activeTab, groupedMatrix])

  useEffect(() => {
    try {
      const saved = localStorage.getItem('coverage-group-expand-state')
      if (saved) setExpandedGroups(JSON.parse(saved))
    } catch { /* ignore */ }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem('coverage-group-expand-state', JSON.stringify(expandedGroups))
    } catch { /* ignore */ }
  }, [expandedGroups])

  // ── Tooltip Handlers ──

  const handleCellEnter = useCallback(
    (e: React.MouseEvent, category: string, siteName: string, cell: MatrixCell, baseline: string) => {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
      setTooltip({
        data: { category, siteName, cell, baseline },
        x: rect.left + rect.width / 2,
        y: rect.top,
      })
    },
    [],
  )

  const handleCellLeave = useCallback(() => {
    setTooltip(null)
  }, [])

  const handleCellClick = useCallback(
    (siteId: string, category: string) => {
      setLoadingCellDetail(true)
      setCellDetail(null)
      getCellDetail(siteId, category)
        .then(setCellDetail)
        .catch(() => setCellDetail(null))
        .finally(() => setLoadingCellDetail(false))
    },
    [],
  )

  const toggleGroup = useCallback((groupName: string) => {
    setExpandedGroups((prev) => ({ ...prev, [groupName]: !prev[groupName] }))
  }, [])

  const isGroupExpanded = useCallback(
    (groupName: string) => !!expandedGroups[groupName],
    [expandedGroups],
  )

  const buildGroupRows = useCallback(() => {
    if (!groupedMatrix) return { groupedRows: [] as Array<{ group: GroupedMatrixGroup; categoryNames: string[]; categoryIndices: number[] }>, ungroupedCategories: [] as Array<{ name: string; index: number }> }
    const groupMap = new Map<number, GroupedMatrixGroup>()
    groupedMatrix.groups.forEach((g) => groupMap.set(g.group_id, g))
    const grouped: Array<{ group: GroupedMatrixGroup; categoryNames: string[]; categoryIndices: number[] }> = []
    const ungrouped: Array<{ name: string; index: number }> = []
    groupedMatrix.groups.forEach((g) => {
      const catNames: string[] = []
      const catIndices: number[] = []
      g.categories.forEach((catName) => {
        const idx = groupedMatrix.categories.indexOf(catName)
        if (idx !== -1) {
          catNames.push(catName)
          catIndices.push(idx)
        }
      })
      grouped.push({ group: g, categoryNames: catNames, categoryIndices: catIndices })
    })
    groupedMatrix.categories.forEach((catName, idx) => {
      if (!(catName in groupedMatrix.category_group_map)) {
        ungrouped.push({ name: catName, index: idx })
      }
    })
    return { groupedRows: grouped, ungroupedCategories: ungrouped }
  }, [groupedMatrix])

  // ── Tab config ──

  const tabs: { key: TabKey; label: string }[] = [
    { key: 'matrix', label: '覆盖矩阵' },
    { key: 'groups', label: '分组视图' },
    { key: 'thresholds', label: '阈值偏差' },
    { key: 'changes', label: '变更追踪' },
    { key: 'compliance', label: '合规督查' },
  ]

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-end justify-between animate-rise">
        <div>
          <h1 className="text-slate-800 dark:text-slate-100 text-page-title">监控覆盖盘点</h1>
          <p className="text-slate-400 dark:text-slate-500 text-body mt-1">
            跨站点监控项覆盖矩阵 · 阈值偏差比对 · 覆盖缺口识别 · 基于最新快照数据
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5 bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg p-0.5 text-[12px]">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`px-3 py-1.5 rounded-md transition ${
                  activeTab === tab.key
                    ? 'bg-violet-500/15 text-violet-600 dark:text-violet-300 font-medium'
                    : 'text-slate-400 dark:text-slate-500 hover:text-slate-300 dark:hover:text-slate-600'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl px-4 py-3 text-rose-600 dark:text-rose-300 text-[13px] animate-rise">
          {error}
        </div>
      )}

      {/* KPI Row */}
      {loading ? (
        <KpiSkeleton />
      ) : overview ? (
        <div className="grid grid-cols-5 gap-4">
          <KpiCard
            label="基线指标总数"
            value={overview.total_categories}
            valueColor="text-slate-800 dark:text-slate-100"
            footnote="定义的核心监控项"
            icon={<GridIcon className="w-3.5 h-3.5 text-violet-400" />}
            delay={0}
          />
          <KpiCard
            label="全覆盖站点"
            value={overview.full_coverage_sites}
            valueColor="text-emerald-600 dark:text-emerald-300"
            footnote={`${overview.total_categories} 项基线全部覆盖`}
            icon={<CheckCircleIcon className="w-3.5 h-3.5 text-emerald-400" />}
            delay={0.05}
          />
          <KpiCard
            label="覆盖缺口"
            value={overview.gap_count}
            valueColor="text-rose-600 dark:text-rose-300"
            footnote="跨站点的缺失项"
            icon={<XCircleIcon className="w-3.5 h-3.5 text-rose-400" />}
            delay={0.1}
          />
          <KpiCard
            label="阈值偏差"
            value={overview.deviation_count}
            valueColor="text-amber-600 dark:text-amber-300"
            footnote="同指标阈值不统一"
            icon={<SlidersIcon className="w-3.5 h-3.5 text-amber-400" />}
            delay={0.15}
          />
          <CoverageRateCard rate={overview.coverage_rate} delay={0.2} />
        </div>
      ) : null}

      {/* Tab Content */}
      {loading ? (
        <MatrixSkeleton />
      ) : (
        <>
          {activeTab === 'matrix' && matrix && (() => {
            const { groupedRows, ungroupedCategories } = buildGroupRows()
            const hasGroups = groupedRows.length > 0
            const showGrouped = hasGroups && groupedMatrix
            return (
            <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl overflow-hidden animate-rise" style={{ animationDelay: '0.25s' }}>
              <div className="px-6 py-4 border-b border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between">
                <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[15px]">监控覆盖对比矩阵</h2>
                <div className="flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-emerald-500/20 border border-emerald-500/40" />
                    已覆盖（阈值达标）
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-amber-500/20 border border-amber-500/40" />
                    已覆盖（阈值偏差）
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-orange-500/20 border border-orange-500/40" />
                    部分覆盖
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-rose-500/20 border border-rose-500/40" />
                    缺失
                  </span>
                </div>
              </div>

              {matrix.categories.length === 0 || matrix.sites.length === 0 ? (
                <EmptyState message="暂无矩阵数据" hint="请先完成站点快照导入" />
              ) : showGrouped ? (
                <div className="overflow-x-auto p-6">
                  <table className="w-full text-[12px] border-separate" style={{ borderSpacing: '4px' }}>
                    <thead>
                      <tr>
                        <th className="text-left text-slate-400 dark:text-slate-500 text-[11px] uppercase tracking-wider px-3 py-2 sticky left-0 bg-white dark:bg-[#0b1222] z-10 min-w-[220px]">
                          分组 / 指标
                        </th>
                        {matrix.sites.map((site) => (
                          <th key={site.site_id} className="text-center text-slate-400 dark:text-slate-500 px-3 py-2 min-w-[90px] sticky top-0 bg-white dark:bg-[#0b1222] z-20">
                            <div>{site.site_name}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {groupedRows.map(({ group, categoryNames, categoryIndices }) => {
                        const isExpanded = isGroupExpanded(group.group_name)
                        const colorKey = group.color ?? 'slate'
                        const colorClasses = GROUP_COLOR_MAP[colorKey] ?? { text: 'text-slate-400 dark:text-slate-500', dot: 'bg-slate-500/80', bg: 'bg-slate-500/10' }
                        return (
                          <React.Fragment key={group.group_name}>
                            <tr>
                              <td
                                className={`text-[12px] font-semibold px-3 py-2.5 sticky left-0 bg-white dark:bg-[#0b1222] z-10 cursor-pointer select-none ${colorClasses.text}`}
                                onClick={() => toggleGroup(group.group_name)}
                              >
                                <div className="flex items-center gap-2">
                                  <ChevronRightIcon className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
                                  <span className={`w-2.5 h-2.5 rounded-full ${colorClasses.dot}`} />
                                  <span>{group.group_display_name}</span>
                                  <span className="text-slate-400 dark:text-slate-500 font-normal text-[10px]">({group.categories.length})</span>
                                </div>
                              </td>
                              {matrix.sites.map((site, siteIdx) => {
                                const groupCell = group.group_cells[siteIdx]
                                const covered = groupCell?.covered_hosts ?? 0
                                const total = groupCell?.total_hosts ?? 0
                                const rate = total > 0 ? covered / total : 0
                                const statusColor = rate >= 1 ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                                  : rate > 0 ? 'bg-amber-500/20 border-amber-500/40 text-amber-600 dark:text-amber-300'
                                  : 'bg-rose-500/10 border-rose-500/25 text-rose-600 dark:text-rose-300'
                                return (
                                  <td key={site.site_id} className="p-0">
                                    <div className={`text-center px-3 py-2.5 rounded-lg ${statusColor} border`}>
                                      <span className="font-mono text-[11px] font-medium">{covered}/{total}</span>
                                    </div>
                                  </td>
                                )
                              })}
                            </tr>
                            {isExpanded && categoryNames.map((catName, i) => {
                              const catIdx = categoryIndices[i]
                              if (catIdx === undefined) return null
                              const rowCells = matrix.matrix[catIdx]
                              return (
                                <tr key={catName}>
                                  <td className="text-slate-400 dark:text-slate-500 text-[11px] px-3 py-2 pl-10 sticky left-0 bg-white dark:bg-[#0b1222] z-10">
                                    {catName}
                                  </td>
                                  {matrix.sites.map((site, siteIdx) => {
                                    const cell = rowCells?.[siteIdx]
                                    const covered = cell?.covered_hosts ?? 0
                                    const total = cell?.total_hosts ?? 0
                                    const rate = total > 0 ? covered / total : 0
                                    return (
                                      <td
                                        key={site.site_id}
                                        onMouseEnter={(e) => {
                                          const cellData = cell ?? { status: 'missing' as const, value: null, has_deviation: false, covered_hosts: 0, total_hosts: 0 }
                                          handleCellEnter(e, catName, site.site_name, cellData, '—')
                                        }}
                                        onMouseLeave={handleCellLeave}
                                        onClick={() => handleCellClick(site.site_id, catName)}
                                        className="p-0"
                                      >
                                        <div
                                          className={`text-center px-3 py-2 rounded-md cursor-pointer transition-all hover:scale-[1.02] ${
                                            !cell || cell.status === 'missing'
                                              ? 'bg-rose-500/10 border border-rose-500/25'
                                              : cell.status === 'deviation'
                                                ? 'bg-amber-500/10 border border-amber-500/25'
                                                : cell.status === 'partial'
                                                  ? rate >= 0.5
                                                    ? 'bg-orange-400/10 border border-orange-400/25'
                                                    : 'bg-orange-500/10 border border-orange-500/25'
                                                  : 'bg-emerald-500/10 border border-emerald-500/25'
                                          }`}
                                        >
                                          {!cell || cell.status === 'missing' ? (
                                            <XCircleIcon className="w-[11px] h-[11px] text-rose-400 inline-block" />
                                          ) : cell.status === 'deviation' ? (
                                            <>
                                              <span className="text-amber-600 dark:text-amber-300 font-mono text-[11px] font-medium">{cell.value ?? '—'}</span>
                                              {total > 0 && (
                                                <span className="text-amber-200/60 font-mono text-[9px] ml-1">{covered}/{total}</span>
                                              )}
                                            </>
                                          ) : cell.status === 'partial' ? (
                                            <span className="text-orange-600 dark:text-orange-300 font-mono text-[11px] font-medium">{covered}/{total}</span>
                                          ) : total > 0 ? (
                                            <span className="text-emerald-600 dark:text-emerald-300 font-mono text-[11px] font-medium">{covered}/{total}</span>
                                          ) : cell.value ? (
                                            <span className="text-emerald-600 dark:text-emerald-300 font-mono text-[11px] font-medium">{cell.value}</span>
                                          ) : (
                                            <CheckCircleIcon className="w-[11px] h-[11px] text-emerald-400 inline-block" />
                                          )}
                                        </div>
                                      </td>
                                    )
                                  })}
                                </tr>
                              )
                            })}
                          </React.Fragment>
                        )
                      })}
                      {ungroupedCategories.length > 0 && (
                        <React.Fragment>
                          <tr>
                            <td
                              className="text-slate-400 dark:text-slate-500 text-[12px] font-semibold px-3 py-2.5 sticky left-0 bg-white dark:bg-[#0b1222] z-10 cursor-pointer select-none"
                              onClick={() => toggleGroup('__ungrouped__')}
                            >
                              <div className="flex items-center gap-2">
                                <ChevronRightIcon className={`w-3.5 h-3.5 transition-transform ${isGroupExpanded('__ungrouped__') ? 'rotate-90' : ''}`} />
                                <span className="w-2.5 h-2.5 rounded-full bg-slate-500/60" />
                                <span>未分组</span>
                                <span className="text-slate-400 dark:text-slate-500 font-normal text-[10px]">({ungroupedCategories.length})</span>
                              </div>
                            </td>
                          </tr>
                          {isGroupExpanded('__ungrouped__') && ungroupedCategories.map(({ name: catName, index: catIdx }) => {
                            const rowCells = matrix.matrix[catIdx]
                            return (
                              <tr key={catName}>
                                <td className="text-slate-400 dark:text-slate-500 text-[11px] px-3 py-2 pl-10 sticky left-0 bg-white dark:bg-[#0b1222] z-10">
                                  {catName}
                                </td>
                                {matrix.sites.map((site, siteIdx) => {
                                  const cell = rowCells?.[siteIdx]
                                  const covered = cell?.covered_hosts ?? 0
                                  const total = cell?.total_hosts ?? 0
                                  const rate = total > 0 ? covered / total : 0
                                  return (
                                    <td
                                      key={site.site_id}
                                      onMouseEnter={(e) => {
                                        const cellData = cell ?? { status: 'missing' as const, value: null, has_deviation: false, covered_hosts: 0, total_hosts: 0 }
                                        handleCellEnter(e, catName, site.site_name, cellData, '—')
                                      }}
                                      onMouseLeave={handleCellLeave}
                                      onClick={() => handleCellClick(site.site_id, catName)}
                                      className="p-0"
                                    >
                                      <div
                                        className={`text-center px-3 py-2 rounded-md cursor-pointer transition-all hover:scale-[1.02] ${
                                          !cell || cell.status === 'missing'
                                            ? 'bg-rose-500/10 border border-rose-500/25'
                                            : cell.status === 'deviation'
                                              ? 'bg-amber-500/10 border border-amber-500/25'
                                              : cell.status === 'partial'
                                                ? rate >= 0.5
                                                  ? 'bg-orange-400/10 border border-orange-400/25'
                                                  : 'bg-orange-500/10 border border-orange-500/25'
                                                : 'bg-emerald-500/10 border border-emerald-500/25'
                                        }`}
                                      >
                                        {!cell || cell.status === 'missing' ? (
                                          <XCircleIcon className="w-[11px] h-[11px] text-rose-400 inline-block" />
                                        ) : cell.status === 'deviation' ? (
                                          <>
                                            <span className="text-amber-600 dark:text-amber-300 font-mono text-[11px] font-medium">{cell.value ?? '—'}</span>
                                            {total > 0 && (
                                              <span className="text-amber-200/60 font-mono text-[9px] ml-1">{covered}/{total}</span>
                                            )}
                                          </>
                                        ) : cell.status === 'partial' ? (
                                          <span className="text-orange-600 dark:text-orange-300 font-mono text-[11px] font-medium">{covered}/{total}</span>
                                        ) : total > 0 ? (
                                          <span className="text-emerald-600 dark:text-emerald-300 font-mono text-[11px] font-medium">{covered}/{total}</span>
                                        ) : cell.value ? (
                                          <span className="text-emerald-600 dark:text-emerald-300 font-mono text-[11px] font-medium">{cell.value}</span>
                                        ) : (
                                          <CheckCircleIcon className="w-[11px] h-[11px] text-emerald-400 inline-block" />
                                        )}
                                      </div>
                                    </td>
                                  )
                                })}
                              </tr>
                            )
                          })}
                        </React.Fragment>
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="overflow-x-auto p-6">
                  <table className="w-full text-[12px] border-separate" style={{ borderSpacing: '4px' }}>
                    <thead>
                      <tr>
                        <th className="text-left text-slate-400 dark:text-slate-500 text-[11px] uppercase tracking-wider px-3 py-2 sticky left-0 bg-white dark:bg-[#0b1222] z-10">
                          指标大类
                        </th>
                        {matrix.sites.map((site) => (
                          <th key={site.site_id} className="text-center text-slate-400 dark:text-slate-500 px-3 py-2 min-w-[90px] sticky top-0 bg-white dark:bg-[#0b1222] z-20">
                            <div>{site.site_name}</div>
                          </th>
                        ))}
                        <th className="text-center text-violet-600 dark:text-violet-300 px-3 py-2 min-w-[90px] sticky top-0 bg-white dark:bg-[#0b1222] z-20">
                          <div>基线阈值</div>
                          <div className="text-[9px] text-slate-300 dark:text-slate-600">建议值</div>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {matrix.categories.map((categoryName, catIdx) => {
                        const rowCells = matrix.matrix[catIdx];
                        const baseline = matrix.baseline_thresholds?.[catIdx] ?? '—';
                        return (
                        <tr key={categoryName}>
                          <td className="text-slate-300 dark:text-slate-600 text-[12px] font-medium px-3 py-2.5 sticky left-0 bg-white dark:bg-[#0b1222] z-10">
                            {categoryName}
                          </td>
                          {matrix.sites.map((site, siteIdx) => {
                            const cell = rowCells?.[siteIdx];
                            const covered = cell?.covered_hosts ?? 0;
                            const total = cell?.total_hosts ?? 0;
                            const rate = total > 0 ? covered / total : 0;
                            return (
                              <td
                                key={site.site_id}
                                onMouseEnter={(e) => {
                                  const cellData = cell ?? { status: 'missing' as const, value: null, has_deviation: false, covered_hosts: 0, total_hosts: 0 };
                                  handleCellEnter(e, categoryName, site.site_name, cellData, baseline);
                                }}
                                onMouseLeave={handleCellLeave}
                                onClick={() => handleCellClick(site.site_id, categoryName)}
                                className="p-0"
                              >
                                <div
                                  className={`text-center px-3 py-2.5 rounded-lg cursor-pointer transition-all hover:scale-[1.02] ${
                                    !cell || cell.status === 'missing'
                                      ? 'bg-rose-500/10 border border-rose-500/25'
                                      : cell.status === 'deviation'
                                        ? 'bg-amber-500/10 border border-amber-500/25'
                                        : cell.status === 'partial'
                                          ? rate >= 0.5
                                            ? 'bg-orange-400/10 border border-orange-400/25'
                                            : 'bg-orange-500/10 border border-orange-500/25'
                                          : 'bg-emerald-500/10 border border-emerald-500/25'
                                  }`}
                                >
                                  {!cell || cell.status === 'missing' ? (
                                    <XCircleIcon className="w-[11px] h-[11px] text-rose-400 inline-block" />
                                  ) : cell.status === 'deviation' ? (
                                    <>
                                      <span className="text-amber-600 dark:text-amber-300 font-mono text-[11px] font-medium">{cell.value ?? '—'}</span>
                                      <WarningIcon className="w-[9px] h-[9px] text-amber-400 inline-block ml-0.5" />
                                      {total > 0 && (
                                        <span className="text-amber-200/60 font-mono text-[9px] ml-1">{covered}/{total}</span>
                                      )}
                                    </>
                                  ) : cell.status === 'partial' ? (
                                    <span className="text-orange-600 dark:text-orange-300 font-mono text-[11px] font-medium">{covered}/{total}</span>
                                  ) : total > 0 ? (
                                    <span className="text-emerald-600 dark:text-emerald-300 font-mono text-[11px] font-medium">{covered}/{total}</span>
                                  ) : cell.value ? (
                                    <span className="text-emerald-600 dark:text-emerald-300 font-mono text-[11px] font-medium">{cell.value}</span>
                                  ) : (
                                    <CheckCircleIcon className="w-[11px] h-[11px] text-emerald-400 inline-block" />
                                  )}
                                </div>
                              </td>
                            );
                          })}
                          <td className="text-center px-3 py-2.5">
                            <span className="text-violet-600 dark:text-violet-300 font-mono text-[11px] bg-violet-500/10 border border-violet-500/20 px-2 py-1 rounded">
                              {baseline}
                            </span>
                          </td>
                        </tr>
                      )})}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            )
          })()}

          {activeTab === 'groups' && (
            <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl overflow-hidden animate-rise" style={{ animationDelay: '0.25s' }}>
              <div className="px-6 py-4 border-b border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between">
                <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[15px] flex items-center gap-2">
                  <FolderIcon className="w-[14px] h-[14px] text-violet-400" />
                  分组覆盖视图
                </h2>
                <div className="flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-emerald-500/20 border border-emerald-500/40" />
                    100%
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-amber-500/20 border border-amber-500/40" />
                    50–99%
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-rose-500/20 border border-rose-500/40" />
                    &lt;50%
                  </span>
                </div>
              </div>
              {loadingGrouped || !groupedMatrix ? (
                <div className="p-8 flex items-center justify-center">
                  <div className="w-6 h-6 border-2 border-slate-600 border-t-violet-400 rounded-full animate-spin" />
                </div>
              ) : groupedMatrix.groups.length === 0 ? (
                <EmptyState message="暂无分组数据" hint="请先配置指标分组规则" />
              ) : (
                <div className="overflow-x-auto p-6">
                  <table className="w-full text-[12px] border-separate" style={{ borderSpacing: '4px' }}>
                    <thead>
                      <tr>
                        <th className="text-left text-slate-400 dark:text-slate-500 text-[11px] uppercase tracking-wider px-3 py-2 sticky left-0 bg-white dark:bg-[#0b1222] z-10 min-w-[180px]">
                          分组
                        </th>
                        {groupedMatrix.sites.map((site) => (
                          <th key={site.site_id} className="text-center text-slate-400 dark:text-slate-500 px-3 py-2 min-w-[90px] sticky top-0 bg-white dark:bg-[#0b1222] z-20">
                            <div>{site.site_name}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {groupedMatrix.groups.map((group) => {
                        const colorKey = group.color ?? 'slate'
                        const colorClasses = GROUP_COLOR_MAP[colorKey] ?? { text: 'text-slate-400 dark:text-slate-500', dot: 'bg-slate-500/80', bg: 'bg-slate-500/10' }
                        return (
                          <tr key={group.group_name}>
                            <td className={`text-[12px] font-medium px-3 py-2.5 sticky left-0 bg-white dark:bg-[#0b1222] z-10 ${colorClasses.text}`}>
                              <div className="flex items-center gap-2">
                                <span className={`w-2.5 h-2.5 rounded-full ${colorClasses.dot}`} />
                                <span>{group.group_display_name}</span>
                                <span className="text-slate-400 dark:text-slate-500 font-normal text-[10px]">({group.categories.length})</span>
                              </div>
                            </td>
                            {groupedMatrix.sites.map((site, siteIdx) => {
                              const groupCell = group.group_cells[siteIdx]
                              const covered = groupCell?.covered_hosts ?? 0
                              const total = groupCell?.total_hosts ?? 0
                              const rate = total > 0 ? covered / total : 0
                              const pct = Math.round(rate * 100)
                              const bgClass = pct >= 100 ? 'bg-emerald-500/20 border-emerald-500/40'
                                : pct >= 50 ? 'bg-amber-500/20 border-amber-500/40'
                                : pct > 0 ? 'bg-orange-500/15 border-orange-500/30'
                                : 'bg-rose-500/10 border-rose-500/25'
                              const textClass = pct >= 100 ? 'text-emerald-600 dark:text-emerald-300'
                                : pct >= 50 ? 'text-amber-600 dark:text-amber-300'
                                : pct > 0 ? 'text-orange-600 dark:text-orange-300'
                                : 'text-rose-600 dark:text-rose-300'
                              return (
                                <td
                                  key={site.site_id}
                                  className="p-0 cursor-pointer"
                                  onClick={() => {
                                    setGroupDrilldown({
                                      groupName: group.group_display_name,
                                      siteName: site.site_name,
                                      categories: group.categories,
                                      cells: group.categories.map((catName) => {
                                        const catIdx = groupedMatrix.categories.indexOf(catName)
                                        return catIdx !== -1 ? (groupedMatrix.matrix[catIdx]?.[siteIdx] ?? { status: 'missing' as const, value: null, has_deviation: false, covered_hosts: 0, total_hosts: 0 }) : { status: 'missing' as const, value: null, has_deviation: false, covered_hosts: 0, total_hosts: 0 }
                                      }),
                                    })
                                  }}
                                >
                                  <div className={`text-center px-3 py-2.5 rounded-lg border transition-all hover:scale-[1.02] ${bgClass}`}>
                                    <span className={`font-mono text-[11px] font-medium ${textClass}`}>{pct}%</span>
                                  </div>
                                </td>
                              )
                            })}
                          </tr>
                        )
                      })}
                      {(() => {
                        const ungroupedCats = groupedMatrix.categories.filter((c) => !(c in groupedMatrix.category_group_map))
                        if (ungroupedCats.length === 0) return null
                        return (
                          <tr>
                            <td className="text-slate-400 dark:text-slate-500 text-[12px] font-medium px-3 py-2.5 sticky left-0 bg-white dark:bg-[#0b1222] z-10">
                              <div className="flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-slate-500/60" />
                                <span>未分组</span>
                                <span className="text-slate-400 dark:text-slate-500 font-normal text-[10px]">({ungroupedCats.length})</span>
                              </div>
                            </td>
                            {groupedMatrix.sites.map((site, siteIdx) => {
                              let coveredCount = 0
                              ungroupedCats.forEach((catName) => {
                                const catIdx = groupedMatrix.categories.indexOf(catName)
                                const cell = catIdx !== -1 ? groupedMatrix.matrix[catIdx]?.[siteIdx] : null
                                if (cell && (cell.status === 'covered' || cell.status === 'deviation')) coveredCount++
                              })
                              const total = ungroupedCats.length
                              const pct = total > 0 ? Math.round((coveredCount / total) * 100) : 0
                              const bgClass = pct >= 100 ? 'bg-emerald-500/20 border-emerald-500/40'
                                : pct >= 50 ? 'bg-amber-500/20 border-amber-500/40'
                                : pct > 0 ? 'bg-orange-500/15 border-orange-500/30'
                                : 'bg-rose-500/10 border-rose-500/25'
                              const textClass = pct >= 100 ? 'text-emerald-600 dark:text-emerald-300'
                                : pct >= 50 ? 'text-amber-600 dark:text-amber-300'
                                : pct > 0 ? 'text-orange-600 dark:text-orange-300'
                                : 'text-rose-600 dark:text-rose-300'
                              return (
                                <td key={site.site_id} className="p-0">
                                  <div className={`text-center px-3 py-2.5 rounded-lg border ${bgClass}`}>
                                    <span className={`font-mono text-[11px] font-medium ${textClass}`}>{pct}%</span>
                                  </div>
                                </td>
                              )
                            })}
                          </tr>
                        )
                      })()}
                      <tr className="border-t border-slate-300/50 dark:border-slate-700/50">
                        <td className="text-slate-300 dark:text-slate-600 text-[12px] font-semibold px-3 py-2.5 sticky left-0 bg-white dark:bg-[#0b1222] z-10">
                          全站平均
                        </td>
                        {groupedMatrix.sites.map((site, siteIdx) => {
                          let totalCovered = 0
                          let totalCells = 0
                          groupedMatrix.groups.forEach((group) => {
                            const cell = group.group_cells[siteIdx]
                            if (cell) {
                              totalCovered += cell.covered_hosts
                              totalCells += cell.total_hosts
                            }
                          })
                          const pct = totalCells > 0 ? Math.round((totalCovered / totalCells) * 100) : 0
                          const bgClass = pct >= 100 ? 'bg-emerald-500/20 border-emerald-500/40'
                            : pct >= 50 ? 'bg-amber-500/20 border-amber-500/40'
                            : pct > 0 ? 'bg-orange-500/15 border-orange-500/30'
                            : 'bg-rose-500/10 border-rose-500/25'
                          const textClass = pct >= 100 ? 'text-emerald-600 dark:text-emerald-300'
                            : pct >= 50 ? 'text-amber-600 dark:text-amber-300'
                            : pct > 0 ? 'text-orange-600 dark:text-orange-300'
                            : 'text-rose-600 dark:text-rose-300'
                          return (
                            <td key={site.site_id} className="p-0">
                              <div className={`text-center px-3 py-2.5 rounded-lg border ${bgClass}`}>
                                <span className={`font-mono text-[11px] font-bold ${textClass}`}>{pct}%</span>
                              </div>
                            </td>
                          )
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'thresholds' && (
            <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-6 animate-rise" style={{ animationDelay: '0.25s' }}>
              <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[15px] mb-4 flex items-center gap-2">
                <SlidersIcon className="w-[13px] h-[13px] text-amber-400" />
                阈值偏差详情
                <span className="text-amber-600 dark:text-amber-300 font-mono text-[12px]">
                  ({thresholds.length})
                </span>
              </h2>
              {loadingThresholds ? (
                <div className="space-y-2">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="h-16 bg-slate-200/40 dark:bg-slate-800/40 rounded-xl animate-pulse" style={{ animationDelay: `${i * 0.05}s` }} />
                  ))}
                </div>
              ) : thresholds.length === 0 ? (
                <EmptyState message="暂无阈值偏差" hint="所有站点指标阈值一致" />
              ) : (
                <div className="space-y-2">
                  {thresholds.map((dev) => (
                    <DeviationItem key={dev.metric_category} dev={dev} />
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'changes' && (
            <div className="space-y-5">
              {/* Change tracking placeholder */}
              <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-6 animate-rise" style={{ animationDelay: '0.25s' }}>
                <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[15px] mb-4 flex items-center gap-2">
                  <InfoIcon className="w-[13px] h-[13px] text-cyan-400" />
                  变更追踪
                </h2>
                <div className="flex items-center gap-3 p-4 rounded-xl bg-cyan-500/5 border border-cyan-500/15 text-[13px] text-slate-400 dark:text-slate-500">
                  <InfoIcon className="w-4 h-4 text-cyan-400 shrink-0" />
                  变更追踪数据随下次快照导入更新
                </div>
              </div>

              {/* Unmapped Keys */}
              <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-6 animate-rise" style={{ animationDelay: '0.3s' }}>
                <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[15px] mb-4 flex items-center gap-2">
                  <WarningIcon className="w-[13px] h-[13px] text-amber-400" />
                  未映射 Key 清单
                  {unmapped.length > 0 && (
                    <span className="text-amber-600 dark:text-amber-300 font-mono text-[12px]">({unmapped.length})</span>
                  )}
                </h2>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mb-4">
                  这些 item_key 未匹配内置 Zabbix 模板映射规则，建议手动配置映射
                </p>
                {loadingUnmapped ? (
                  <div className="space-y-2">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <div key={i} className="h-10 bg-slate-200/40 dark:bg-slate-800/40 rounded-xl animate-pulse" style={{ animationDelay: `${i * 0.05}s` }} />
                    ))}
                  </div>
                ) : unmapped.length === 0 ? (
                  <EmptyState message="暂无未映射 Key" hint="所有 item_key 均已匹配映射规则" />
                ) : (
                  <table className="w-full text-[12px]">
                    <thead>
                      <tr className="text-[11px] text-slate-400 dark:text-slate-500 uppercase tracking-wider border-b border-slate-200/60 dark:border-slate-800/60">
                        <th className="px-4 py-2.5 text-left">Item Key</th>
                        <th className="px-4 py-2.5 text-left">站点</th>
                        <th className="px-4 py-2.5 text-center">数量</th>
                        <th className="px-4 py-2.5 text-left">示例主机</th>
                      </tr>
                    </thead>
                    <tbody>
                      {unmapped.map((item, i) => (
                        <tr
                          key={`${item.item_key}-${item.site_name}`}
                          className="border-b border-slate-200/40 dark:border-slate-800/40 hover:bg-slate-200/20 dark:hover:bg-slate-800/20 transition animate-rise"
                          style={{ animationDelay: `${i * 0.02}s` }}
                        >
                          <td className="px-4 py-2.5 font-mono text-slate-300 dark:text-slate-600 text-[11px] max-w-[280px] truncate">
                            {item.item_key}
                          </td>
                          <td className="px-4 py-2.5 text-slate-400 dark:text-slate-500">{item.site_name}</td>
                          <td className="px-4 py-2.5 text-center font-mono text-slate-300 dark:text-slate-600">{item.count}</td>
                          <td className="px-4 py-2.5 text-slate-400 dark:text-slate-500 font-mono text-[11px]">{item.sample_host}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {activeTab === 'compliance' && (
            <CompliancePanel
              loading={loadingCompliance}
              sites={compliance}
              expandedSite={expandedComplianceSite}
              onToggleExpand={setExpandedComplianceSite}
            />
          )}
        </>
      )}

      {/* Gap + Deviation Summary (2-column) */}
      {!loading && (
        <div className="grid grid-cols-2 gap-5">
          {/* Coverage Gaps */}
          <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-6 animate-rise" style={{ animationDelay: '0.3s' }}>
            <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[15px] mb-4 flex items-center gap-2">
              <XCircleIcon className="w-[13px] h-[13px] text-rose-400" />
              覆盖缺口清单
              <span className="text-rose-600 dark:text-rose-300 font-mono text-[12px]">({gaps.length})</span>
            </h2>
            {gaps.length === 0 ? (
              <EmptyState message="暂无覆盖缺口" hint="所有指标均已覆盖" />
            ) : (
              <div className="space-y-2">
                {gaps.map((gap) => (
                  <GapListItem key={`${gap.metric_category}-${gap.site_id}`} gap={gap} />
                ))}
              </div>
            )}
          </div>

          {/* Threshold Deviations Summary */}
          <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-6 animate-rise" style={{ animationDelay: '0.35s' }}>
            <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[15px] mb-4 flex items-center gap-2">
              <SlidersIcon className="w-[13px] h-[13px] text-amber-400" />
              阈值偏差清单
              <span className="text-amber-600 dark:text-amber-300 font-mono text-[12px]">({thresholds.length})</span>
            </h2>
            {thresholds.length === 0 && activeTab !== 'thresholds' ? (
              <div className="text-[11px] text-slate-300 dark:text-slate-600 text-center py-6">
                切换到「阈值偏差」标签页加载详情
              </div>
            ) : thresholds.length === 0 ? (
              <EmptyState message="暂无阈值偏差" hint="所有站点指标阈值一致" />
            ) : (
              <div className="space-y-2">
                {thresholds.slice(0, 8).map((dev) => (
                  <DeviationItem key={dev.metric_category} dev={dev} />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Group Drilldown Modal */}
      {groupDrilldown && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setGroupDrilldown(null)}
        >
          <div
            className="bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[80vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-slate-800 dark:text-slate-100 font-semibold text-[15px]">
                  {groupDrilldown.groupName} — {groupDrilldown.siteName}
                </h3>
                <p className="text-slate-400 dark:text-slate-500 text-[11px] mt-0.5">
                  类别明细 · {groupDrilldown.categories.length} 项
                </p>
              </div>
              <button
                onClick={() => setGroupDrilldown(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 transition"
              >
                <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                </svg>
              </button>
            </div>
            <div className="px-6 py-4 overflow-y-auto max-h-[60vh]">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-[11px] text-slate-400 dark:text-slate-500 uppercase tracking-wider border-b border-slate-200/60 dark:border-slate-800/60">
                    <th className="px-3 py-2 text-left">类别</th>
                    <th className="px-3 py-2 text-center">状态</th>
                    <th className="px-3 py-2 text-center">主机覆盖</th>
                  </tr>
                </thead>
                <tbody>
                  {groupDrilldown.categories.map((catName, i) => {
                    const cell = groupDrilldown.cells[i]
                    const covered = cell?.covered_hosts ?? 0
                    const total = cell?.total_hosts ?? 0
                    const isCovered = cell && (cell.status === 'covered' || cell.status === 'deviation')
                    return (
                      <tr key={catName} className="border-b border-slate-200/40 dark:border-slate-800/40">
                        <td className="px-3 py-2 text-slate-300 dark:text-slate-600 text-[11px]">{catName}</td>
                        <td className="px-3 py-2 text-center">
                          {isCovered ? (
                            <CheckCircleIcon className="w-3.5 h-3.5 text-emerald-400 inline-block" />
                          ) : cell?.status === 'partial' ? (
                            <WarningIcon className="w-3.5 h-3.5 text-orange-400 inline-block" />
                          ) : (
                            <XCircleIcon className="w-3.5 h-3.5 text-rose-400 inline-block" />
                          )}
                        </td>
                        <td className="px-3 py-2 text-center font-mono text-[11px]">
                          <span className={isCovered ? 'text-emerald-600 dark:text-emerald-300' : total > 0 ? 'text-orange-600 dark:text-orange-300' : 'text-rose-600 dark:text-rose-300'}>
                            {covered}/{total}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Cell Detail Modal */}
      {(loadingCellDetail || cellDetail) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setCellDetail(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[80vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {loadingCellDetail ? (
              <div className="p-8 flex items-center justify-center">
                <div className="w-8 h-8 border-2 border-slate-600 border-t-violet-400 rounded-full animate-spin" />
              </div>
            ) : cellDetail ? (
              <>
                <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <h3 className="text-slate-800 dark:text-slate-100 font-semibold text-[15px]">
                      {cellDetail.site_name} — {cellDetail.metric_category}
                    </h3>
                    <p className="text-slate-400 dark:text-slate-500 text-[11px] mt-0.5">
                      已覆盖 <span className="text-emerald-600 dark:text-emerald-300 font-mono">{cellDetail.covered_hosts}</span>
                      /<span className="text-slate-300 dark:text-slate-600 font-mono">{cellDetail.total_hosts}</span> 台主机
                    </p>
                  </div>
                  <button
                    onClick={() => setCellDetail(null)}
                    className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 transition"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
                      <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                    </svg>
                  </button>
                </div>
                <div className="px-6 py-4 overflow-y-auto max-h-[60vh]">
                  <table className="w-full text-[12px]">
                    <thead>
                      <tr className="text-[11px] text-slate-400 dark:text-slate-500 uppercase tracking-wider border-b border-slate-200/60 dark:border-slate-800/60">
                        <th className="px-3 py-2 text-left">主机</th>
                        <th className="px-3 py-2 text-center">状态</th>
                        <th className="px-3 py-2 text-center">监控项数</th>
                        <th className="px-3 py-2 text-left">最近值</th>
                        <th className="px-3 py-2 text-left">阈值</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cellDetail.hosts.map((host) => (
                        <tr
                          key={host.host}
                          className={`border-b border-slate-200/40 dark:border-slate-800/40 ${
                            host.has_monitoring ? '' : 'bg-rose-500/5'
                          }`}
                        >
                          <td className="px-3 py-2 text-slate-300 dark:text-slate-600 font-mono text-[11px]">{host.host}</td>
                          <td className="px-3 py-2 text-center">
                            {host.has_monitoring ? (
                              <CheckCircleIcon className="w-3.5 h-3.5 text-emerald-400 inline-block" />
                            ) : (
                              <XCircleIcon className="w-3.5 h-3.5 text-rose-400 inline-block" />
                            )}
                          </td>
                          <td className="px-3 py-2 text-center font-mono text-slate-400 dark:text-slate-500">{host.item_count}</td>
                          <td className="px-3 py-2 text-slate-400 dark:text-slate-500 font-mono text-[11px]">
                            {host.last_value ?? '—'}
                          </td>
                          <td className="px-3 py-2 text-slate-400 dark:text-slate-500 font-mono text-[11px]">
                            {host.threshold ?? '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-100/50 dark:bg-slate-900/50 text-[11px] text-slate-400 dark:text-slate-500 flex items-center gap-2">
                  <InfoIcon className="w-3 h-3" />
                  基线阈值: <span className="text-violet-600 dark:text-violet-300 font-mono">{cellDetail.baseline_threshold}</span>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* Tooltip */}
      {tooltip && <CellTooltip data={tooltip.data} x={tooltip.x} y={tooltip.y} />}
    </div>
  )
}

export default Coverage
