import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import type {
  OverviewSummary,
  AlertDistribution,
  SiteGridItem,
  SiteGridResponse,
  TrendResponse,
  SiteStatus,
} from '../types/overview'
import type { Alert } from '../types/alert'
import type { GroupSummary } from '../types/coverage'
import { getOverviewSummary, getAlertDistribution, getSiteGrid, getTrend } from '../api/overview'
import { getGroupedCoverageOverview } from '../api/coverage'
import { listAlerts } from '../api/alerts'
import { CHINA_MAP_PATHS } from '../components/ChinaMapPaths'

type SiteFilter = 'all' | 'alerting' | 'critical'

const SEVERITY_STYLES: Record<string, { bg: string; text: string; border: string }> = {
  disaster: { bg: 'bg-rose-500/[0.14]', text: 'text-rose-600 dark:text-rose-300', border: 'border-rose-500/[0.35]' },
  high: { bg: 'bg-orange-500/[0.14]', text: 'text-orange-600 dark:text-orange-300', border: 'border-orange-500/[0.35]' },
  average: { bg: 'bg-yellow-500/[0.14]', text: 'text-yellow-600 dark:text-yellow-300', border: 'border-yellow-500/[0.35]' },
  warning: { bg: 'bg-blue-500/[0.14]', text: 'text-blue-600 dark:text-blue-300', border: 'border-blue-500/[0.35]' },
  information: { bg: 'bg-slate-500/10', text: 'text-slate-600 dark:text-slate-300', border: 'border-slate-500/30' },
}

const STATUS_STYLES: Record<SiteStatus, { dot: string; text: string; bg: string; border: string }> = {
  ok: { dot: 'bg-emerald-500', text: 'text-emerald-600 dark:text-emerald-300', bg: 'bg-emerald-500/5', border: 'border-emerald-500/15' },
  warning: { dot: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-300', bg: 'bg-amber-500/5', border: 'border-amber-500/15' },
  critical: { dot: 'bg-rose-500', text: 'text-rose-600 dark:text-rose-300', bg: 'bg-rose-500/5', border: 'border-rose-500/15' },
  lost: { dot: 'bg-rose-500', text: 'text-rose-600 dark:text-rose-300', bg: 'bg-rose-500/5', border: 'border-rose-500/15' },
}

/**
 * Convert latitude/longitude to SVG coordinates within the China map (viewBox 0 0 774 569).
 * Affine transform fitted via weighted least squares over 26 province centroids
 * (municipalities weighted higher since their centroid ≈ city center).
 * Mean error: ~8px X, ~11px Y.
 */
function projectLatLng(lat: number, lng: number): { x: number; y: number } {
  return {
    x: 12.9883 * lng + 0.2632 * lat - 978.5379,
    y: 0.1049 * lng - 15.8489 * lat + 866.2386,
  }
}

function getMapPos(site: SiteGridItem, idx: number, totalSites: number): { x: number; y: number } {
  if (site.map_lat != null && site.map_lng != null) {
    return projectLatLng(site.map_lat, site.map_lng)
  }
  // Fallback: grid layout within China map bounds
  const cols = Math.min(4, Math.max(1, totalSites))
  const col = idx % cols
  const row = Math.floor(idx / cols)
  return { x: 200 + col * 120, y: 120 + row * 100 }
}

function nodeRadius(level: string): number {
  if (level === 'P0') return 16
  if (level === 'P1') return 14
  return 12
}

function nodeStroke(status: SiteStatus): string {
  if (status === 'ok') return 'var(--map-node-ok-stroke)'
  if (status === 'warning') return 'var(--map-node-warn-stroke)'
  if (status === 'critical') return 'var(--map-node-critical-stroke)'
  return 'var(--map-node-lost-stroke)'
}

function nodeFill(status: SiteStatus): string {
  if (status === 'ok') return 'var(--map-node-ok-fill)'
  if (status === 'warning') return 'var(--map-node-warn-fill)'
  if (status === 'critical') return 'var(--map-node-critical-fill)'
  return 'var(--map-node-lost-fill)'
}

function lineStroke(status: SiteStatus): string {
  if (status === 'ok') return 'var(--map-line-ok)'
  if (status === 'warning') return 'var(--map-line-warn)'
  return 'var(--map-line-bad)'
}

function nodeLabelColor(status: SiteStatus): string {
  if (status === 'ok') return 'var(--map-node-ok-stroke)'
  if (status === 'warning') return 'var(--map-node-warn-stroke)'
  if (status === 'critical') return 'var(--map-node-critical-stroke)'
  return 'var(--map-node-lost-stroke)'
}

function nodeLabel(site: SiteGridItem): string | null {
  if (site.status === 'lost') return `失联`
  if (site.status === 'critical' && site.active_alerts > 0) return `${site.active_alerts} 告警`
  if (site.status === 'warning') return site.data_delay_label || '延迟'
  if (site.active_alerts > 0) return `${site.active_alerts} 告警`
  return null
}

function relativeTime(dateStr: string): string {
  const diffSec = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000)
  if (diffSec < 60) return `${diffSec}s前`
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m前`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h前`
  return `${Math.floor(diffSec / 86400)}d前`
}

function healthColor(score: number): string {
  if (score >= 90) return 'text-emerald-600 dark:text-emerald-300'
  if (score >= 75) return 'text-amber-600 dark:text-amber-300'
  if (score > 0) return 'text-rose-600 dark:text-rose-300'
  return 'text-slate-600 dark:text-slate-300'
}

