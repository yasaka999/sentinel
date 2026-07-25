import { useState, useEffect, useCallback } from 'react'
import type {
  BaselineConfig,
  BaselineConfigCreateInput,
  BaselineConfigUpdateInput,
} from '../types/settings'
import {
  listBaselineConfigs,
  createBaselineConfig,
  updateBaselineConfig,
  deleteBaselineConfig,
  seedDefaultBaselineConfigs,
} from '../api/settings'

function PatternCell({ patterns }: { patterns: string }) {
  const lines = patterns.split('\n').filter(Boolean)
  const first = lines[0] ?? ''
  const rest = lines.length - 1

  return (
    <div className="min-w-0">
      <span className="font-mono text-[12px] text-slate-300 block truncate max-w-[220px]">
        {first}
      </span>
      {rest > 0 && (
        <span className="text-[10px] text-slate-500">+{rest} more</span>
      )}
    </div>
  )
}

function Toggle({
  enabled,
  onToggle,
}: {
  enabled: boolean
  onToggle: () => void
}) {
  return (
    <button
      onClick={onToggle}
      className={`relative w-9 h-5 rounded-full transition ${
        enabled ? 'bg-emerald-500/30' : 'bg-slate-700'
      }`}
    >
      <div
        className={`absolute top-0.5 w-4 h-4 rounded-full transition ${
          enabled
            ? 'right-0.5 bg-emerald-400'
            : 'left-0.5 bg-slate-500'
        }`}
      />
    </button>
  )
}

interface BaselineFormData {
  metric_category: string
  item_key_patterns: string
  baseline_threshold: string
  is_enabled: boolean
  sort_order: number
  description: string
}

const emptyForm: BaselineFormData = {
  metric_category: '',
  item_key_patterns: '',
  baseline_threshold: '',
  is_enabled: true,
  sort_order: 0,
  description: '',
}

