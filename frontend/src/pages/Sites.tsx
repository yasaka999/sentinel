import { useState, useEffect, useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Site, SiteSyncStatus, SiteCreateInput, SiteListParams } from '../types/site'
import { listSites, createSite, getSiteSyncStatus, deleteSite, getExporterConfig, getExporterScript, getExporterShellScript } from '../api/sites'
import { downloadBlob } from '../utils/download'

function formatRelativeTime(dateStr: string | null): string {
  if (!dateStr) return '从未'
  const now = Date.now()
  const date = new Date(dateStr).getTime()
  const diffMs = now - date
  if (diffMs < 0) return '即将'
  const seconds = Math.floor(diffMs / 1000)
  if (seconds < 60) return '刚刚'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}小时前`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}天前`
  const months = Math.floor(days / 30)
  if (months < 12) return `${months}个月前`
  return `${Math.floor(months / 12)}年前`
}

function getDelayColor(minutes: number | null): string {
  if (minutes === null) return 'text-slate-400 dark:text-slate-500'
  if (minutes <= 30) return 'text-emerald-600 dark:text-emerald-300'
  if (minutes <= 120) return 'text-amber-600 dark:text-amber-300'
  return 'text-rose-600 dark:text-rose-300'
}

function getDelayText(minutes: number | null): string {
  if (minutes === null) return '无数据'
  if (minutes < 1) return '<1分钟'
  if (minutes < 60) return `${Math.round(minutes)}分钟`
  const hours = Math.floor(minutes / 60)
  const remMin = Math.round(minutes % 60)
  return remMin > 0 ? `${hours}小时${remMin}分钟` : `${hours}小时`
}

const statusConfig: Record<Site['status'], { dot: string; text: string; label: string; bg: string }> = {
  active: {
    dot: 'bg-emerald-400',
    text: 'text-emerald-600 dark:text-emerald-300',
    bg: 'bg-emerald-500/10 border-emerald-500/20',
    label: '活跃',
  },
  inactive: {
    dot: 'bg-amber-400',
    text: 'text-amber-600 dark:text-amber-300',
    bg: 'bg-amber-500/10 border-amber-500/20',
    label: '停用',
  },
  decommissioned: {
    dot: 'bg-rose-400',
    text: 'text-rose-600 dark:text-rose-300',
    bg: 'bg-rose-500/10 border-rose-500/20',
    label: '退役',
  },
}

const statusOptions: { value: Site['status'] | ''; label: string }[] = [
  { value: '', label: '全部状态' },
  { value: 'active', label: '活跃' },
  { value: 'inactive', label: '停用' },
  { value: 'decommissioned', label: '退役' },
]

interface CreateResult {
  siteId: string
  siteToken: string
  siteName: string
}