function healthBar(score: number): string {
  if (score >= 90) return 'from-emerald-400 to-emerald-500'
  if (score >= 75) return 'from-amber-400 to-orange-500'
  if (score > 0) return 'from-rose-400 to-rose-500'
  return 'from-slate-600 to-slate-700'
}

const ALERT_BG: Record<string, string> = {
  disaster: 'bg-rose-500/5 border-rose-500/15 hover:bg-rose-500/[0.08]',
  high: 'bg-orange-500/5 border-orange-500/15 hover:bg-orange-500/[0.08]',
  average: 'bg-yellow-500/5 border-yellow-500/15 hover:bg-yellow-500/[0.08]',
  warning: 'bg-blue-500/5 border-blue-500/15 hover:bg-blue-500/[0.08]',
  information: 'bg-slate-500/5 border-slate-500/15 hover:bg-slate-500/[0.08]',
}

const ALERT_BAR: Record<string, string> = {
  disaster: 'bg-rose-500',
  high: 'bg-orange-500',
  average: 'bg-yellow-500',
  warning: 'bg-blue-500',
  information: 'bg-slate-500',
}

function severityToNum(s: string): string {
  const map: Record<string, string> = { disaster: '5', high: '4', average: '3', warning: '2', information: '1' }
  return map[s] ?? s
}

const GROUP_COLOR_MAP: Record<string, string> = {
  cyan: 'text-cyan-600 dark:text-cyan-400',
  blue: 'text-blue-600 dark:text-blue-400',
  violet: 'text-violet-600 dark:text-violet-400',
  orange: 'text-orange-600 dark:text-orange-400',
  emerald: 'text-emerald-600 dark:text-emerald-400',
  amber: 'text-amber-600 dark:text-amber-400',
}

function groupColorClass(color: string | null): string {
  if (!color) return 'text-slate-500 dark:text-slate-400'
  return GROUP_COLOR_MAP[color] ?? 'text-slate-500 dark:text-slate-400'
}

function coverageRateColor(rate: number): string {
  if (rate >= 90) return 'text-emerald-600 dark:text-emerald-300'
  if (rate >= 60) return 'text-amber-600 dark:text-amber-300'
  return 'text-orange-600 dark:text-orange-300'
}

/* ── Skeleton ─────────────────────────── */

function CardSkeleton() {
  return (
    <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-pulse">
      <div className="h-3 bg-slate-100 dark:bg-slate-800 rounded w-1/3 mb-4" />
      <div className="h-8 bg-slate-100 dark:bg-slate-800 rounded w-1/2 mb-3" />
      <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded w-2/3" />
    </div>
  )
}

function SiteCardSkeleton() {
  return (
    <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-4 animate-pulse">
      <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded w-1/2 mb-3" />
      <div className="h-3 bg-slate-100 dark:bg-slate-800 rounded w-1/3 mb-4" />
      <div className="h-6 bg-slate-100 dark:bg-slate-800 rounded w-1/4 mb-2" />
      <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full mb-3" />
      <div className="flex gap-3"><div className="h-3 bg-slate-100 dark:bg-slate-800 rounded w-1/3" /><div className="h-3 bg-slate-100 dark:bg-slate-800 rounded w-1/3" /><div className="h-3 bg-slate-100 dark:bg-slate-800 rounded w-1/3" /></div>
    </div>
  )
}

/* ── Topology Map ─────────────────────── */

const CENTER_POS = projectLatLng(31.49, 120.31)