function BaselineFormModal({
  initial,
  onClose,
  onSave,
}: {
  initial: BaselineConfig | null
  onClose: () => void
  onSave: () => void
}) {
  const [form, setForm] = useState<BaselineFormData>(
    initial
      ? {
          metric_category: initial.metric_category,
          item_key_patterns: initial.item_key_patterns,
          baseline_threshold: initial.baseline_threshold,
          is_enabled: initial.is_enabled,
          sort_order: initial.sort_order,
          description: initial.description ?? '',
        }
      : emptyForm,
  )
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isEdit = initial !== null

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      if (!form.metric_category.trim() || !form.item_key_patterns.trim() || !form.baseline_threshold.trim()) return
      setLoading(true)
      setError(null)
      try {
        if (isEdit && initial) {
          const data: BaselineConfigUpdateInput = {
            metric_category: form.metric_category.trim(),
            item_key_patterns: form.item_key_patterns.trim(),
            baseline_threshold: form.baseline_threshold.trim(),
            is_enabled: form.is_enabled,
            sort_order: form.sort_order,
          }
          if (form.description.trim()) data.description = form.description.trim()
          await updateBaselineConfig(initial.id, data)
        } else {
          const data: BaselineConfigCreateInput = {
            metric_category: form.metric_category.trim(),
            item_key_patterns: form.item_key_patterns.trim(),
            baseline_threshold: form.baseline_threshold.trim(),
            is_enabled: form.is_enabled,
            sort_order: form.sort_order,
          }
          if (form.description.trim()) data.description = form.description.trim()
          await createBaselineConfig(data)
        }
        onSave()
      } catch (err) {
        setError(err instanceof Error ? err.message : '保存失败，请重试')
      } finally {
        setLoading(false)
      }
    },
    [form, isEdit, initial, onSave],
  )

  const updateField = (field: keyof BaselineFormData, value: string | number | boolean) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-sentinel-card border border-sentinel-border-strong rounded-2xl p-6 w-[520px] animate-rise shadow-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-slate-100 text-section">{isEdit ? '编辑指标配置' : '新建指标配置'}</h2>
          <button
            onClick={onClose}
            className="text-slate-500 hover:text-slate-300 transition p-1"
          >
            <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
              <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1.5">
              指标类别 <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              value={form.metric_category}
              onChange={(e) => updateField('metric_category', e.target.value)}
              placeholder="如: cpu, memory, disk"
              className="w-full bg-sentinel-bg border border-sentinel-border-strong rounded-lg px-3 py-2.5 text-[13px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition"
              required
              autoFocus
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1.5">
              匹配规则 <span className="text-rose-400">*</span>
            </label>
            <textarea
              value={form.item_key_patterns}
              onChange={(e) => updateField('item_key_patterns', e.target.value)}
              placeholder={"每行一个正则表达式，如:\n^cpu\\.usage.*$\n^system\\.cpu.*$"}
              rows={3}
              className="w-full bg-sentinel-bg border border-sentinel-border-strong rounded-lg px-3 py-2.5 text-[13px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition resize-none font-mono"
              required
            />
            <p className="text-[10px] text-slate-600 mt-1">支持正则表达式，每行一个模式</p>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1.5">
              基线阈值 <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              value={form.baseline_threshold}
              onChange={(e) => updateField('baseline_threshold', e.target.value)}
              placeholder="如: 80%, >90, <50"
              className="w-full bg-sentinel-bg border border-sentinel-border-strong rounded-lg px-3 py-2.5 text-[13px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition font-mono"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1.5">启用状态</label>
              <div className="flex items-center gap-3 h-[42px]">
                <Toggle
                  enabled={form.is_enabled}
                  onToggle={() => updateField('is_enabled', !form.is_enabled)}
                />
                <span className="text-[13px] text-slate-300">
                  {form.is_enabled ? '已启用' : '已禁用'}
                </span>
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1.5">排序权重</label>
              <input
                type="number"
                value={form.sort_order}
                onChange={(e) => updateField('sort_order', parseInt(e.target.value) || 0)}
                className="w-full bg-sentinel-bg border border-sentinel-border-strong rounded-lg px-3 py-2.5 text-[13px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1.5">描述</label>
            <input
              type="text"
              value={form.description}
              onChange={(e) => updateField('description', e.target.value)}
              placeholder="可选，描述该指标的用途"
              className="w-full bg-sentinel-bg border border-sentinel-border-strong rounded-lg px-3 py-2.5 text-[13px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition"
            />
          </div>

          {error && (
            <div className="text-rose-300 text-[11px] bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-lg text-[13px] text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 transition"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!form.metric_category.trim() || !form.item_key_patterns.trim() || !form.baseline_threshold.trim() || loading}
              className="px-4 py-2.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 hover:bg-cyan-500/25 text-cyan-300 text-[13px] font-medium transition flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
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
                    d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z"
                    clipRule="evenodd"
                  />
                </svg>
              )}
              {loading ? '保存中...' : '保存'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function Settings() {
  const [items, setItems] = useState<BaselineConfig[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [searchFilter, setSearchFilter] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [editingItem, setEditingItem] = useState<BaselineConfig | null>(null)

  const fetchItems = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await listBaselineConfigs({ limit: 200 })
      setItems(data.items)
      setTotal(data.total)
    } catch (err) {
      console.error('Failed to load baseline configs:', err)
      setError(err instanceof Error ? err.message : '加载配置失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchItems()
  }, [fetchItems])

  const filteredItems = searchFilter.trim()
    ? items.filter((item) =>
        item.metric_category.toLowerCase().includes(searchFilter.trim().toLowerCase()),
      )
    : items

  const handleToggle = useCallback(
    async (item: BaselineConfig) => {
      try {
        await updateBaselineConfig(item.id, { is_enabled: !item.is_enabled })
        setItems((prev) =>
          prev.map((i) => (i.id === item.id ? { ...i, is_enabled: !i.is_enabled } : i)),
        )
      } catch (err) {
        console.error('Failed to toggle:', err)
      }
    },
    [],
  )

  const handleDelete = useCallback(async (item: BaselineConfig) => {
    if (!window.confirm(`确定删除指标配置「${item.metric_category}」？`)) return
    try {
      await deleteBaselineConfig(item.id)
      setItems((prev) => prev.filter((i) => i.id !== item.id))
      setTotal((prev) => prev - 1)
    } catch (err) {
      console.error('Failed to delete:', err)
    }
  }, [])

  const handleSeed = useCallback(async () => {
    if (!window.confirm('确定恢复默认配置？这将添加系统预设的基线指标配置。')) return
    try {
      await seedDefaultBaselineConfigs()
      fetchItems()
    } catch (err) {
      console.error('Failed to seed defaults:', err)
    }
  }, [fetchItems])

  const handleEdit = useCallback((item: BaselineConfig) => {
    setEditingItem(item)
    setShowModal(true)
  }, [])

  const handleCloseModal = useCallback(() => {
    setShowModal(false)
    setEditingItem(null)
  }, [])

  const handleSaveSuccess = useCallback(() => {
    setShowModal(false)
    setEditingItem(null)
    fetchItems()
  }, [fetchItems])

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="animate-rise">
        <h1 className="text-slate-100 text-page-title">系统设置</h1>
        <p className="text-slate-500 text-body mt-1">
          {loading ? '加载中...' : `共 ${total} 条基线监控指标配置`}
        </p>
      </div>

      {/* Tab */}
      <div className="flex items-center gap-1 border-b border-slate-800/60 animate-rise" style={{ animationDelay: '0.05s' }}>
        <button className="px-4 py-2.5 text-[13px] font-medium text-cyan-300 border-b-2 border-cyan-400 transition">
          基线指标配置
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex items-center justify-between animate-rise" style={{ animationDelay: '0.1s' }}>
        <div className="relative max-w-xs flex-1">
          <svg
            className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500"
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
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="搜索指标类别..."
            className="w-full bg-sentinel-card border border-sentinel-border rounded-lg pl-9 pr-3 py-2 text-[13px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition"
          />
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleSeed}
            className="px-4 py-2.5 rounded-lg border border-slate-700/40 hover:bg-slate-800/60 text-slate-400 hover:text-slate-200 text-[13px] font-medium transition flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M15.312 11.424a5.5 5.5 0 01-9.379 2.624l-1.22 1.22a.75.75 0 01-1.06-1.06l1.22-1.22A5.5 5.5 0 0111.424 4.688l-1.28-1.28a.75.75 0 011.06-1.06l2.5 2.5a.75.75 0 010 1.06l-2.5 2.5a.75.75 0 11-1.06-1.06l1.22-1.22a4 4 0 00-5.18 4.328l1.22-1.22a.75.75 0 111.06 1.06l-2.5 2.5a.75.75 0 01-1.06 0l-2.5-2.5a.75.75 0 011.06-1.06l1.28 1.28a5.5 5.5 0 019.38-2.624l1.22-1.22a.75.75 0 111.06 1.06l-1.22 1.22a4 4 0 01-5.18 4.328z"
                clipRule="evenodd"
              />
            </svg>
            恢复默认配置
          </button>
          <button
            onClick={() => setShowModal(true)}
            className="px-4 py-2.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 hover:bg-cyan-500/25 text-cyan-300 text-[13px] font-medium transition flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
              <path d="M10.75 4.75a.75.75 0 00-1.5 0v4.5h-4.5a.75.75 0 000 1.5h4.5v4.5a.75.75 0 001.5 0v-4.5h4.5a.75.75 0 000-1.5h-4.5v-4.5z" />
            </svg>
            新建指标
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl px-4 py-3 text-rose-300 text-[13px] animate-rise">
          {error}
        </div>
      )}

      {/* Table */}
      {loading ? (
        <div className="bg-sentinel-card rounded-2xl border border-sentinel-border overflow-hidden animate-rise" style={{ animationDelay: '0.15s' }}>
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="flex items-center gap-4 px-5 py-4 border-b border-slate-800/40 last:border-0 animate-pulse"
              style={{ animationDelay: `${i * 0.05}s` }}
            >
              <div className="h-3.5 bg-slate-800/60 rounded w-20" />
              <div className="h-3.5 bg-slate-800/60 rounded w-40" />
              <div className="h-3.5 bg-slate-800/60 rounded w-16" />
              <div className="h-5 bg-slate-800/60 rounded-full w-9" />
              <div className="h-3.5 bg-slate-800/60 rounded w-8" />
              <div className="flex-1" />
              <div className="h-6 bg-slate-800/60 rounded w-12" />
              <div className="h-6 bg-slate-800/60 rounded w-12" />
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 animate-rise">
          <div className="w-16 h-16 rounded-2xl bg-slate-800/60 border border-slate-700 flex items-center justify-center mb-4">
            <svg className="w-6 h-6 text-slate-500" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M10 3.75a.75.75 0 01.673.418l1.882 3.815 4.21.612a.75.75 0 01.416 1.279l-3.046 2.97.719 4.192a.75.75 0 01-1.088.791L10 15.347l-3.766 1.98a.75.75 0 01-1.088-.79l.72-4.194L2.818 9.872a.75.75 0 01.416-1.28l4.21-.611 1.883-3.815A.75.75 0 0110 3.75z"
                clipRule="evenodd"
              />
            </svg>
          </div>
          <p className="text-slate-500 text-[13px] mb-1">暂无基线指标配置</p>
          <p className="text-slate-600 text-[11px]">
            {searchFilter
              ? '调整搜索关键字或清除过滤'
              : '点击右上角「新建指标」或「恢复默认配置」开始'}
          </p>
        </div>
      ) : (
        <div className="bg-sentinel-card rounded-2xl border border-sentinel-border overflow-hidden animate-rise" style={{ animationDelay: '0.15s' }}>
          {/* Table header */}
          <div className="flex items-center gap-4 px-5 py-3 border-b border-slate-800/60 text-[11px] text-slate-500 font-medium">
            <div className="w-[120px] shrink-0">指标类别</div>
            <div className="w-[240px] shrink-0">匹配规则</div>
            <div className="w-[120px] shrink-0">基线阈值</div>
            <div className="w-[60px] shrink-0">状态</div>
            <div className="w-[50px] shrink-0">排序</div>
            <div className="flex-1" />
            <div className="w-[110px] shrink-0 text-right">操作</div>
          </div>

          {/* Table rows */}
          {filteredItems.map((item, index) => (
            <div
              key={item.id}
              className="flex items-center gap-4 px-5 py-3.5 border-b border-slate-800/40 last:border-0 hover:bg-slate-800/20 transition"
              style={{ animationDelay: `${index * 0.03}s` }}
            >
              <div className="w-[120px] shrink-0">
                <span className="text-slate-200 text-[13px] font-medium">{item.metric_category}</span>
              </div>
              <div className="w-[240px] shrink-0">
                <PatternCell patterns={item.item_key_patterns} />
              </div>
              <div className="w-[120px] shrink-0">
                <span className="font-mono text-[12px] text-cyan-300">{item.baseline_threshold}</span>
              </div>
              <div className="w-[60px] shrink-0">
                <Toggle enabled={item.is_enabled} onToggle={() => handleToggle(item)} />
              </div>
              <div className="w-[50px] shrink-0">
                <span className="text-slate-400 text-[13px] font-mono">{item.sort_order}</span>
              </div>
              <div className="flex-1" />
              <div className="w-[110px] shrink-0 flex items-center justify-end gap-2">
                <button
                  onClick={() => handleEdit(item)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] text-slate-400 hover:text-cyan-300 hover:bg-cyan-500/10 transition"
                >
                  编辑
                </button>
                <button
                  onClick={() => handleDelete(item)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] text-slate-400 hover:text-rose-300 hover:bg-rose-500/10 transition"
                >
                  删除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <BaselineFormModal
          initial={editingItem}
          onClose={handleCloseModal}
          onSave={handleSaveSuccess}
        />
      )}
    </div>
  )
}

export default Settings