function SiteCard({
  site,
  syncStatus,
  onClick,
  onDelete,
  onDownload,
}: {
  site: Site
  syncStatus: SiteSyncStatus | null
  onClick: () => void
  onDelete: () => void
  onDownload: () => void
}) {
  const st = statusConfig[site.status]

  return (
    <div
      onClick={onClick}
      className="bg-white dark:bg-[#0b1222] rounded-2xl p-5 hover:border-slate-300 dark:hover:border-slate-700 transition cursor-pointer border border-slate-200 dark:border-[rgba(148,163,184,0.10)] animate-rise relative group"
    >
      <div className="absolute top-3 right-3 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition">
        <button
          onClick={(e) => {
            e.stopPropagation()
            onDownload()
          }}
          className="p-1.5 rounded-lg text-slate-300 dark:text-slate-600 hover:text-cyan-400 hover:bg-cyan-500/10 transition"
          title="下载导出脚本"
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
            <path d="M10.75 2.75a.75.75 0 00-1.5 0v8.614L6.295 8.235a.75.75 0 10-1.09 1.03l4.25 4.5a.75.75 0 001.09 0l4.25-4.5a.75.75 0 00-1.09-1.03l-2.955 3.129V2.75z" />
            <path d="M3.5 12.75a.75.75 0 00-1.5 0v2.5A2.75 2.75 0 004.75 18h10.5A2.75 2.75 0 0018 15.25v-2.5a.75.75 0 00-1.5 0v2.5c0 .69-.56 1.25-1.25 1.25H4.75c-.69 0-1.25-.56-1.25-1.25v-2.5z" />
          </svg>
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation()
            onDelete()
          }}
          className="p-1.5 rounded-lg text-slate-300 dark:text-slate-600 hover:text-rose-400 hover:bg-rose-500/10 transition"
          title="删除站点"
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
            <path
              fillRule="evenodd"
              d="M8.75 1A2.75 2.75 0 006 3.75v.443c-.795.077-1.584.174-2.365.298a.75.75 0 10.23 1.482l.149-.022.841 10.518A2.75 2.75 0 007.596 19h4.807a2.75 2.75 0 002.742-2.53l.841-10.52.149.023a.75.75 0 00.23-1.482A41.03 41.03 0 0014 4.193v-.443A2.75 2.75 0 0011.25 1h-2.5zM10 4c.84 0 1.673.025 2.5.075v-.325c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4z"
              clipRule="evenodd"
            />
          </svg>
        </button>
      </div>
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl border flex items-center justify-center ${st.bg}`}
          >
            <svg className={`w-4 h-4 ${st.text}`} viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M2 5a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 01-2 2H4a2 2 0 01-2-2V5zm14 1a1 1 0 11-2 0 1 1 0 012 0zM2 13a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 01-2 2H4a2 2 0 01-2-2v-2zm14 1a1 1 0 11-2 0 1 1 0 012 0z"
                clipRule="evenodd"
              />
            </svg>
          </div>
          <div>
            <div className="text-slate-800 dark:text-slate-100 font-semibold text-[14px]">{site.name}</div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">{site.id}</div>
          </div>
        </div>
        <span className={`flex items-center gap-1.5 px-2 py-1 rounded-full bg-slate-200/60 dark:bg-slate-800/60 border border-slate-300/40 dark:border-slate-700/40`}>
          <span
            className={`w-1.5 h-1.5 rounded-full ${st.dot} ${site.status !== 'active' ? 'animate-blink' : ''}`}
          />
          <span className={`${st.text} text-[10px] font-medium`}>{st.label}</span>
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 text-[11px] mb-3">
        <div>
          <span className="text-slate-400 dark:text-slate-500">区域: </span>
          <span className="text-slate-300 dark:text-slate-600">{site.region ?? '—'}</span>
        </div>
        <div>
          <span className="text-slate-400 dark:text-slate-500">联系人: </span>
          <span className="text-slate-300 dark:text-slate-600">{site.contact ?? '—'}</span>
        </div>
        <div>
          <span className="text-slate-400 dark:text-slate-500">Zabbix: </span>
          <span className="text-slate-300 dark:text-slate-600">{site.zabbix_version ?? '—'}</span>
        </div>
        <div>
          <span className="text-slate-400 dark:text-slate-500">Bundle: </span>
          <span className="text-slate-300 dark:text-slate-600 font-mono">#{site.last_bundle_seq}</span>
        </div>
      </div>

      <div className="flex items-center justify-between pt-3 border-t border-slate-200/60 dark:border-slate-800/60 text-[11px]">
        <span className="text-slate-400 dark:text-slate-500">
          最后导入 <span className="text-slate-400 dark:text-slate-500">{formatRelativeTime(site.last_import_at)}</span>
        </span>
        <div className="flex items-center gap-3">
          {syncStatus && (
            <span className={`${getDelayColor(syncStatus.data_delay_minutes)} font-mono`}>
              {getDelayText(syncStatus.data_delay_minutes)}
            </span>
          )}
          {syncStatus && (
            <span className="text-slate-400 dark:text-slate-500">
              包数 <span className="text-slate-300 dark:text-slate-600 font-mono">{syncStatus.today_package_count ?? 0}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

const CITY_PRESETS: { name: string; lat: number; lng: number }[] = [
  { name: '北京', lat: 39.90, lng: 116.40 },
  { name: '上海', lat: 31.23, lng: 121.47 },
  { name: '天津', lat: 39.08, lng: 117.20 },
  { name: '重庆', lat: 29.56, lng: 106.55 },
  { name: '哈尔滨', lat: 45.80, lng: 126.53 },
  { name: '长春', lat: 43.88, lng: 125.32 },
  { name: '沈阳', lat: 41.80, lng: 123.43 },
  { name: '呼和浩特', lat: 40.82, lng: 111.66 },
  { name: '石家庄', lat: 38.04, lng: 114.51 },
  { name: '太原', lat: 37.87, lng: 112.55 },
  { name: '济南', lat: 36.65, lng: 117.00 },
  { name: '郑州', lat: 34.76, lng: 113.62 },
  { name: '西安', lat: 34.27, lng: 108.95 },
  { name: '兰州', lat: 36.06, lng: 103.83 },
  { name: '银川', lat: 38.47, lng: 106.27 },
  { name: '西宁', lat: 36.62, lng: 101.78 },
  { name: '乌鲁木齐', lat: 43.82, lng: 87.62 },
  { name: '成都', lat: 30.57, lng: 104.07 },
  { name: '昆明', lat: 25.04, lng: 102.71 },
  { name: '贵阳', lat: 26.65, lng: 106.71 },
  { name: '拉萨', lat: 29.65, lng: 91.13 },
  { name: '武汉', lat: 30.35, lng: 114.30 },
  { name: '长沙', lat: 28.23, lng: 112.94 },
  { name: '南昌', lat: 28.68, lng: 115.86 },
  { name: '合肥', lat: 31.82, lng: 117.27 },
  { name: '南京', lat: 32.06, lng: 118.80 },
  { name: '杭州', lat: 30.27, lng: 120.15 },
  { name: '福州', lat: 26.08, lng: 119.30 },
  { name: '广州', lat: 23.13, lng: 113.26 },
  { name: '海口', lat: 20.02, lng: 110.35 },
  { name: '台北', lat: 25.03, lng: 121.52 },
  { name: '香港', lat: 22.32, lng: 114.17 },
  { name: '澳门', lat: 22.20, lng: 113.55 },
  { name: '无锡', lat: 31.49, lng: 120.31 },
  { name: '深圳', lat: 22.54, lng: 114.06 },
]

function CreateSiteModal({
  onClose,
  onSuccess,
}: {
  onClose: () => void
  onSuccess: (result: CreateResult) => void
}) {
  const [name, setName] = useState('')
  const [region, setRegion] = useState('')
  const [contact, setContact] = useState('')
  const [zabbixVersion, setZabbixVersion] = useState('')
  const [mapLat, setMapLat] = useState('')
  const [mapLng, setMapLng] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      if (!name.trim()) return
      setLoading(true)
      setError(null)
      try {
        const input: SiteCreateInput = { name: name.trim() }
        if (region.trim()) input.region = region.trim()
        if (contact.trim()) input.contact = contact.trim()
        if (zabbixVersion.trim()) input.zabbix_version = zabbixVersion.trim()
        const lat = parseFloat(mapLat)
        const lng = parseFloat(mapLng)
        if (!isNaN(lat) && !isNaN(lng)) {
          input.map_lat = lat
          input.map_lng = lng
        }
        const site = await createSite(input)
        onSuccess({ siteId: site.id, siteToken: site.site_token, siteName: site.name })
      } catch (err) {
        setError(err instanceof Error ? err.message : '创建失败，请重试')
      } finally {
        setLoading(false)
      }
    },
    [name, region, contact, zabbixVersion, mapLat, mapLng, onSuccess],
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-white dark:bg-[#0b1222] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-2xl p-6 w-[440px] animate-rise shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-slate-800 dark:text-slate-100 text-section">新建站点</h2>
          <button
            onClick={onClose}
            className="text-slate-400 dark:text-slate-500 hover:text-slate-300 dark:hover:text-slate-600 transition p-1"
          >
            <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
              <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">
              站点名称 <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="如: 上海机房"
              className="w-full bg-slate-50 dark:bg-[#060b18] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-lg px-3 py-2.5 text-[13px] text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition"
              required
              autoFocus
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">区域</label>
            <input
              type="text"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              placeholder="如: 华东"
              className="w-full bg-slate-50 dark:bg-[#060b18] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-lg px-3 py-2.5 text-[13px] text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">联系人</label>
            <input
              type="text"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder="如: 张三 / 运维组"
              className="w-full bg-slate-50 dark:bg-[#060b18] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-lg px-3 py-2.5 text-[13px] text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">Zabbix 版本</label>
            <input
              type="text"
              value={zabbixVersion}
              onChange={(e) => setZabbixVersion(e.target.value)}
              placeholder="如: 6.0 LTS"
              className="w-full bg-slate-50 dark:bg-[#060b18] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-lg px-3 py-2.5 text-[13px] text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">地图定位（可选）</label>
            <select
              onChange={(e) => {
                const preset = CITY_PRESETS.find((c) => c.name === e.target.value)
                if (preset) {
                  setMapLat(String(preset.lat))
                  setMapLng(String(preset.lng))
                }
              }}
              className="w-full bg-slate-50 dark:bg-[#060b18] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-lg px-3 py-2.5 text-[13px] text-slate-700 dark:text-slate-200 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition mb-2"
              defaultValue=""
            >
              <option value="" disabled>常用城市预设...</option>
              {CITY_PRESETS.map((c) => (
                <option key={c.name} value={c.name}>{c.name}</option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                value={mapLat}
                onChange={(e) => setMapLat(e.target.value)}
                placeholder="纬度 (如 31.23)"
                step="0.01"
                min="-90"
                max="90"
                className="w-full bg-slate-50 dark:bg-[#060b18] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-lg px-3 py-2.5 text-[13px] text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition"
              />
              <input
                type="number"
                value={mapLng}
                onChange={(e) => setMapLng(e.target.value)}
                placeholder="经度 (如 121.47)"
                step="0.01"
                min="-180"
                max="180"
                className="w-full bg-slate-50 dark:bg-[#060b18] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-lg px-3 py-2.5 text-[13px] text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition"
              />
            </div>
          </div>

          {error && (
            <div className="text-rose-600 dark:text-rose-300 text-[11px] bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-lg text-[13px] text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!name.trim() || loading}
              className="px-4 py-2.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-300 text-[13px] font-medium transition flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {loading ? (
                <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              ) : (
                <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                  <path d="M10.75 4.75a.75.75 0 00-1.5 0v4.5h-4.5a.75.75 0 000 1.5h4.5v4.5a.75.75 0 001.5 0v-4.5h4.5a.75.75 0 000-1.5h-4.5v-4.5z" />
                </svg>
              )}
              {loading ? '创建中...' : '创建站点'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function CreateResultDialog({
  result,
  onClose,
}: {
  result: CreateResult
  onClose: () => void
}) {
  const [copied, setCopied] = useState<string | null>(null)

  const copyToClipboard = useCallback(async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(label)
      setTimeout(() => setCopied(null), 2000)
    } catch {
      /* clipboard API may fail in some envs */
    }
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-white dark:bg-[#0b1222] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-2xl p-6 w-[480px] animate-rise shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center">
              <svg className="w-4 h-4 text-emerald-400" viewBox="0 0 20 20" fill="currentColor">
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z"
                  clipRule="evenodd"
                />
              </svg>
            </div>
            <h2 className="text-slate-800 dark:text-slate-100 text-section">站点创建成功</h2>
          </div>
          <button onClick={onClose} className="text-slate-400 dark:text-slate-500 hover:text-slate-300 dark:hover:text-slate-600 transition p-1">
            <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
              <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
            </svg>
          </button>
        </div>

        <p className="text-[11px] text-slate-400 dark:text-slate-500 mb-5">
          请将以下信息提供给站点负责人，用于配置 sentinel-edge-exporter。Token 仅显示一次，请妥善保存。
        </p>

        <div className="space-y-3">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] text-slate-400 dark:text-slate-500">站点名称</span>
            </div>
            <div className="bg-slate-50 dark:bg-[#060b18] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-lg px-3 py-2.5 text-[13px] text-slate-700 dark:text-slate-200 font-mono">
              {result.siteName}
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] text-slate-400 dark:text-slate-500">站点 ID</span>
              <button
                onClick={() => copyToClipboard(result.siteId, 'id')}
                className="text-[10px] text-slate-400 dark:text-slate-500 hover:text-cyan-400 transition flex items-center gap-1"
              >
                <svg className="w-3 h-3" viewBox="0 0 20 20" fill="currentColor">
                  <path d="M7 3.5A1.5 1.5 0 018.5 2h3.879a1.5 1.5 0 011.06.44l3.122 3.12A1.5 1.5 0 0117 6.622V12.5a1.5 1.5 0 01-1.5 1.5h-1v-3.379a3 3 0 00-.879-2.121L10.5 5.379A3 3 0 008.379 4.5H7v-1zm0 3v-.379a1.5 1.5 0 00-.379.094L3.5 7.879A1.5 1.5 0 003 9v5.5A1.5 1.5 0 004.5 16h5a1.5 1.5 0 001.5-1.5V9a1.5 1.5 0 00-1.5-1.5H7z" />
                </svg>
                {copied === 'id' ? '已复制' : '复制'}
              </button>
            </div>
            <div className="bg-slate-50 dark:bg-[#060b18] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-lg px-3 py-2.5 text-[13px] text-cyan-600 dark:text-cyan-300 font-mono">
              {result.siteId}
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] text-slate-400 dark:text-slate-500">站点 Token</span>
              <button
                onClick={() => copyToClipboard(result.siteToken, 'token')}
                className="text-[10px] text-slate-400 dark:text-slate-500 hover:text-cyan-400 transition flex items-center gap-1"
              >
                <svg className="w-3 h-3" viewBox="0 0 20 20" fill="currentColor">
                  <path d="M7 3.5A1.5 1.5 0 018.5 2h3.879a1.5 1.5 0 011.06.44l3.122 3.12A1.5 1.5 0 0117 6.622V12.5a1.5 1.5 0 01-1.5 1.5h-1v-3.379a3 3 0 00-.879-2.121L10.5 5.379A3 3 0 008.379 4.5H7v-1zm0 3v-.379a1.5 1.5 0 00-.379.094L3.5 7.879A1.5 1.5 0 003 9v5.5A1.5 1.5 0 004.5 16h5a1.5 1.5 0 001.5-1.5V9a1.5 1.5 0 00-1.5-1.5H7z" />
                </svg>
                {copied === 'token' ? '已复制' : '复制'}
              </button>
            </div>
            <div className="bg-slate-50 dark:bg-[#060b18] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-lg px-3 py-2.5 text-[13px] text-emerald-600 dark:text-emerald-300 font-mono break-all">
              {result.siteToken}
            </div>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-300 text-[13px] font-medium transition"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  )
}

function DeleteConfirmModal({
  siteName,
  onConfirm,
  onClose,
  loading,
}: {
  siteName: string
  onConfirm: () => void
  onClose: () => void
  loading: boolean
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-white dark:bg-[#0b1222] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-2xl p-6 w-[420px] animate-rise shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/25 flex items-center justify-center">
            <svg className="w-5 h-5 text-rose-400" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M8.75 1A2.75 2.75 0 006 3.75v.443c-.795.077-1.584.174-2.365.298a.75.75 0 10.23 1.482l.149-.022.841 10.518A2.75 2.75 0 007.596 19h4.807a2.75 2.75 0 002.742-2.53l.841-10.52.149.023a.75.75 0 00.23-1.482A41.03 41.03 0 0014 4.193v-.443A2.75 2.75 0 0011.25 1h-2.5zM10 4c.84 0 1.673.025 2.5.075v-.325c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4z"
                clipRule="evenodd"
              />
            </svg>
          </div>
          <h2 className="text-slate-800 dark:text-slate-100 text-section">确认删除</h2>
        </div>

        <p className="text-[13px] text-slate-400 dark:text-slate-500 mb-6 leading-relaxed">
          确定要删除站点 <span className="text-slate-700 dark:text-slate-200 font-medium">{siteName}</span> 吗？此操作将删除该站点的所有告警、监控项和导入记录，且不可恢复。
        </p>

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2.5 rounded-lg text-[13px] text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition disabled:opacity-40"
          >
            取消
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className="px-4 py-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 text-[13px] font-medium transition flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {loading ? (
              <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            ) : (
              <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                <path
                  fillRule="evenodd"
                  d="M8.75 1A2.75 2.75 0 006 3.75v.443c-.795.077-1.584.174-2.365.298a.75.75 0 10.23 1.482l.149-.022.841 10.518A2.75 2.75 0 007.596 19h4.807a2.75 2.75 0 002.742-2.53l.841-10.52.149.023a.75.75 0 00.23-1.482A41.03 41.03 0 0014 4.193v-.443A2.75 2.75 0 0011.25 1h-2.5zM10 4c.84 0 1.673.025 2.5.075v-.325c0-.69-.56-1.25-1.25-1.25h-2.5c-.69 0-1.25.56-1.25 1.25v.325C8.327 4.025 9.16 4 10 4z"
                  clipRule="evenodd"
                />
              </svg>
            )}
            {loading ? '删除中...' : '确认删除'}
          </button>
        </div>
      </div>
    </div>
  )
}

function Sites({ embedded = false }: { embedded?: boolean }) {
  const navigate = useNavigate()
  const [sites, setSites] = useState<Site[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [syncStatuses, setSyncStatuses] = useState<Record<string, SiteSyncStatus | null>>({})

  // Filters
  const [nameFilter, setNameFilter] = useState('')
  const [regionFilter, setRegionFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<Site['status'] | ''>('')

  // Modal states
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [createResult, setCreateResult] = useState<CreateResult | null>(null)

  const [deleteTarget, setDeleteTarget] = useState<Site | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleteSuccess, setDeleteSuccess] = useState<string | null>(null)

  const [downloadingExporter, setDownloadingExporter] = useState(false)
  const [downloadSuccess, setDownloadSuccess] = useState<string | null>(null)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  useEffect(() => {
    if (deleteSuccess) {
      const timer = setTimeout(() => setDeleteSuccess(null), 4000)
      return () => clearTimeout(timer)
    }
  }, [deleteSuccess])

  useEffect(() => {
    if (deleteError) {
      const timer = setTimeout(() => setDeleteError(null), 4000)
      return () => clearTimeout(timer)
    }
  }, [deleteError])

  useEffect(() => {
    if (downloadSuccess) {
      const timer = setTimeout(() => setDownloadSuccess(null), 5000)
      return () => clearTimeout(timer)
    }
  }, [downloadSuccess])

  useEffect(() => {
    if (downloadError) {
      const timer = setTimeout(() => setDownloadError(null), 5000)
      return () => clearTimeout(timer)
    }
  }, [downloadError])

  const fetchSites = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params: SiteListParams = {}
      if (nameFilter.trim()) params.name = nameFilter.trim()
      if (regionFilter.trim()) params.region = regionFilter.trim()
      if (statusFilter) params.status = statusFilter
      const data = await listSites(params)
      setSites(data.items)
      setTotal(data.total)
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载站点列表失败')
    } finally {
      setLoading(false)
    }
  }, [nameFilter, regionFilter, statusFilter])

  useEffect(() => {
    fetchSites()
  }, [fetchSites])

  // Fetch sync statuses for loaded sites
  useEffect(() => {
    if (sites.length === 0) return
    const fetchAllStatuses = async () => {
      const results = await Promise.allSettled(
        sites.map((site) => getSiteSyncStatus(site.id)),
      )
      const statusMap: Record<string, SiteSyncStatus | null> = {}
      sites.forEach((site, index) => {
        const result = results[index]
        if (result && result.status === 'fulfilled') {
          statusMap[site.id] = result.value
        } else {
          statusMap[site.id] = null
        }
      })
      setSyncStatuses(statusMap)
    }
    fetchAllStatuses()
  }, [sites])

  // Extract unique regions for filter
  const regions = useMemo(() => {
    const regionSet = new Set<string>()
    sites.forEach((s) => {
      if (s.region) regionSet.add(s.region)
    })
    return Array.from(regionSet).sort()
  }, [sites])

  const handleCreateSuccess = useCallback((result: CreateResult) => {
    setShowCreateModal(false)
    setCreateResult(result)
    fetchSites()
  }, [fetchSites])

  const handleResultClose = useCallback(() => {
    setCreateResult(null)
  }, [])

  const handleDeleteClick = useCallback((site: Site) => {
    setDeleteTarget(site)
    setDeleteError(null)
    setDeleteSuccess(null)
  }, [])

  const handleDeleteConfirm = useCallback(async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await deleteSite(deleteTarget.id)
      setDeleteSuccess(`站点「${deleteTarget.name}」已删除`)
      setDeleteTarget(null)
      fetchSites()
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : '删除失败，请重试')
    } finally {
      setDeleting(false)
    }
  }, [deleteTarget, fetchSites])

  const handleDeleteClose = useCallback(() => {
    if (deleting) return
    setDeleteTarget(null)
    setDeleteError(null)
  }, [deleting])

  const handleDownloadExporter = useCallback(async (siteId: string) => {
    setDownloadingExporter(true)
    setDownloadError(null)
    try {
      const [configBlob, scriptBlob, shellBlob] = await Promise.all([
        getExporterConfig(siteId),
        getExporterScript(siteId),
        getExporterShellScript(siteId),
      ])
      downloadBlob(configBlob, 'sentinel-exporter.conf')
      setTimeout(() => {
        downloadBlob(scriptBlob, 'sentinel-exporter.py')
      }, 300)
      setTimeout(() => {
        downloadBlob(shellBlob, 'sentinel-exporter.sh')
      }, 600)
      setDownloadSuccess('导出脚本已下载，请修改配置文件中的 Zabbix 连接信息后使用')
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : '下载导出脚本失败')
    } finally {
      setDownloadingExporter(false)
    }
  }, [])

  const handleSearch = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault()
      fetchSites()
    },
    [fetchSites],
  )

  return (
    <div className="space-y-5">
      {/* Header — hidden in embedded mode (used as Settings tab) */}
      {!embedded && (
        <div className="flex items-end justify-between animate-rise">
          <div>
            <h1 className="text-slate-800 dark:text-slate-100 text-page-title">站点管理</h1>
            <p className="text-slate-400 dark:text-slate-500 text-body mt-1">
              {loading
                ? '加载中...'
                : `已接入 ${total} 个站点 · 管理站点信息和导出器配置`}
            </p>
          </div>
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-300 text-[13px] font-medium transition flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
              <path d="M10.75 4.75a.75.75 0 00-1.5 0v4.5h-4.5a.75.75 0 000 1.5h4.5v4.5a.75.75 0 001.5 0v-4.5h4.5a.75.75 0 000-1.5h-4.5v-4.5z" />
            </svg>
            新建站点
          </button>
        </div>
      )}

      {/* "新建站点" button in embedded mode — compact toolbar */}
      {embedded && (
        <div className="flex items-center justify-between animate-rise" style={{ animationDelay: '0.1s' }}>
          <p className="text-slate-400 dark:text-slate-500 text-[13px]">
            {loading ? '加载中...' : `共 ${total} 个站点`}
          </p>
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-300 text-[13px] font-medium transition flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
              <path d="M10.75 4.75a.75.75 0 00-1.5 0v4.5h-4.5a.75.75 0 000 1.5h4.5v4.5a.75.75 0 001.5 0v-4.5h4.5a.75.75 0 000-1.5h-4.5v-4.5z" />
            </svg>
            新建站点
          </button>
        </div>
      )}

      {/* Filter bar */}
      <div className="flex items-center gap-3 animate-rise" style={{ animationDelay: '0.1s' }}>
        <form onSubmit={handleSearch} className="relative flex-1 max-w-xs">
          <svg
            className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 dark:text-slate-500"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path
              fillRule="evenodd"
              d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2 9a7 7 0 1112.452 4.391l3.328 3.329a.75.75 0 11-1.06 1.06l-3.329-3.328A7 7 0 012 9z"
              clipRule="evenodd"
            />
          </svg>
          <input
            type="text"
            value={nameFilter}
            onChange={(e) => setNameFilter(e.target.value)}
            placeholder="搜索站点名称..."
            className="w-full bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-lg pl-9 pr-3 py-2 text-[13px] text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition"
          />
        </form>

        <select
          value={regionFilter}
          onChange={(e) => setRegionFilter(e.target.value)}
          className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-lg px-3 py-2 text-[13px] text-slate-300 dark:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition cursor-pointer"
        >
          <option value="">全部区域</option>
          {regions.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as Site['status'] | '')}
          className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-lg px-3 py-2 text-[13px] text-slate-300 dark:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition cursor-pointer"
        >
          {statusOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Content */}
      {error && (
        <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl px-4 py-3 text-rose-600 dark:text-rose-300 text-[13px] animate-rise">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="bg-white dark:bg-[#0b1222] rounded-2xl p-5 border border-slate-200 dark:border-[rgba(148,163,184,0.10)] animate-pulse"
              style={{ animationDelay: `${i * 0.05}s` }}
            >
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 rounded-xl bg-slate-200/60 dark:bg-slate-800/60" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 bg-slate-200/60 dark:bg-slate-800/60 rounded w-24" />
                  <div className="h-2.5 bg-slate-200/60 dark:bg-slate-800/60 rounded w-16" />
                </div>
              </div>
              <div className="space-y-2 mb-3">
                <div className="h-2.5 bg-slate-200/60 dark:bg-slate-800/60 rounded w-full" />
                <div className="h-2.5 bg-slate-200/60 dark:bg-slate-800/60 rounded w-3/4" />
              </div>
              <div className="h-2.5 bg-slate-200/60 dark:bg-slate-800/60 rounded w-1/2 pt-3" />
            </div>
          ))}
        </div>
      ) : sites.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 animate-rise">
          <div className="w-16 h-16 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 flex items-center justify-center mb-4">
            <svg className="w-6 h-6 text-slate-400 dark:text-slate-500" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M2 5a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 01-2 2H4a2 2 0 01-2-2V5zm14 1a1 1 0 11-2 0 1 1 0 012 0zM2 13a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 01-2 2H4a2 2 0 01-2-2v-2zm14 1a1 1 0 11-2 0 1 1 0 012 0z"
                clipRule="evenodd"
              />
            </svg>
          </div>
          <p className="text-slate-400 dark:text-slate-500 text-[13px] mb-1">暂无站点数据</p>
          <p className="text-slate-300 dark:text-slate-600 text-[11px]">
            {nameFilter || regionFilter || statusFilter
              ? '调整筛选条件或清除过滤器'
              : '点击右上角「新建站点」接入第一个站点'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-4">
          {sites.map((site, index) => (
            <div key={site.id} style={{ animationDelay: `${index * 0.04}s` }}>
              <SiteCard
                site={site}
                syncStatus={syncStatuses[site.id] ?? null}
                onClick={() => navigate(`/sites/${site.id}`)}
                onDelete={() => handleDeleteClick(site)}
                onDownload={() => handleDownloadExporter(site.id)}
              />
            </div>
          ))}
        </div>
      )}

      {/* Create Modal */}
      {showCreateModal && (
        <CreateSiteModal
          onClose={() => setShowCreateModal(false)}
          onSuccess={handleCreateSuccess}
        />
      )}

      {/* Create Result Dialog */}
      {createResult && (
        <CreateResultDialog result={createResult} onClose={handleResultClose} />
      )}

      {/* Delete Success Message */}
      {deleteSuccess && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-500/15 border border-emerald-500/25 rounded-xl px-4 py-3 text-emerald-600 dark:text-emerald-300 text-[13px] animate-rise shadow-lg">
          <div className="flex items-center gap-2">
            <svg className="w-4 h-4 text-emerald-400" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z"
                clipRule="evenodd"
              />
            </svg>
            {deleteSuccess}
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <DeleteConfirmModal
          siteName={deleteTarget.name}
          onConfirm={handleDeleteConfirm}
          onClose={handleDeleteClose}
          loading={deleting}
        />
      )}

      {/* Delete Error */}
      {deleteError && (
        <div className="fixed bottom-6 right-6 z-50 bg-rose-500/15 border border-rose-500/25 rounded-xl px-4 py-3 text-rose-600 dark:text-rose-300 text-[13px] animate-rise shadow-lg">
          {deleteError}
        </div>
      )}

      {/* Download Success */}
      {downloadSuccess && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-500/15 border border-emerald-500/25 rounded-xl px-4 py-3 text-emerald-600 dark:text-emerald-300 text-[13px] animate-rise shadow-lg">
          <div className="flex items-center gap-2">
            <svg className="w-4 h-4 text-emerald-400 flex-shrink-0" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z"
                clipRule="evenodd"
              />
            </svg>
            {downloadSuccess}
          </div>
        </div>
      )}

      {/* Download Error */}
      {downloadError && (
        <div className="fixed bottom-6 right-6 z-50 bg-rose-500/15 border border-rose-500/25 rounded-xl px-4 py-3 text-rose-600 dark:text-rose-300 text-[13px] animate-rise shadow-lg">
          {downloadError}
        </div>
      )}

      {/* Downloading indicator */}
      {downloadingExporter && (
        <div className="fixed bottom-6 right-6 z-50 bg-cyan-500/15 border border-cyan-500/25 rounded-xl px-4 py-3 text-cyan-600 dark:text-cyan-300 text-[13px] animate-rise shadow-lg flex items-center gap-2">
          <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          正在下载导出脚本...
        </div>
      )}
    </div>
  )
}

export default Sites