function TopologyMap({
  sites,
  onSiteClick,
}: {
  sites: SiteGridItem[]
  onSiteClick: (siteId: string) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [hoveredSite, setHoveredSite] = useState<SiteGridItem | null>(null)
  const [mousePos, setMousePos] = useState<{ x: number; y: number }>({ x: 0, y: 0 })

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    setMousePos({ x: e.clientX - rect.left, y: e.clientY - rect.top })
  }, [])

  const handleMouseLeave = useCallback(() => {
    setHoveredSite(null)
  }, [])

  const tooltipStyle = useMemo((): React.CSSProperties => {
    const CARD_W = 210
    const CARD_H = 150
    const OFFSET = 14
    const containerW = containerRef.current?.clientWidth ?? 800
    const containerH = containerRef.current?.clientHeight ?? 600
    const goLeft = mousePos.x + CARD_W + OFFSET > containerW
    const goUp = mousePos.y + CARD_H + OFFSET > containerH
    return {
      left: goLeft ? mousePos.x - CARD_W - OFFSET : mousePos.x + OFFSET,
      top: goUp ? mousePos.y - CARD_H - OFFSET : mousePos.y + OFFSET,
    }
  }, [mousePos])

  const statusCfg: Record<SiteStatus, { dot: string; label: string; text: string }> = {
    ok: { dot: 'bg-emerald-500', label: '正常', text: 'text-emerald-600 dark:text-emerald-300' },
    warning: { dot: 'bg-amber-500', label: '延迟', text: 'text-amber-600 dark:text-amber-300' },
    critical: { dot: 'bg-orange-500', label: '告警', text: 'text-orange-600 dark:text-orange-300' },
    lost: { dot: 'bg-rose-500', label: '失联', text: 'text-rose-600 dark:text-rose-300' },
  }

  return (
    <div
      ref={containerRef}
      className="relative"
      style={{ aspectRatio: '774/569' }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <svg viewBox="0 0 774 569" className="w-full h-full" fill="none">
        {CHINA_MAP_PATHS.map((p) => (
          <path
            key={p.label}
            d={p.d}
            fill="var(--map-province-fill)"
            stroke="var(--map-province-stroke)"
            strokeWidth="var(--map-province-stroke-width)"
          />
        ))}

        {sites.map((site, i) => {
          const pos = getMapPos(site, i, sites.length)
          return (
            <line key={`line-${site.site_id}`}
              x1={CENTER_POS.x} y1={CENTER_POS.y} x2={pos.x} y2={pos.y}
              stroke={lineStroke(site.status)} strokeWidth="1.2" className="animate-dashflow"
            />
          )
        })}

        {/* Center Sentinel node */}
        <g transform={`translate(${CENTER_POS.x},${CENTER_POS.y})`}>
          <circle r="24" fill="none" stroke="var(--map-center-ring1)" strokeWidth="1" className="animate-ring-spin" />
          <circle r="34" fill="none" stroke="var(--map-center-ring2)" strokeWidth="1" className="animate-ring-spin-reverse" />
          <circle r="10" fill="var(--map-center-fill)" stroke="var(--map-center-stroke)" strokeWidth="1.5" />
          <text y="-18" textAnchor="middle" fill="var(--map-center-text)" fontSize="9" fontWeight="600">中心 Sentinel</text>
        </g>

        {/* Site nodes (drawn last so they appear on top) */}
        {sites.map((site, i) => {
          const pos = getMapPos(site, i, sites.length)
          const r = nodeRadius(site.level)
          const label = nodeLabel(site)
          const isLost = site.status === 'lost'
          const isBad = site.status === 'critical' || isLost
          const isHovered = hoveredSite?.site_id === site.site_id
          return (
            <g key={site.site_id} transform={`translate(${pos.x},${pos.y})`}
              className="cursor-pointer"
              onClick={() => onSiteClick(site.site_id)}
              onMouseEnter={() => setHoveredSite(site)}
              onMouseLeave={() => setHoveredSite(null)}
            >
              {isHovered && (
                <circle r={r * 1.8} fill="none" stroke={nodeStroke(site.status)} strokeWidth="1" opacity={0.25}
                  style={{ transition: 'r 0.2s ease, opacity 0.2s ease' }}
                />
              )}
              <circle r={isHovered ? r * 1.35 : r}
                fill={nodeFill(site.status)} stroke={nodeStroke(site.status)} strokeWidth={isLost ? 1.5 : 1.5}
                strokeDasharray={isLost ? '3 2' : undefined}
                className={isBad && !isHovered ? 'animate-blink' : undefined}
                style={{ transition: 'r 0.2s ease' }}
              />
              <circle r={r * 0.25} fill={nodeStroke(site.status)} opacity={isLost ? 0.5 : 1} />
              <text y={r + 14} textAnchor="middle" fill="var(--map-node-label)" fontSize="9">
                {site.site_name.replace(/机房$/, '')} · {site.level}
              </text>
              {label && !isHovered && (
                <text y={-(r + 6)} textAnchor="middle" fill={nodeLabelColor(site.status)} fontSize="8"
                  fontWeight={isBad ? '600' : undefined}
                >
                  {label}
                </text>
              )}
            </g>
          )
        })}
      </svg>

      {hoveredSite && (
        <div
          className="absolute z-50 pointer-events-none bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-lg shadow-xl p-3 w-[210px] animate-rise"
          style={{ ...tooltipStyle, animationDuration: '0.15s' }}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-slate-800 dark:text-slate-100 text-[13px] font-semibold truncate">{hoveredSite.site_name}</span>
            <span className="text-slate-400 dark:text-slate-500 text-[10px] font-mono flex-shrink-0 ml-1">{hoveredSite.level}</span>
          </div>
          <div className="flex items-center gap-1.5 mb-2">
            <span className={`w-1.5 h-1.5 rounded-full ${statusCfg[hoveredSite.status].dot} ${hoveredSite.status === 'lost' || hoveredSite.status === 'critical' ? 'animate-blink' : ''}`} />
            <span className={`${statusCfg[hoveredSite.status].text} text-[11px] font-medium`}>{statusCfg[hoveredSite.status].label}</span>
            <span className="text-slate-500 dark:text-slate-400 text-[10px] ml-auto">{hoveredSite.region}</span>
          </div>
          <div className="space-y-1.5 border-t border-slate-300/50 dark:border-slate-700/50 pt-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400 dark:text-slate-500 flex items-center gap-1">
                <svg viewBox="0 0 20 20" fill="currentColor" className="w-2.5 h-2.5"><path d="M10 2a6 6 0 00-6 6v3.586l-.707.707A1 1 0 004 14h12a1 1 0 00.707-1.707L16 11.586V8a6 6 0 00-6-6zm0 16a3 3 0 01-3-3h6a3 3 0 01-3 3z" /></svg>
                活跃告警
              </span>
              <span className={`font-mono font-medium ${hoveredSite.active_alerts > 0 ? 'text-rose-400' : 'text-slate-400 dark:text-slate-500'}`}>
                {hoveredSite.active_alerts}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400 dark:text-slate-500 flex items-center gap-1">
                <svg viewBox="0 0 20 20" fill="currentColor" className="w-2.5 h-2.5"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z" clipRule="evenodd" /></svg>
                健康分
              </span>
              <span className={`font-mono font-medium ${healthColor(hoveredSite.health_score)}`}>
                {hoveredSite.health_score || '—'}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400 dark:text-slate-500 flex items-center gap-1">
                <svg viewBox="0 0 20 20" fill="currentColor" className="w-2.5 h-2.5"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-6.414V6a1 1 0 10-2 0v6a1 1 0 00.293.707l2 2a1 1 0 001.414-1.414L11 11.586z" clipRule="evenodd" /></svg>
                最后同步
              </span>
              <span className="text-slate-400 dark:text-slate-500 font-mono">{hoveredSite.last_sync}</span>
            </div>
          </div>
        </div>
      )}

      <div className="absolute bottom-0 left-0 bg-white/90 dark:bg-[#0b1222]/90 border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-xl px-4 py-2.5 flex items-center gap-4 text-[11px] text-slate-400 dark:text-slate-500">
        <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-cyan-400" />中心节点</span>
        <span className="w-px h-3 bg-slate-300 dark:bg-slate-700" />
        <span className="flex items-center gap-1.5">
          <svg viewBox="0 0 20 20" fill="currentColor" className="w-2.5 h-2.5 text-slate-400 dark:text-slate-500"><path d="M10 2a1 1 0 011 1v1.323l3.954 1.582 1.599-.547a1 1 0 01.64 1.898l-1.004.343 1.123 3.656A1 1 0 0116.4 11.5H14a1 1 0 01-.95-1.323l1.004-3.268-3.054-1.222V7a1 1 0 01-2 0V5.778L6.946 4.955 3.893 6.003a1 1 0 11-.64-1.898l1.599-.547L9 2.323V3a1 1 0 011-1zM6 9.5a1 1 0 011 1v4a1 1 0 11-2 0v-4a1 1 0 011-1zm4 0a1 1 0 011 1v4a1 1 0 11-2 0v-4a1 1 0 011-1zm4 0a1 1 0 011 1v4a1 1 0 11-2 0v-4a1 1 0 011-1z" /></svg>
          实时同步链路
        </span>
        <span className="w-px h-3 bg-slate-300 dark:bg-slate-700" />
        <span className="flex items-center gap-1.5">
          <svg viewBox="0 0 20 20" fill="currentColor" className="w-2.5 h-2.5 text-amber-400"><path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" /></svg>
          数据延迟/失联
        </span>
      </div>
    </div>
  )
}

