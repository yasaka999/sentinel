import { useState, useEffect, useCallback } from 'react'
import type { InventoryItem } from '../types/inventory'
import { getInventoryList } from '../api/inventory'
import { listSites } from '../api/sites'
import { getCoverageMatrix } from '../api/coverage'
import type { Site } from '../types/site'

/* ── Category Color Palette ─────────────────────────── */

const categoryColors: Record<string, { bg: string; text: string; border: string }> = {
  'CPU':       { bg: 'bg-sky-500/15',     text: 'text-sky-600 dark:text-sky-300',     border: 'border-sky-500/30' },
  '内存':      { bg: 'bg-violet-500/15',  text: 'text-violet-600 dark:text-violet-300',  border: 'border-violet-500/30' },
  '磁盘':      { bg: 'bg-amber-500/15',   text: 'text-amber-600 dark:text-amber-300',   border: 'border-amber-500/30' },
  '网络':      { bg: 'bg-cyan-500/15',    text: 'text-cyan-600 dark:text-cyan-300',    border: 'border-cyan-500/30' },
  '系统':      { bg: 'bg-slate-500/15',   text: 'text-slate-600 dark:text-slate-300',   border: 'border-slate-500/30' },
  '服务':      { bg: 'bg-emerald-500/15', text: 'text-emerald-600 dark:text-emerald-300', border: 'border-emerald-500/30' },
  '进程':      { bg: 'bg-fuchsia-500/15', text: 'text-fuchsia-600 dark:text-fuchsia-300', border: 'border-fuchsia-500/30' },
  '日志':      { bg: 'bg-indigo-500/15',  text: 'text-indigo-600 dark:text-indigo-300',  border: 'border-indigo-500/30' },
}

const fallbackPalette = [
  { bg: 'bg-teal-500/15',    text: 'text-teal-600 dark:text-teal-300',    border: 'border-teal-500/30' },
  { bg: 'bg-orange-500/15',  text: 'text-orange-600 dark:text-orange-300',  border: 'border-orange-500/30' },
  { bg: 'bg-pink-500/15',    text: 'text-pink-600 dark:text-pink-300',    border: 'border-pink-500/30' },
  { bg: 'bg-lime-500/15',    text: 'text-lime-600 dark:text-lime-300',    border: 'border-lime-500/30' },
  { bg: 'bg-rose-500/15',    text: 'text-rose-600 dark:text-rose-300',    border: 'border-rose-500/30' },
]

function getCategoryColor(name: string) {
  const found = categoryColors[name]
  if (found) return found
  // Deterministic fallback: hash-based index
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return fallbackPalette[h % fallbackPalette.length] ?? { bg: 'bg-slate-500/15', text: 'text-slate-300 dark:text-slate-600', border: 'border-slate-500/30' }
}

/* ── Change Type Badge ──────────────────────────────── */

const changeTypeConfig: Record<string, { bg: string; text: string; label: string }> = {
  'new':            { bg: 'bg-emerald-500/15', text: 'text-emerald-600 dark:text-emerald-300', label: '新增' },
  'changed':        { bg: 'bg-amber-500/15',   text: 'text-amber-600 dark:text-amber-300',   label: '变更' },
  'value_changed':  { bg: 'bg-amber-500/15',   text: 'text-amber-600 dark:text-amber-300',   label: '值变更' },
  'status_changed': { bg: 'bg-sky-500/15',     text: 'text-sky-600 dark:text-sky-300',       label: '状态变更' },
  'removed':        { bg: 'bg-rose-500/15',    text: 'text-rose-600 dark:text-rose-300',     label: '移除' },
  'unchanged':      { bg: 'bg-slate-500/15',   text: 'text-slate-500 dark:text-slate-400',   label: '无变化' },
  'same':           { bg: 'bg-slate-500/15',   text: 'text-slate-500 dark:text-slate-400',   label: '无变化' },
}

function ChangeTypeBadge({ type }: { type: string }) {
  const cfg = changeTypeConfig[type]
  if (!cfg) {
    const fallbackLabels: Record<string, string> = { 'none': '无', 'stable': '无变化' }
    return (
      <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-500/15 text-slate-400 dark:text-slate-500">
        {fallbackLabels[type] || type || '-'}
      </span>
    )
  }
  return (
    <span className={`text-[11px] px-1.5 py-0.5 rounded ${cfg.bg} ${cfg.text}`}>
      {cfg.label}
    </span>
  )
}

