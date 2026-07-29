import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import type { Site, SiteSyncStatus, SiteUpdateInput } from '../types/site'
import type { ImportLog } from '../types/ingest'
import {
  getSite,
  getSiteSyncStatus,
  updateSite,
  resetSiteToken,
  getExporterConfig,
  getExporterScript,
  getExporterShellScript,
} from '../api/sites'
import { listImportLogs } from '../api/ingest'
import { downloadBlob } from '../utils/download'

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

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '—'
  const d = new Date(dateStr)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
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

function maskToken(token: string): string {
  if (token.length <= 8) return '••••••••'
  return token.slice(0, 4) + '••••••••' + token.slice(-4)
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

function EditSiteModal({
  site,
  onClose,
  onSave,
}: {
  site: Site
  onClose: () => void
  onSave: (data: SiteUpdateInput) => Promise<void>
}) {
  const [name, setName] = useState(site.name)
  const [region, setRegion] = useState(site.region ?? '')
  const [contact, setContact] = useState(site.contact ?? '')
  const [zabbixVersion, setZabbixVersion] = useState(site.zabbix_version ?? '')
  const [mapLat, setMapLat] = useState(site.map_lat != null ? String(site.map_lat) : '')
  const [mapLng, setMapLng] = useState(site.map_lng != null ? String(site.map_lng) : '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      setSaving(true)
      setError(null)
      try {
        const data: SiteUpdateInput = {
          name: name.trim(),
          region: region.trim() || undefined,
          contact: contact.trim() || undefined,
          zabbix_version: zabbixVersion.trim() || undefined,
        }
        const lat = parseFloat(mapLat)
        const lng = parseFloat(mapLng)
        if (!isNaN(lat) && !isNaN(lng)) {
          data.map_lat = lat
          data.map_lng = lng
        } else if (mapLat === '' && mapLng === '') {
          data.map_lat = undefined
          data.map_lng = undefined
        }
        await onSave(data)
      } catch (err) {
        setError(err instanceof Error ? err.message : '保存失败')
      } finally {
        setSaving(false)
      }
    },
    [name, region, contact, zabbixVersion, mapLat, mapLng, onSave],
  )

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-white dark:bg-[#0b1222] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-2xl p-6 w-[440px] animate-rise shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-slate-800 dark:text-slate-100 text-section">编辑站点信息</h2>
          <button onClick={onClose} className="text-slate-400 dark:text-slate-500 hover:text-slate-300 dark:hover:text-slate-600 transition p-1">
            <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
              <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">站点名称</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-slate-50 dark:bg-[#060b18] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-lg px-3 py-2.5 text-[13px] text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition"
              required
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
            <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">地图定位</label>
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
              disabled={saving}
              className="px-4 py-2.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-300 text-[13px] font-medium transition flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {saving ? (
                <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              ) : (
                <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                  <path d="M2.695 14.763l-1.262 3.154a.5.5 0 00.65.65l3.155-1.262a4 4 0 001.875 4.384l.32.187a.75.75 0 001.012-.296l5.452-9.39a.75.75 0 00-.296-1.012l-.32-.187a4 4 0 00-4.714.574z" />
                </svg>
              )}
              {saving ? '保存中...' : '保存'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function ConfirmDialog({
  title,
  message,
  confirmLabel,
  confirmColor,
  onConfirm,
  onCancel,
}: {
  title: string
  message: string
  confirmLabel: string
  confirmColor: 'danger' | 'warning'
  onConfirm: () => void
  onCancel: () => void
}) {
  const btnClass =
    confirmColor === 'danger'
      ? 'bg-rose-500/15 border-rose-500/30 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300'
      : 'bg-amber-500/15 border-amber-500/30 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onCancel}>
      <div
        className="bg-white dark:bg-[#0b1222] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-2xl p-6 w-[400px] animate-rise shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 mb-4">
          <div className={`w-8 h-8 rounded-xl border flex items-center justify-center ${confirmColor === 'danger' ? 'bg-rose-500/10 border-rose-500/20' : 'bg-amber-500/10 border-amber-500/20'}`}>
            <svg className={`w-4 h-4 ${confirmColor === 'danger' ? 'text-rose-400' : 'text-amber-400'}`} viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 5a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 5zm0 9a1 1 0 100-2 1 1 0 000 2z"
                clipRule="evenodd"
              />
            </svg>
          </div>
          <h3 className="text-slate-800 dark:text-slate-100 text-section">{title}</h3>
        </div>
        <p className="text-[13px] text-slate-400 dark:text-slate-500 mb-6 leading-relaxed">{message}</p>
        <div className="flex items-center justify-end gap-3">
          <button
            onClick={onCancel}
            className="px-4 py-2.5 rounded-lg text-[13px] text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition"
          >
            取消
          </button>
          <button
            onClick={onConfirm}
            className={`px-4 py-2.5 rounded-lg border text-[13px] font-medium transition ${btnClass}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

function SiteDetail() {
  const { siteId } = useParams<{ siteId: string }>()
  const navigate = useNavigate()
  const [site, setSite] = useState<Site | null>(null)
  const [syncStatus, setSyncStatus] = useState<SiteSyncStatus | null>(null)
  const [importLogs, setImportLogs] = useState<ImportLog[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showToken, setShowToken] = useState(false)
  const [copied, setCopied] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [showResetConfirm, setShowResetConfirm] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [showStatusMenu, setShowStatusMenu] = useState(false)
  const [updatingStatus, setUpdatingStatus] = useState(false)
  const [downloadingExporter, setDownloadingExporter] = useState(false)
  const [downloadSuccess, setDownloadSuccess] = useState<string | null>(null)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  const fetchSite = useCallback(async () => {
    if (!siteId) return
    setLoading(true)
    setError(null)
    try {
      const siteData = await getSite(siteId)
      setSite(siteData)
      try {
        const status = await getSiteSyncStatus(siteId)
        setSyncStatus(status)
      } catch {
        /* sync status may not be available */
      }
      try {
        const logs = await listImportLogs({ site_id: siteId, limit: 5 })
        setImportLogs(logs.items)
      } catch {
        /* import logs may not be available */
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载站点详情失败')
    } finally {
      setLoading(false)
    }
  }, [siteId])

  useEffect(() => {
    fetchSite()
  }, [fetchSite])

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

  const handleSaveEdit = useCallback(
    async (data: SiteUpdateInput) => {
      if (!siteId) return
      await updateSite(siteId, data)
      setShowEditModal(false)
      fetchSite()
    },
    [siteId, fetchSite],
  )

  const handleResetToken = useCallback(async () => {
    if (!siteId) return
    setResetting(true)
    try {
      const updated = await resetSiteToken(siteId)
      setSite(updated)
      setShowResetConfirm(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : '重置 Token 失败')
    } finally {
      setResetting(false)
    }
  }, [siteId])

  const handleStatusChange = useCallback(
    async (newStatus: Site['status']) => {
      if (!siteId || !site || site.status === newStatus) return
      setUpdatingStatus(true)
      try {
        await updateSite(siteId, { status: newStatus })
        setShowStatusMenu(false)
        fetchSite()
      } catch (err) {
        setError(err instanceof Error ? err.message : '更新状态失败')
      } finally {
        setUpdatingStatus(false)
      }
    },
    [siteId, site, fetchSite],
  )

  const copyToClipboard = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* clipboard may fail */
    }
  }, [])

  const handleDownloadExporter = useCallback(async () => {
    if (!siteId) return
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
  }, [siteId])

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />
          <div className="h-5 bg-slate-200/60 dark:bg-slate-800/60 rounded w-40 animate-pulse" />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-white dark:bg-[#0b1222] rounded-2xl p-6 border border-slate-200 dark:border-[rgba(148,163,184,0.10)] animate-pulse h-[200px]" />
          <div className="bg-white dark:bg-[#0b1222] rounded-2xl p-6 border border-slate-200 dark:border-[rgba(148,163,184,0.10)] animate-pulse h-[200px]" />
        </div>
      </div>
    )
  }

  if (error && !site) {
    return (
      <div className="space-y-5">
        <button
          onClick={() => navigate('/sites')}
          className="flex items-center gap-2 text-slate-400 dark:text-slate-500 hover:text-cyan-400 transition text-[13px]"
        >
          <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
            <path
              fillRule="evenodd"
              d="M12.79 5.23a.75.75 0 01-.02 1.06L8.832 10l3.938 3.71a.75.75 0 11-1.04 1.08l-4.5-4.25a.75.75 0 010-1.08l4.5-4.25a.75.75 0 011.06.02z"
              clipRule="evenodd"
            />
          </svg>
          返回站点列表
        </button>
        <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl px-4 py-3 text-rose-600 dark:text-rose-300 text-[13px]">
          {error}
        </div>
      </div>
    )
  }

  if (!site) return null

  const st = statusConfig[site.status]

  return (
    <div className="space-y-5">
      {/* Back button + header */}
      <div className="animate-rise">
        <button
          onClick={() => navigate('/sites')}
          className="flex items-center gap-2 text-slate-400 dark:text-slate-500 hover:text-cyan-400 transition text-[13px] mb-4"
        >
          <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
            <path
              fillRule="evenodd"
              d="M12.79 5.23a.75.75 0 01-.02 1.06L8.832 10l3.938 3.71a.75.75 0 11-1.04 1.08l-4.5-4.25a.75.75 0 010-1.08l4.5-4.25a.75.75 0 011.06.02z"
              clipRule="evenodd"
            />
          </svg>
          返回站点列表
        </button>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center ${st.bg}`}>
              <svg className={`w-5 h-5 ${st.text}`} viewBox="0 0 20 20" fill="currentColor">
                <path
                  fillRule="evenodd"
                  d="M2 5a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 01-2 2H4a2 2 0 01-2-2V5zm14 1a1 1 0 11-2 0 1 1 0 012 0zM2 13a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 01-2 2H4a2 2 0 01-2-2v-2zm14 1a1 1 0 11-2 0 1 1 0 012 0z"
                  clipRule="evenodd"
                />
              </svg>
            </div>
            <div>
              <h1 className="text-slate-800 dark:text-slate-100 text-page-title">{site.name}</h1>
              <p className="text-slate-400 dark:text-slate-500 text-body mt-0.5 font-mono">{site.id}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Status selector */}
            <div className="relative">
              <button
                onClick={() => setShowStatusMenu(!showStatusMenu)}
                disabled={updatingStatus}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg border transition ${st.bg} disabled:opacity-40`}
              >
                <span className={`w-2 h-2 rounded-full ${st.dot} ${site.status !== 'active' ? 'animate-blink' : ''}`} />
                <span className={`${st.text} text-[12px] font-medium`}>{st.label}</span>
                <svg className="w-3 h-3 text-slate-400 dark:text-slate-500" viewBox="0 0 20 20" fill="currentColor">
                  <path
                    fillRule="evenodd"
                    d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                    clipRule="evenodd"
                  />
                </svg>
              </button>
              {showStatusMenu && (
                <div className="absolute right-0 top-full mt-1 bg-white dark:bg-[#0b1222] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-lg shadow-xl z-10 py-1 min-w-[140px] animate-rise">
                  {(Object.keys(statusConfig) as Site['status'][]).map((statusKey) => {
                    const cfg = statusConfig[statusKey]
                    return (
                      <button
                        key={statusKey}
                        onClick={() => handleStatusChange(statusKey)}
                        className={`w-full flex items-center gap-2 px-3 py-2 text-[12px] hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition ${site.status === statusKey ? 'bg-slate-200/40 dark:bg-slate-800/40' : ''}`}
                      >
                        <span className={`w-2 h-2 rounded-full ${cfg.dot}`} />
                        <span className={`${cfg.text}`}>{cfg.label}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            <button
              onClick={() => setShowEditModal(true)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-[rgba(148,163,184,0.20)] text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition text-[13px] flex items-center gap-2"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                <path d="M2.695 14.763l-1.262 3.154a.5.5 0 00.65.65l3.155-1.262a4 4 0 001.875 4.384l.32.187a.75.75 0 001.012-.296l5.452-9.39a.75.75 0 00-.296-1.012l-.32-.187a4 4 0 00-4.714.574z" />
              </svg>
              编辑
            </button>

            <button
              onClick={handleDownloadExporter}
              disabled={downloadingExporter}
              className="px-3 py-2 rounded-lg bg-cyan-500/15 border border-cyan-500/30 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-300 text-[13px] font-medium transition flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {downloadingExporter ? (
                <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              ) : (
                <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                  <path d="M10.75 2.75a.75.75 0 00-1.5 0v8.614L6.295 8.235a.75.75 0 10-1.09 1.03l4.25 4.5a.75.75 0 001.09 0l4.25-4.5a.75.75 0 00-1.09-1.03l-2.955 3.129V2.75z" />
                  <path d="M3.5 12.75a.75.75 0 00-1.5 0v2.5A2.75 2.75 0 004.75 18h10.5A2.75 2.75 0 0018 15.25v-2.5a.75.75 0 00-1.5 0v2.5c0 .69-.56 1.25-1.25 1.25H4.75c-.69 0-1.25-.56-1.25-1.25v-2.5z" />
                </svg>
              )}
              {downloadingExporter ? '下载中...' : '下载导出脚本'}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl px-4 py-3 text-rose-600 dark:text-rose-300 text-[13px] animate-rise">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4">
        {/* Site info card */}
        <div className="bg-white dark:bg-[#0b1222] rounded-2xl p-6 border border-slate-200 dark:border-[rgba(148,163,184,0.10)] animate-rise" style={{ animationDelay: '0.1s' }}>
          <h2 className="text-slate-800 dark:text-slate-100 text-section flex items-center gap-2 mb-4">
            <svg className="w-4 h-4 text-cyan-400" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a.75.75 0 000 1.5h.253a.25.25 0 01.244.304l-.459 2.066A1.75 1.75 0 0010.747 15H11a.75.75 0 000-1.5h-.253a.25.25 0 01-.244-.304l.459-2.066A1.75 1.75 0 009.253 9H9z"
                clipRule="evenodd"
              />
            </svg>
            站点信息
          </h2>
          <div className="space-y-3">
            {([
              { label: '区域', value: site.region },
              { label: '联系人', value: site.contact },
              { label: 'Zabbix 版本', value: site.zabbix_version },
              { label: '经纬度', value: site.map_lat != null && site.map_lng != null ? `${site.map_lat.toFixed(4)}, ${site.map_lng.toFixed(4)}` : null, mono: true },
              { label: '最后 Bundle 序号', value: `#${site.last_bundle_seq}`, mono: true },
              { label: '最后导入时间', value: site.last_import_at ? `${formatDate(site.last_import_at)} (${formatRelativeTime(site.last_import_at)})` : null },
              { label: '创建时间', value: formatDate(site.created_at) },
              { label: '更新时间', value: formatDate(site.updated_at) },
            ] as { label: string; value: string | null; mono?: boolean }[]).map((item) => (
              <div key={item.label} className="flex items-start justify-between text-[12px]">
                <span className="text-slate-400 dark:text-slate-500 flex-shrink-0">{item.label}</span>
                <span className={`text-slate-700 dark:text-slate-300 text-right ${item.mono ? 'font-mono' : ''}`}>
                  {item.value ?? '—'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Token section */}
        <div className="bg-white dark:bg-[#0b1222] rounded-2xl p-6 border border-slate-200 dark:border-[rgba(148,163,184,0.10)] animate-rise" style={{ animationDelay: '0.15s' }}>
          <h2 className="text-slate-800 dark:text-slate-100 text-section flex items-center gap-2 mb-4">
            <svg className="w-4 h-4 text-cyan-400" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M10 1a4.5 4.5 0 00-4.5 4.5V9H5a2 2 0 00-2 2v6a2 2 0 002 2h10a2 2 0 002-2v-6a2 2 0 00-2-2h-.5V5.5A4.5 4.5 0 0010 1zm3 8V5.5a3 3 0 10-6 0V9h6z"
                clipRule="evenodd"
              />
            </svg>
            站点 Token
          </h2>
          <div className="space-y-4">
            <div className="bg-slate-50 dark:bg-[#060b18] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-lg px-3 py-3">
              <div className="flex items-center gap-3">
                <code className={`flex-1 text-[13px] font-mono ${showToken ? 'break-all' : ''} ${showToken ? 'text-emerald-600 dark:text-emerald-300' : 'text-slate-400 dark:text-slate-500'}`}>
                  {showToken ? site.site_token : maskToken(site.site_token)}
                </code>
                <button
                  onClick={() => setShowToken(!showToken)}
                  className="text-[11px] text-slate-400 dark:text-slate-500 hover:text-cyan-400 transition flex-shrink-0"
                >
                  {showToken ? '隐藏' : '显示'}
                </button>
                <button
                  onClick={() => copyToClipboard(site.site_token)}
                  className="text-[11px] text-slate-400 dark:text-slate-500 hover:text-cyan-400 transition flex items-center gap-1 flex-shrink-0"
                >
                  <svg className="w-3 h-3" viewBox="0 0 20 20" fill="currentColor">
                    <path d="M7 3.5A1.5 1.5 0 018.5 2h3.879a1.5 1.5 0 011.06.44l3.122 3.12A1.5 1.5 0 0117 6.622V12.5a1.5 1.5 0 01-1.5 1.5h-1v-3.379a3 3 0 00-.879-2.121L10.5 5.379A3 3 0 008.379 4.5H7v-1zm0 3v-.379a1.5 1.5 0 00-.379.094L3.5 7.879A1.5 1.5 0 003 9v5.5A1.5 1.5 0 004.5 16h5a1.5 1.5 0 001.5-1.5V9a1.5 1.5 0 00-1.5-1.5H7z" />
                  </svg>
                  {copied ? '已复制' : '复制'}
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/60">
              <button
                onClick={() => setShowResetConfirm(true)}
                className="text-[12px] text-amber-400 hover:text-amber-600 dark:text-amber-300 transition flex items-center gap-2"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                  <path
                    fillRule="evenodd"
                    d="M15.312 11.424a5.5 5.5 0 01-9.379 2.624l-1.22 1.22a.75.75 0 01-1.06-1.06l1.22-1.22A5.5 5.5 0 0111.424 4.688l-1.28-1.28a.75.75 0 011.06-1.06l2.5 2.5a.75.75 0 010 1.06l-2.5 2.5a.75.75 0 11-1.06-1.06l1.22-1.22a4 4 0 00-5.18 4.328l1.22-1.22a.75.75 0 111.06 1.06l-2.5 2.5a.75.75 0 01-1.06 0l-2.5-2.5a.75.75 0 011.06-1.06l1.28 1.28a5.5 5.5 0 019.38-2.624l1.22-1.22a.75.75 0 111.06 1.06l-1.22 1.22a4 4 0 01-5.18 4.328z"
                    clipRule="evenodd"
                  />
                </svg>
                重置 Token
              </button>
              <p className="text-[10px] text-slate-300 dark:text-slate-600 mt-1.5">
                重置后旧 Token 立即失效，需重新配置导出器
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Sync status card */}
      <div className="bg-white dark:bg-[#0b1222] rounded-2xl p-6 border border-slate-200 dark:border-[rgba(148,163,184,0.10)] animate-rise" style={{ animationDelay: '0.2s' }}>
        <h2 className="text-slate-800 dark:text-slate-100 text-section flex items-center gap-2 mb-4">
          <svg className="w-4 h-4 text-cyan-400" viewBox="0 0 20 20" fill="currentColor">
            <path
              fillRule="evenodd"
              d="M15.312 11.424a5.5 5.5 0 01-9.379 2.624l-1.22 1.22a.75.75 0 01-1.06-1.06l1.22-1.22A5.5 5.5 0 0111.424 4.688l-1.28-1.28a.75.75 0 011.06-1.06l2.5 2.5a.75.75 0 010 1.06l-2.5 2.5a.75.75 0 11-1.06-1.06l1.22-1.22a4 4 0 00-5.18 4.328l1.22-1.22a.75.75 0 111.06 1.06l-2.5 2.5a.75.75 0 01-1.06 0l-2.5-2.5a.75.75 0 011.06-1.06l1.28 1.28a5.5 5.5 0 019.38-2.624l1.22-1.22a.75.75 0 111.06 1.06l-1.22 1.22a4 4 0 01-5.18 4.328z"
              clipRule="evenodd"
            />
          </svg>
          同步状态
        </h2>
        {syncStatus ? (
          <div className="grid grid-cols-5 gap-4">
            {([
              { label: '最后同步', value: syncStatus.last_sync || '—', sub: syncStatus.last_sync_at ? formatDate(syncStatus.last_sync_at) : null },
              { label: '数据延迟', value: getDelayText(syncStatus.data_delay_minutes), colorClass: getDelayColor(syncStatus.data_delay_minutes) },
              { label: 'Bundle 序号', value: `#${syncStatus.last_bundle_seq ?? 0}`, mono: true },
              { label: '今日成功率', value: `${(syncStatus.success_rate ?? 0).toFixed(1)}%`, colorClass: (syncStatus.success_rate ?? 0) >= 95 ? 'text-emerald-600 dark:text-emerald-300' : (syncStatus.success_rate ?? 0) >= 80 ? 'text-amber-600 dark:text-amber-300' : 'text-rose-600 dark:text-rose-300' },
              { label: '今日包数', value: String(syncStatus.today_package_count ?? 0) },
            ] as { label: string; value: string; sub?: string | null; mono?: boolean; colorClass?: string }[]).map((item) => (
              <div key={item.label} className="text-center">
                <div className="text-[10px] text-slate-400 dark:text-slate-500 mb-1 uppercase tracking-wider">{item.label}</div>
                <div className={`text-[16px] font-semibold ${item.colorClass ?? 'text-slate-700 dark:text-slate-200'} ${item.mono ? 'font-mono' : ''}`}>
                  {item.value}
                </div>
                {item.sub && <div className="text-[10px] text-slate-300 dark:text-slate-600 mt-0.5">{item.sub}</div>}
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-8">
            <p className="text-slate-400 dark:text-slate-500 text-[13px]">暂无同步状态数据</p>
            <p className="text-slate-300 dark:text-slate-600 text-[11px] mt-1">站点尚未导入过数据或同步状态接口暂不可用</p>
          </div>
        )}
      </div>

      {/* Recent imports */}
      <div className="bg-white dark:bg-[#0b1222] rounded-2xl p-6 border border-slate-200 dark:border-[rgba(148,163,184,0.10)] animate-rise" style={{ animationDelay: '0.25s' }}>
        <h2 className="text-slate-800 dark:text-slate-100 text-section flex items-center gap-2 mb-4">
          <svg className="w-4 h-4 text-cyan-400" viewBox="0 0 20 20" fill="currentColor">
            <path d="M5.5 16a3.5 3.5 0 01-.369-6.98 4 4 0 117.753-1.977A4.5 4.5 0 1113.5 16h-8z" />
            <path d="M10 9.5a.5.5 0 00-1 0V13a.5.5 0 001 0V9.5zM8.354 12.146a.5.5 0 00-.708.708l2 2a.5.5 0 00.708 0l2-2a.5.5 0 00-.708-.708L10 13.793l-1.646-1.647z" />
          </svg>
          最近导入记录
        </h2>
        {importLogs.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-slate-400 dark:text-slate-500 text-[13px]">暂无导入记录</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-[10px] text-slate-400 dark:text-slate-500 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                  <th className="text-left px-3 py-2">Bundle序号</th>
                  <th className="text-left px-3 py-2">状态</th>
                  <th className="text-left px-3 py-2">告警数</th>
                  <th className="text-left px-3 py-2">导入时间</th>
                  <th className="text-left px-3 py-2">备注</th>
                </tr>
              </thead>
              <tbody>
                {importLogs.map((log) => (
                  <tr key={log.id} className="border-b border-slate-200/50 dark:border-slate-800/50 hover:bg-slate-200/30 dark:hover:bg-slate-800/30">
                    <td className="px-3 py-2.5 text-slate-300 dark:text-slate-600 font-mono text-[12px]">#{log.bundle_seq}</td>
                    <td className="px-3 py-2.5">
                      {log.status === 'success' ? (
                        <span className="text-emerald-600 dark:text-emerald-300 text-[11px] bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded">成功</span>
                      ) : log.status === 'failed' ? (
                        <span className="text-rose-600 dark:text-rose-300 text-[11px] bg-rose-500/10 border border-rose-500/20 px-2 py-0.5 rounded">失败</span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-300 text-[11px] bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded">重复</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-slate-300 dark:text-slate-600 font-mono text-[12px]">{log.alerts_count ?? '—'}</td>
                    <td className="px-3 py-2.5 text-slate-400 dark:text-slate-500 text-[11px]">{log.imported_at ? formatDate(log.imported_at) : '—'}</td>
                    <td className="px-3 py-2.5 text-slate-400 dark:text-slate-500 text-[11px]">{log.failure_reason ?? (log.sequence_gap ? '序列间隔' : '—')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit modal */}
      {showEditModal && (
        <EditSiteModal site={site} onClose={() => setShowEditModal(false)} onSave={handleSaveEdit} />
      )}

      {/* Reset token confirm */}
      {showResetConfirm && (
        <ConfirmDialog
          title="确认重置 Token"
          message={`确定要重置站点「${site.name}」的 Token 吗？重置后当前 Token 将立即失效，所有使用该 Token 的导出器都需要重新配置。此操作不可撤销。`}
          confirmLabel={resetting ? '重置中...' : '确认重置'}
          confirmColor="danger"
          onConfirm={handleResetToken}
          onCancel={() => setShowResetConfirm(false)}
        />
      )}

      {/* Download success toast */}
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

      {/* Download error toast */}
      {downloadError && (
        <div className="fixed bottom-6 right-6 z-50 bg-rose-500/15 border border-rose-500/25 rounded-xl px-4 py-3 text-rose-600 dark:text-rose-300 text-[13px] animate-rise shadow-lg">
          {downloadError}
        </div>
      )}
    </div>
  )
}

export default SiteDetail