/* ── Alert Feed ───────────────────────── */

const SEVERITY_LABEL_MAP: Record<number, string> = {
  5: 'disaster', 4: 'high', 3: 'average', 2: 'warning', 1: 'information', 0: 'information',
}

function AlertFeed({
  alerts,
  paused,
  onTogglePause,
  totalAlerts,
  onAlertClick,
  onViewAll,
}: {
  alerts: Alert[]
  paused: boolean
  onTogglePause: () => void
  totalAlerts: number
  onAlertClick: (alertId: string) => void
  onViewAll: () => void
}) {
  return (
    <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 flex flex-col max-h-[480px] animate-rise" style={{ animationDelay: '.35s' }}>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-section flex items-center gap-2">
          <svg viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5 text-cyan-400">
            <path d="M10 2a1 1 0 011 1v1.323l3.954 1.582 1.599-.547a1 1 0 01.64 1.898l-1.004.343 1.123 3.656A1 1 0 0116.4 11.5H3.6a1 1 0 01-.917-1.245l1.123-3.656-1.004-.343a1 1 0 01.64-1.898l1.599.547L9 4.323V3a1 1 0 011-1zM9 13v2a1 1 0 002 0v-2H9z" />
          </svg>
          实时告警流
        </h2>
        <button onClick={onTogglePause} className="text-[11px] text-slate-400 dark:text-slate-500 hover:text-cyan-400 transition flex items-center gap-1">
          {paused ? (
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-2.5 h-2.5"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" /></svg>
          ) : (
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-2.5 h-2.5"><path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM7 8a1 1 0 012 0v4a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v4a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" /></svg>
          )}
          {paused ? '继续' : '暂停'}
        </button>
      </div>

      <div className="space-y-2.5 overflow-y-auto scrollbar-hide flex-1 pr-1">
        {alerts.length === 0 ? (
          <div className="text-center text-slate-400 dark:text-slate-500 text-body py-8">暂无告警</div>
        ) : (
          alerts.map((alert, i) => {
            const sevKey = SEVERITY_LABEL_MAP[alert.severity] ?? 'information'
            const sevStyle = SEVERITY_STYLES[sevKey] ?? { bg: 'bg-slate-500/10', text: 'text-slate-300 dark:text-slate-600', border: 'border-slate-500/30' }
            return (
              <div key={alert.alert_id}
                className={`flex gap-3 p-3 rounded-xl border transition cursor-pointer animate-rise ${ALERT_BG[sevKey] ?? ALERT_BG.information}`}
                style={{ animationDelay: `${i * 0.05}s` }}
                onClick={() => onAlertClick(alert.alert_id)}
              >
                <div className={`flex-shrink-0 w-1 rounded-full ${ALERT_BAR[sevKey] ?? ALERT_BAR.information}`} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`${sevStyle.bg} ${sevStyle.text} ${sevStyle.border} text-[10px] px-1.5 py-0.5 rounded font-medium border`}>
                      {alert.severity_label}
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500">{alert.site_name}</span>
                    <span className="text-[10px] text-slate-300 dark:text-slate-600 font-mono ml-auto">{relativeTime(alert.last_seen_at)}</span>
                  </div>
                  <div className="text-body text-slate-700 dark:text-slate-200 font-medium truncate">
                    {alert.host ?? '—'}
                    {alert.host_ip && <span className="text-slate-400 dark:text-slate-500 ml-1">{alert.host_ip}</span>}
                     · {alert.message ?? alert.item_key ?? '未知告警'}
                  </div>
                  {alert.message && (
                    <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 truncate">
                      {alert.message} · 已持续 {Math.floor(alert.duration_seconds / 60)}m
                    </div>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>

      <button onClick={onViewAll} className="mt-3 text-center text-[12px] text-cyan-600 dark:text-cyan-400 hover:text-cyan-500 dark:hover:text-cyan-600 dark:text-cyan-300 transition py-2 border-t border-slate-200/60 dark:border-slate-800/60 w-full">
        查看全部 {totalAlerts} 条告警 →
      </button>
    </div>
  )
}

/* ── Site Card ────────────────────────── */

function SiteCard({ site, onClick }: { site: SiteGridItem; onClick: () => void }) {
  const st = STATUS_STYLES[site.status]
  const isBad = site.status === 'critical' || site.status === 'lost'
  return (
    <div
      className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-4 hover:border-slate-300 dark:hover:border-slate-700 transition cursor-pointer animate-rise"
      onClick={onClick}
    >
      <div className="flex items-start justify-between mb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-slate-800 dark:text-slate-100 font-semibold text-[14px]">{site.site_name}</span>
            <span className="text-caption px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 font-medium">{site.level}</span>
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{site.region} · {site.total_hosts} 台主机</div>
        </div>
        <div className={`flex items-center gap-1.5 ${st.bg} ${st.border} border rounded-full px-2 py-1`}>
          <span className={`w-1.5 h-1.5 rounded-full ${st.dot} ${isBad ? 'animate-blink' : ''}`} />
          <span className={`${st.text} text-[10px] font-medium`}>{site.status_label}</span>
        </div>
      </div>

      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] text-slate-400 dark:text-slate-500">健康评分</span>
        <span className={`font-mono text-[15px] font-bold ${healthColor(site.health_score)}`}>
          {site.health_score || '—'}
        </span>
      </div>
      <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mb-3">
        <div className={`h-full bg-gradient-to-r ${healthBar(site.health_score)} rounded-full transition-all`}
          style={{ width: `${site.health_score}%` }} />
      </div>

      <div className="flex items-center justify-between text-[11px]">
        <div className="flex items-center gap-1 text-slate-400 dark:text-slate-500">
          <svg viewBox="0 0 20 20" fill="currentColor" className="w-2 h-2"><path d="M10 2a6 6 0 00-6 6v3.586l-.707.707A1 1 0 004 14h12a1 1 0 00.707-1.707L16 11.586V8a6 6 0 00-6-6zm0 16a3 3 0 01-3-3h6a3 3 0 01-3 3z" /></svg>
          <span className={`font-mono ${site.active_alerts > 0 ? 'text-rose-600 dark:text-rose-300 font-medium' : 'text-slate-400 dark:text-slate-500'}`}>{site.active_alerts}</span> 告警
        </div>
        <div className="flex items-center gap-1 text-slate-400 dark:text-slate-500">
          <svg viewBox="0 0 20 20" fill="currentColor" className="w-2 h-2"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z" clipRule="evenodd" /></svg>
          <span className="font-mono">{site.last_sync}</span>
        </div>
        <div className="flex items-center gap-1 text-slate-400 dark:text-slate-500">
          <svg viewBox="0 0 20 20" fill="currentColor" className="w-2 h-2"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-6.414V6a1 1 0 10-2 0v6a1 1 0 00.293.707l2 2a1 1 0 001.414-1.414L11 11.586z" clipRule="evenodd" /></svg>
          {site.data_delay_label}
        </div>
      </div>
    </div>
  )
}

/* ── Trend Chart ──────────────────────── */

function TrendChart({ data }: { data: TrendResponse }) {
  const maxVal = Math.max(1, ...data.points.map(p => Math.max(p.new_alerts, p.recovered_alerts)))
  return (
    <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-6 animate-rise">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-section">7 天告警趋势</h2>
        <div className="flex items-center gap-4 text-[11px]">
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />新增告警 <span className="font-mono text-slate-600 dark:text-slate-300">{data.total_new}</span></span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />已恢复 <span className="font-mono text-slate-600 dark:text-slate-300">{data.total_recovered}</span></span>
        </div>
      </div>

      <div className="flex items-end gap-3 h-40">
        {data.points.map(point => (
          <div key={point.date} className="flex-1 flex flex-col items-center gap-1">
            <div className="w-full flex items-end gap-0.5 h-32">
              <div className="flex-1 flex flex-col justify-end">
                <span className="text-[9px] text-rose-600 dark:text-rose-300 font-mono text-center mb-0.5">{point.new_alerts || ''}</span>
                <div className="bg-rose-500/80 rounded-t-sm transition-all"
                  style={{ height: `${(point.new_alerts / maxVal) * 100}%`, minHeight: point.new_alerts > 0 ? 4 : 0 }} />
              </div>
              <div className="flex-1 flex flex-col justify-end">
                <span className="text-[9px] text-emerald-600 dark:text-emerald-300 font-mono text-center mb-0.5">{point.recovered_alerts || ''}</span>
                <div className="bg-emerald-500/80 rounded-t-sm transition-all"
                  style={{ height: `${(point.recovered_alerts / maxVal) * 100}%`, minHeight: point.recovered_alerts > 0 ? 4 : 0 }} />
              </div>
            </div>
            <span className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">{point.date_label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ── Main Component ───────────────────── */

function Overview() {
  const navigate = useNavigate()
  const [summary, setSummary] = useState<OverviewSummary | null>(null)
  const [distribution, setDistribution] = useState<AlertDistribution[]>([])
  const [siteGrid, setSiteGrid] = useState<SiteGridResponse | null>(null)
  const [trend, setTrend] = useState<TrendResponse | null>(null)
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [totalAlertCount, setTotalAlertCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [feedPaused, setFeedPaused] = useState(false)
  const [siteFilter, setSiteFilter] = useState<SiteFilter>('all')
  const [groupSummaries, setGroupSummaries] = useState<GroupSummary[]>([])

  const fetchAll = useCallback(async () => {
    try {
      const [s, d, sg, t, al, cov] = await Promise.all([
        getOverviewSummary(),
        getAlertDistribution(),
        getSiteGrid(),
        getTrend(7),
        listAlerts({ status: 'problem', page_size: 15, sort_by: 'last_seen_at', sort_order: 'desc' }),
        getGroupedCoverageOverview(),
      ])
      setSummary(s)
      setDistribution(d)
      setSiteGrid(sg)
      setTrend(t)
      setGroupSummaries(cov.group_summaries ?? [])
      if (!feedPaused) {
        setAlerts(al.items)
        setTotalAlertCount(al.total)
      }
    } catch {
      // keep stale data on error
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [feedPaused])

  const fetchSummaryOnly = useCallback(async () => {
    try {
      const [s, al] = await Promise.all([
        getOverviewSummary(),
        feedPaused ? Promise.resolve(null) : listAlerts({ status: 'problem', page_size: 15, sort_by: 'last_seen_at', sort_order: 'desc' }),
      ])
      setSummary(s)
      if (!feedPaused && al) {
        setAlerts(al.items)
        setTotalAlertCount(al.total)
      }
    } catch {
      // keep stale data
    }
  }, [feedPaused])

  useEffect(() => {
    fetchAll()
  }, [fetchAll])

  useEffect(() => {
    const interval = setInterval(fetchSummaryOnly, 30000)
    return () => clearInterval(interval)
  }, [fetchSummaryOnly])

  const filteredSites = useMemo(() => {
    if (!siteGrid) return []
    switch (siteFilter) {
      case 'alerting': return siteGrid.sites.filter(s => s.active_alerts > 0)
      case 'critical': return siteGrid.sites.filter(s => s.status === 'critical' || s.status === 'lost')
      default: return siteGrid.sites
    }
  }, [siteGrid, siteFilter])

  const handleRefresh = () => {
    setRefreshing(true)
    fetchAll()
  }

  const severityTopKeys = distribution.length > 0
    ? distribution.filter(d => d.count > 0).map(d => d.severity)
    : Object.entries(summary?.alerts_by_severity ?? {})
        .filter(([, v]) => v > 0)
        .sort((a, b) => {
          const order = ['disaster', 'high', 'average', 'warning', 'information']
          return order.indexOf(a[0]) - order.indexOf(b[0])
        })
        .map(([k]) => k)

  const severityCounts = summary?.alerts_by_severity ?? {}
  const severityLabelMap: Record<string, string> = {
    disaster: '灾难', high: '严重', average: '警告', warning: '提醒', information: '信息',
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-10" />
        <div className="grid grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => <CardSkeleton key={i} />)}
        </div>
        <div className="grid grid-cols-12 gap-4">
          <div className="col-span-8"><CardSkeleton /></div>
          <div className="col-span-4"><CardSkeleton /></div>
        </div>
        <div className="grid grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => <SiteCardSkeleton key={i} />)}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-end justify-between animate-rise" style={{ animationDelay: '.02s' }}>
        <div>
          <h1 className="text-slate-800 dark:text-slate-100 text-page-title">全局态势总览</h1>
          <p className="text-slate-400 dark:text-slate-500 text-body mt-1">
            实时汇聚 <span className="text-cyan-600 dark:text-cyan-400 font-mono">{summary?.total_sites ?? 0}</span> 个站点
            {' · '}
            <span className="text-slate-600 dark:text-slate-300 font-mono">{(summary?.total_hosts ?? 0).toLocaleString()}</span> 台主机
            {summary?.avg_delay_minutes != null && (
              <>
                {' · 最后同步 '}
                <span className="text-slate-400 dark:text-slate-500">{summary.avg_delay_minutes} 分钟前</span>
              </>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg p-0.5 text-[12px]">
            {([['all', '全部站点'], ['alerting', '仅告警'], ['critical', '仅异常']] as [SiteFilter, string][]).map(([key, label]) => (
              <button key={key}
                className={`px-3 py-1.5 rounded-md transition ${siteFilter === key ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 font-medium' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'}`}
                onClick={() => setSiteFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            className="px-3.5 py-2 rounded-lg bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 text-body transition flex items-center gap-2"
            onClick={handleRefresh}
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`}>
              <path fillRule="evenodd" d="M4 2a1 1 0 011 1v2.101a7.002 7.002 0 0111.601 2.566 1 1 0 11-1.885.666A5.002 5.002 0 005.999 7H9a1 1 0 010 2H4a1 1 0 01-1-1V3a1 1 0 011-1zm.008 9.057a1 1 0 011.276.61A5.002 5.002 0 0014.001 13H11a1 1 0 110-2h5a1 1 0 011 1v5a1 1 0 11-2 0v-2.101a7.002 7.002 0 01-11.601-2.566 1 1 0 01.61-1.276z" clipRule="evenodd" />
            </svg>
            刷新
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-5 gap-4">
        {/* 1. Active Alerts */}
        <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-rise" style={{ animationDelay: '.05s' }}>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-slate-400 dark:text-slate-500 text-[12px]">
              <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-rose-400"><path d="M10 2a6 6 0 00-6 6v3.586l-.707.707A1 1 0 004 14h12a1 1 0 00.707-1.707L16 11.586V8a6 6 0 00-6-6zm0 16a3 3 0 01-3-3h6a3 3 0 01-3 3z" /></svg>
              活跃告警
            </div>
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3 text-rose-400"><path fillRule="evenodd" d="M12 7a1 1 0 110-2h5a1 1 0 011 1v5a1 1 0 11-2 0V8.414l-4.293 4.293a1 1 0 01-1.414 0L8 10.414l-4.293 4.293a1 1 0 01-1.414-1.414l5-5a1 1 0 011.414 0L11 10.586 14.586 7H12z" clipRule="evenodd" /></svg>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-slate-800 dark:text-slate-100">{summary?.active_alerts ?? 0}</span>
            {summary && summary.new_alerts_24h > 0 && (
              <span className="text-[11px] text-rose-600 dark:text-rose-300 font-mono">+{summary.new_alerts_24h}</span>
            )}
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px]">
            {severityTopKeys.slice(0, 4).map(key => {
              const style = SEVERITY_STYLES[key]
              if (!style) return null
              const count = severityCounts[key] ?? 0
              return (
                <button key={key}
                  className={`${style.bg} ${style.text} ${style.border} font-mono px-1.5 py-0.5 rounded border cursor-pointer hover:opacity-80 transition`}
                  onClick={() => navigate(`/alerts?severity=${severityToNum(key)}`)}
                >
                  {severityLabelMap[key] ?? key} {count}
                </button>
              )
            })}
          </div>
        </div>

        {/* 2. Sites */}
        <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-rise" style={{ animationDelay: '.1s' }}>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-slate-400 dark:text-slate-500 text-[12px]">
              <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-cyan-400"><path fillRule="evenodd" d="M2 5a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 01-2 2H4a2 2 0 01-2-2V5zm2 0h12v2H4V5zm-2 6a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 01-2 2H4a2 2 0 01-2-2v-2zm2 0h12v2H4v-2z" clipRule="evenodd" /></svg>
              接入站点
            </div>
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3 text-emerald-400"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" /></svg>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-slate-800 dark:text-slate-100">{summary?.active_sites ?? 0}</span>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">/ {summary?.total_sites ?? 0} 规划</span>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
            <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />正常 {summary?.normal_sites ?? 0}</span>
            <span className="flex items-center gap-1 ml-2"><span className="w-1.5 h-1.5 rounded-full bg-amber-400" />延迟 {summary?.warning_sites ?? 0}</span>
            <span className="flex items-center gap-1 ml-2"><span className="w-1.5 h-1.5 rounded-full bg-rose-400" />失联 {summary?.lost_sites ?? 0}</span>
          </div>
        </div>

        {/* 3. Avg Delay */}
        <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-rise" style={{ animationDelay: '.15s' }}>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-slate-400 dark:text-slate-500 text-[12px]">
              <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-amber-400"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z" clipRule="evenodd" /></svg>
              平均同步延迟
            </div>
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3 text-emerald-400"><path fillRule="evenodd" d="M12 13a1 1 0 100 2h5a1 1 0 001-1V9a1 1 0 10-2 0v2.586l-4.293-4.293a1 1 0 00-1.414 0L8 9.586 3.707 5.293a1 1 0 00-1.414 1.414l5 5a1 1 0 001.414 0L11 9.414 14.586 13H12z" clipRule="evenodd" /></svg>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-slate-800 dark:text-slate-100">
              {summary?.avg_delay_minutes != null ? summary.avg_delay_minutes.toFixed(1) : '—'}
            </span>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">分钟</span>
          </div>
          <div className="mt-3 text-[11px] text-slate-400 dark:text-slate-500">
            SLA ≤ 10 min · 达标率 <span className="text-emerald-600 dark:text-emerald-300 font-mono">
              {summary?.avg_delay_minutes != null && summary.avg_delay_minutes <= 10 ? '100%' : '—'}
            </span>
          </div>
        </div>

        {/* 4. Coverage (grouped) */}
        <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-rise flex flex-col" style={{ animationDelay: '.2s' }}>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-slate-400 dark:text-slate-500 text-[12px]">
              <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-violet-400"><path d="M5 3a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2V5a2 2 0 00-2-2H5zM5 11a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2v-2a2 2 0 00-2-2H5zM11 5a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V5zM11 13a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" /></svg>
              监控覆盖达标
            </div>
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3 text-emerald-400"><path fillRule="evenodd" d="M12 7a1 1 0 110-2h5a1 1 0 011 1v5a1 1 0 11-2 0V8.414l-4.293 4.293a1 1 0 01-1.414 0L8 10.414l-4.293 4.293a1 1 0 01-1.414-1.414l5-5a1 1 0 011.414 0L11 10.586 14.586 7H12z" clipRule="evenodd" /></svg>
          </div>
          {groupSummaries.length > 0 ? (
            <>
              <div className="flex items-baseline gap-2 mb-3">
                <span className={`font-mono text-3xl font-bold ${coverageRateColor(summary?.coverage_rate ?? 0)}`}>
                  {summary?.coverage_rate?.toFixed(1) ?? '—'}
                </span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500">%</span>
              </div>
              <div className="flex-1 space-y-1.5 overflow-y-auto scrollbar-hide">
                {groupSummaries.map((group) => (
                  <button
                    key={group.group_id}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-200/50 dark:hover:bg-slate-800/50 transition text-left group cursor-pointer"
                    onClick={() => navigate(`/coverage?group=${encodeURIComponent(group.group_name)}`)}
                  >
                    <span className={`w-2 h-2 rounded-full flex-shrink-0 ${groupColorClass(group.color).replace('text-', 'bg-')}`} />
                    <span className="text-[12px] text-slate-700 dark:text-slate-300 truncate flex-1 min-w-0 group-hover:text-slate-800 dark:group-hover:text-slate-100 transition">
                      {group.group_display_name}
                    </span>
                    <span className={`font-mono text-[12px] font-semibold ${coverageRateColor(group.avg_coverage_rate)}`}>
                      {group.avg_coverage_rate.toFixed(0)}%
                    </span>
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 flex-shrink-0">{group.category_count}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-3xl font-bold text-slate-800 dark:text-slate-100">{summary?.coverage_rate?.toFixed(1) ?? '—'}</span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500">%</span>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-violet-400 to-fuchsia-500 rounded-full transition-all"
                    style={{ width: `${summary?.coverage_rate ?? 0}%` }} />
                </div>
                <span className="text-[11px] text-slate-400 dark:text-slate-500 font-mono">{summary?.coverage_gaps ?? 0} 缺口</span>
              </div>
            </>
          )}
        </div>

        {/* 5. Recovered Today */}
        <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-rise" style={{ animationDelay: '.25s' }}>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-slate-400 dark:text-slate-500 text-[12px]">
              <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-sky-400"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" /></svg>
              今日恢复
            </div>
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3 text-sky-400"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" /></svg>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold text-slate-800 dark:text-slate-100">{summary?.recovered_alerts_24h ?? 0}</span>
          </div>
          {summary && (
            <div className="mt-3 text-[11px] text-slate-400 dark:text-slate-500">
              较新增{' '}
              <span className={`font-mono ${summary.recovered_alerts_24h >= summary.new_alerts_24h ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'}`}>
                {summary.recovered_alerts_24h - summary.new_alerts_24h >= 0
                  ? `+${summary.recovered_alerts_24h - summary.new_alerts_24h}`
                  : `${summary.recovered_alerts_24h - summary.new_alerts_24h}`}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Map + Alert Feed */}
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-8 bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-6 animate-rise" style={{ animationDelay: '.3s' }}>
          <div className="flex items-center justify-between mb-1">
            <div>
              <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-section">全国站点态势</h2>
              <p className="text-slate-400 dark:text-slate-500 text-[12px] mt-0.5">点击节点查看站点详情 · 数据新鲜度实时标注</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500">
              <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-400" />正常</span>
              <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-amber-400" />延迟</span>
              <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-rose-400" />告警/失联</span>
            </div>
          </div>
          {filteredSites.length > 0 ? (
            <TopologyMap sites={filteredSites} onSiteClick={(id) => navigate(`/sites/${id}`)} />
          ) : (
            <div className="text-center text-slate-400 dark:text-slate-500 text-body py-16" style={{ aspectRatio: '16/10' }}>请先注册站点</div>
          )}
        </div>

        <div className="col-span-4">
          <AlertFeed
            alerts={alerts}
            paused={feedPaused}
            onTogglePause={() => setFeedPaused(p => !p)}
            totalAlerts={totalAlertCount}
            onAlertClick={(id) => navigate(`/alerts/${encodeURIComponent(id)}`)}
            onViewAll={() => navigate('/alerts')}
          />
        </div>
      </div>

      {/* Site Health Grid */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-section">站点健康概览</h2>
          <button onClick={() => navigate('/sync')} className="text-[12px] text-cyan-600 dark:text-cyan-400 hover:text-cyan-500 dark:hover:text-cyan-600 dark:text-cyan-300 transition">
            同步监控详情 →
          </button>
        </div>
        {filteredSites.length > 0 ? (
          <div className="grid grid-cols-4 gap-4">
            {filteredSites.map((site) => (
              <SiteCard key={site.site_id} site={site} onClick={() => navigate(`/sites/${site.site_id}`)} />
            ))}
          </div>
        ) : (
          <div className="text-center text-slate-400 dark:text-slate-500 text-body py-12 bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl">
            {siteGrid && siteGrid.sites.length === 0 ? '请先注册站点' : '没有符合条件的站点'}
          </div>
        )}
      </div>

      {/* 7-Day Trend */}
      {trend && trend.points.length > 0 && <TrendChart data={trend} />}
    </div>
  )
}

export default Overview