/* ── Category Badge ─────────────────────────────────── */

function CategoryBadge({ name }: { name: string }) {
  const c = getCategoryColor(name)
  return (
    <span className={`text-[11px] px-1.5 py-0.5 rounded ${c.bg} ${c.text}`}>
      {name}
    </span>
  )
}

/* ── Timestamp Formatter ────────────────────────────── */

function formatTimestamp(dateStr: string): string {
  if (!dateStr) return '-'
  const d = new Date(dateStr)
  const pad = (n: number) => n.toString().padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/* ── Threshold Cell ─────────────────────────────────── */

const thresholdLevelConfig: Record<string, { bg: string; text: string; label: string }> = {
  'high':          { bg: 'bg-rose-500/15',    text: 'text-rose-600 dark:text-rose-300',    label: '高' },
  'warning':       { bg: 'bg-amber-500/15',   text: 'text-amber-600 dark:text-amber-300',  label: '警' },
  'average':       { bg: 'bg-sky-500/15',     text: 'text-sky-600 dark:text-sky-300',      label: '均' },
  'low':           { bg: 'bg-teal-500/15',    text: 'text-teal-600 dark:text-teal-300',    label: '低' },
  'disaster':      { bg: 'bg-red-600/15',     text: 'text-red-600 dark:text-red-300',      label: '灾' },
  'information':   { bg: 'bg-slate-500/15',   text: 'text-slate-600 dark:text-slate-300',  label: '信' },
}

function ThresholdCell({ thresholds, isRemoved }: { thresholds: string | null | undefined; isRemoved: boolean }) {
  if (!thresholds) {
    return <span className="text-slate-400 dark:text-slate-500">-</span>
  }

  let parsed: Record<string, string>
  try {
    parsed = JSON.parse(thresholds)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error()
  } catch {
    // Not valid JSON — show as-is (no truncation)
    return (
      <span className={`font-mono text-[11px] break-all ${isRemoved ? 'text-slate-400 dark:text-slate-500 line-through' : 'text-slate-500 dark:text-slate-400'}`}>
        {thresholds}
      </span>
    )
  }

  const entries = Object.entries(parsed)
  if (entries.length === 0) {
    return <span className="text-slate-400 dark:text-slate-500">-</span>
  }

  return (
    <div className="flex flex-col gap-0.5">
      {entries.map(([level, value]) => {
        const cfg = thresholdLevelConfig[level]
        return (
          <div key={level} className="flex items-center gap-1.5">
            {cfg ? (
              <span className={`text-[10px] px-1 py-px rounded ${cfg.bg} ${cfg.text} font-medium shrink-0`}>
                {cfg.label}
              </span>
            ) : (
              <span className="text-[10px] px-1 py-px rounded bg-slate-500/15 text-slate-500 dark:text-slate-400 shrink-0">
                {level}
              </span>
            )}
            <span className={`font-mono text-[11px] ${isRemoved ? 'text-slate-400 dark:text-slate-500 line-through' : 'text-slate-600 dark:text-slate-300'}`}>
              {value}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/* ── Main Inventory Page ────────────────────────────── */

const PAGE_SIZE = 20

function Inventory() {
  // Filter state
  const [siteId, setSiteId] = useState('')
  const [host, setHost] = useState('')
  const [metricCategory, setMetricCategory] = useState('')
  const [itemKey, setItemKey] = useState('')
  const [page, setPage] = useState(1)

  // Data state
  const [items, setItems] = useState<InventoryItem[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Dropdown data
  const [sites, setSites] = useState<Site[]>([])
  const [categories, setCategories] = useState<string[]>([])

  const [includeRemoved, setIncludeRemoved] = useState(false)

  // Fetch sites & categories for dropdowns
  useEffect(() => {
    listSites({ limit: 100 })
      .then((res) => setSites(res.items))
      .catch(() => { /* silent */ })
    getCoverageMatrix()
      .then((res) => setCategories(res.categories))
      .catch(() => { /* silent */ })
  }, [])

  // Fetch inventory list
  const fetchItems = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await getInventoryList({
        page,
        page_size: PAGE_SIZE,
        ...(siteId && { site_id: siteId }),
        ...(host.trim() && { host: host.trim() }),
        ...(metricCategory && { metric_category: metricCategory }),
        ...(itemKey.trim() && { item_key: itemKey.trim() }),
        include_removed: includeRemoved,
      })
      setItems(data.items)
      setTotal(data.total)
      setTotalPages(data.pages)
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载数据失败')
    } finally {
      setLoading(false)
    }
  }, [siteId, host, metricCategory, itemKey, page, includeRemoved])

  useEffect(() => {
    fetchItems()
  }, [fetchItems])

  // Reset page when filters change
  useEffect(() => {
    setPage(1)
  }, [siteId, host, metricCategory, itemKey, includeRemoved])

  const handleReset = useCallback(() => {
    setSiteId('')
    setHost('')
    setMetricCategory('')
    setItemKey('')
    setIncludeRemoved(false)
  }, [])

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl p-5 animate-rise">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-slate-800 dark:text-slate-100 text-page-title">监控项明细</h1>
            <p className="text-slate-400 dark:text-slate-500 text-[12px] mt-0.5">
              {loading ? (
                '加载中...'
              ) : (
                <>
                  共 <span className="text-slate-300 dark:text-slate-600 font-mono">{total}</span> 条监控项
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {/* Toggle: show removed */}
            <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 cursor-pointer transition">
              <span className="text-[12px] text-slate-400 dark:text-slate-500 select-none">显示已删除</span>
              <div className="relative">
                <input
                  type="checkbox"
                  checked={includeRemoved}
                  onChange={(e) => setIncludeRemoved(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-8 h-4 bg-slate-700 rounded-full peer-checked:bg-rose-500/60 transition-colors" />
                <div className="absolute top-0.5 left-0.5 w-3 h-3 bg-slate-300 rounded-full peer-checked:translate-x-4 peer-checked:bg-rose-300 transition-transform" />
              </div>
            </label>
            <button
              onClick={handleReset}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 text-[12px] font-medium transition"
            >
              重置
            </button>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-3">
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

          {/* Metric category select */}
          <div>
            <label className="text-[11px] text-slate-400 dark:text-slate-500 mb-1.5 block">指标类别</label>
            <select
              value={metricCategory}
              onChange={(e) => setMetricCategory(e.target.value)}
              className="w-full bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-[12px] text-slate-300 dark:text-slate-600 focus:outline-none focus:border-cyan-500/50 transition"
            >
              <option value="">全部类别</option>
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {/* item_key input */}
          <div>
            <label className="text-[11px] text-slate-400 dark:text-slate-500 mb-1.5 block">Item Key</label>
            <div className="relative">
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-300 dark:text-slate-600" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2 9a7 7 0 1112.452 4.391l3.328 3.329a.75.75 0 11-1.06 1.06l-3.329-3.328A7 7 0 012 9z" clipRule="evenodd" />
              </svg>
              <input
                type="text"
                value={itemKey}
                onChange={(e) => setItemKey(e.target.value)}
                placeholder="item_key..."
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
      <div className="bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-2xl overflow-x-auto animate-rise" style={{ animationDelay: '0.05s' }}>
        <table className="w-full min-w-[1100px] text-[13px]">
          <thead>
            <tr className="text-[11px] text-slate-400 dark:text-slate-500 uppercase tracking-wider border-b border-slate-200/60 dark:border-slate-800/60">
              <th className="px-4 py-3 text-left">站点</th>
              <th className="px-4 py-3 text-left">主机</th>
              <th className="px-4 py-3 text-left">指标类别</th>
              <th className="px-4 py-3 text-left">Item Key</th>
              <th className="px-4 py-3 text-left">指标名称</th>
              <th className="px-4 py-3 text-left">最近值</th>
              <th className="px-4 py-3 text-left">单位</th>
              <th className="px-4 py-3 text-left">阈值</th>
              <th className="px-4 py-3 text-left">快照时间</th>
              <th className="px-4 py-3 text-left">变更</th>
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
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-4 py-16 text-center">
                  <div className="flex flex-col items-center">
                    <div className="w-12 h-12 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 flex items-center justify-center mb-3">
                      <svg className="w-5 h-5 text-slate-400 dark:text-slate-500" viewBox="0 0 20 20" fill="currentColor">
                        <path d="M5 3a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2V5a2 2 0 00-2-2H5zM5 11a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2v-2a2 2 0 00-2-2H5zM11 5a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V5zM11 13a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                      </svg>
                    </div>
                    <p className="text-slate-400 dark:text-slate-500 text-[13px]">暂无数据</p>
                    <p className="text-slate-300 dark:text-slate-600 text-[11px] mt-0.5">调整筛选条件或等待快照导入</p>
                  </div>
                </td>
              </tr>
            ) : (
              items.map((item, i) => {
                const isRemoved = item.change_type === 'removed'
                return (
                <tr
                  key={item.id}
                  className={`border-b border-slate-200/40 dark:border-slate-800/40 hover:bg-slate-200/20 dark:hover:bg-slate-800/20 transition animate-rise ${isRemoved ? 'opacity-50' : ''}`}
                  style={{ animationDelay: `${i * 0.015}s` }}
                >
                  <td className="px-4 py-3">
                    <span className={`${isRemoved ? 'text-slate-400 dark:text-slate-500 line-through' : 'text-slate-600 dark:text-slate-300'}`}>{item.site_name}</span>
                  </td>
                  <td className="px-4 py-3">
                    <div>
                      <span className={`font-medium ${isRemoved ? 'text-slate-400 dark:text-slate-500 line-through' : 'text-slate-700 dark:text-slate-200'}`}>{item.host}</span>
                      {item.host_ip && (
                        <span className={`block text-[11px] ${isRemoved ? 'text-slate-400 dark:text-slate-500' : 'text-slate-400 dark:text-slate-500'}`}>{item.host_ip}</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <CategoryBadge name={item.metric_category} />
                  </td>
                  <td className="px-4 py-3 max-w-[260px]">
                    <span className={`font-mono text-[11px] truncate block ${isRemoved ? 'text-slate-400 dark:text-slate-500 line-through' : 'text-slate-600 dark:text-slate-300'}`} title={item.item_key}>
                      {item.item_key}
                    </span>
                  </td>
                  <td className="px-4 py-3 max-w-[200px]">
                    <span className={`truncate block ${isRemoved ? 'text-slate-400 dark:text-slate-500 line-through' : 'text-slate-400 dark:text-slate-500'}`} title={item.item_name ?? ''}>
                      {item.item_name || '-'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`font-mono text-[12px] ${isRemoved ? 'text-slate-400 dark:text-slate-500 line-through' : 'text-slate-700 dark:text-slate-200'}`}>{item.last_value ?? '-'}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-[12px] ${isRemoved ? 'text-slate-400 dark:text-slate-500 line-through' : 'text-slate-400 dark:text-slate-500'}`}>{item.units || '-'}</span>
                  </td>
                  <td className="px-4 py-3">
                    <ThresholdCell thresholds={item.thresholds} isRemoved={isRemoved} />
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className={`font-mono text-[11px] ${isRemoved ? 'text-slate-300 dark:text-slate-600' : 'text-slate-400 dark:text-slate-500'}`}>
                      {formatTimestamp(item.snapshot_at)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <ChangeTypeBadge type={item.change_type} />
                  </td>
                </tr>
                )
              })
            )}
          </tbody>
        </table>

        {/* Pagination */}
        {!loading && items.length > 0 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-slate-200/60 dark:border-slate-800/60 text-[12px] text-slate-400 dark:text-slate-500">
            <span>
              显示 {(page - 1) * PAGE_SIZE + 1}-{Math.min(page * PAGE_SIZE, total)} 条,  共 {total} 条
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
              {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
                let p: number
                if (totalPages <= 7) {
                  p = i + 1
                } else if (page <= 4) {
                  p = i + 1
                } else if (page >= totalPages - 3) {
                  p = totalPages - 6 + i
                } else {
                  p = page - 3 + i
                }
                return (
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
                )
              })}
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
    </div>
  )
}

export default Inventory
