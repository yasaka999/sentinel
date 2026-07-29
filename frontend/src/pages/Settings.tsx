import { useState, useEffect, useCallback } from 'react'
import Sites from './Sites'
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
import type {
  MetricGroup,
  MetricGroupCreateInput,
  MetricGroupUpdateInput,
} from '../types/metricGroup'
import {
  listMetricGroups,
  createMetricGroup,
  updateMetricGroup,
  deleteMetricGroup,
  reorderMetricGroups,
  seedMetricGroups,
} from '../api/metricGroup'

/* ── Constants ─────────────────────────────────────────── */

type SettingsTab = 'sites' | 'groups' | 'categories'

const COLOR_OPTIONS = [
  { value: 'cyan', bg: 'bg-cyan-400', ring: 'ring-cyan-400/40', dot: '#22d3ee' },
  { value: 'blue', bg: 'bg-blue-400', ring: 'ring-blue-400/40', dot: '#60a5fa' },
  { value: 'violet', bg: 'bg-violet-400', ring: 'ring-violet-400/40', dot: '#a78bfa' },
  { value: 'orange', bg: 'bg-orange-400', ring: 'ring-orange-400/40', dot: '#fb923c' },
  { value: 'emerald', bg: 'bg-emerald-400', ring: 'ring-emerald-400/40', dot: '#34d399' },
  { value: 'amber', bg: 'bg-amber-400', ring: 'ring-amber-400/40', dot: '#fbbf24' },
] as const

const colorMap = Object.fromEntries(COLOR_OPTIONS.map((c) => [c.value, c])) as Record<
  string,
  (typeof COLOR_OPTIONS)[number]
>

/* ── Shared Components ─────────────────────────────────── */

function PatternCell({ patterns }: { patterns: string }) {
  const lines = patterns.split('\n').filter(Boolean)
  const first = lines[0] ?? ''
  const rest = lines.length - 1

  return (
    <div className="min-w-0">
      <span className="font-mono text-[12px] text-slate-300 dark:text-slate-600 block truncate max-w-[220px]">
        {first}
      </span>
      {rest > 0 && (
        <span className="text-[10px] text-slate-400 dark:text-slate-500">+{rest} more</span>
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

function ColorDot({
  color,
  size = 'sm',
}: {
  color: string | null
  size?: 'sm' | 'md'
}) {
  const c = color ? colorMap[color] : null
  const dim = size === 'md' ? 'w-4 h-4' : 'w-2.5 h-2.5'
  if (!c) return <span className={`${dim} rounded-full bg-slate-600 inline-block`} />
  return <span className={`${dim} rounded-full ${c.bg} inline-block`} />
}

function ColorPicker({
  value,
  onChange,
}: {
  value: string
  onChange: (color: string) => void
}) {
  return (
    <div className="flex items-center gap-2.5">
      {COLOR_OPTIONS.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={`w-7 h-7 rounded-full ${opt.bg} transition ${
            value === opt.value
              ? `ring-2 ${opt.ring} scale-110`
              : 'opacity-50 hover:opacity-80'
          }`}
        />
      ))}
    </div>
  )
}

function CloseIcon() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
      <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
    </svg>
  )
}

function SpinnerIcon() {
  return (
    <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z"
        clipRule="evenodd"
      />
    </svg>
  )
}

function ModalWrapper({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-white dark:bg-[#0b1222] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-2xl p-6 w-[520px] animate-rise shadow-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-slate-800 dark:text-slate-100 text-section">{title}</h2>
          <button
            onClick={onClose}
            className="text-slate-400 dark:text-slate-500 hover:text-slate-300 dark:hover:text-slate-600 transition p-1"
          >
            <CloseIcon />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

const inputCls =
  'w-full bg-slate-50 dark:bg-[#060b18] border border-slate-300 dark:border-[rgba(148,163,184,0.20)] rounded-lg px-3 py-2.5 text-[13px] text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition'

/* ── Metric Group Form Modal ───────────────────────────── */

interface GroupFormData {
  name: string
  display_name: string
  color: string
  description: string
  sort_order: string
}

const emptyGroupForm: GroupFormData = {
  name: '',
  display_name: '',
  color: 'cyan',
  description: '',
  sort_order: '',
}

function MetricGroupFormModal({
  initial,
  onClose,
  onSave,
}: {
  initial: MetricGroup | null
  onClose: () => void
  onSave: () => void
}) {
  const [form, setForm] = useState<GroupFormData>(
    initial
      ? {
          name: initial.name,
          display_name: initial.display_name,
          color: initial.color ?? 'cyan',
          description: initial.description ?? '',
          sort_order: initial.sort_order > 0 ? String(initial.sort_order) : '',
        }
      : emptyGroupForm,
  )
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isEdit = initial !== null

  const updateField = <K extends keyof GroupFormData>(field: K, value: GroupFormData[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      if (!form.name.trim() || !form.display_name.trim()) return
      setLoading(true)
      setError(null)
      try {
        if (isEdit && initial) {
          const data: MetricGroupUpdateInput = {
            name: form.name.trim(),
            display_name: form.display_name.trim(),
            color: form.color,
          }
          if (form.description.trim()) data.description = form.description.trim()
          if (form.sort_order) data.sort_order = parseInt(form.sort_order, 10)
          await updateMetricGroup(initial.id, data)
        } else {
          const data: MetricGroupCreateInput = {
            name: form.name.trim(),
            display_name: form.display_name.trim(),
            color: form.color,
          }
          if (form.description.trim()) data.description = form.description.trim()
          if (form.sort_order) data.sort_order = parseInt(form.sort_order, 10)
          await createMetricGroup(data)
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

  return (
    <ModalWrapper title={isEdit ? '编辑指标分组' : '新建指标分组'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">
            名称 <span className="text-rose-400">*</span>
          </label>
          <input
            type="text"
            value={form.name}
            onChange={(e) => updateField('name', e.target.value)}
            placeholder="kebab-case，如 host_resource"
            className={`${inputCls} font-mono`}
            required
            autoFocus
            disabled={isEdit}
          />
          <p className="text-[10px] text-slate-300 dark:text-slate-600 mt-1">唯一标识，创建后不可修改</p>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">
            显示名称 <span className="text-rose-400">*</span>
          </label>
          <input
            type="text"
            value={form.display_name}
            onChange={(e) => updateField('display_name', e.target.value)}
            placeholder="如：主机资源"
            className={inputCls}
            required
          />
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">颜色</label>
          <ColorPicker value={form.color} onChange={(c) => updateField('color', c)} />
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">描述</label>
          <input
            type="text"
            value={form.description}
            onChange={(e) => updateField('description', e.target.value)}
            placeholder="可选，描述该分组的用途"
            className={inputCls}
          />
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">排序序号</label>
          <input
            type="number"
            value={form.sort_order}
            onChange={(e) => updateField('sort_order', e.target.value)}
            placeholder="留空则自动排序"
            className={inputCls}
          />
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
            disabled={!form.name.trim() || !form.display_name.trim() || loading}
            className="px-4 py-2.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-300 text-[13px] font-medium transition flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {loading ? <SpinnerIcon /> : <CheckIcon />}
            {loading ? '保存中...' : '保存'}
          </button>
        </div>
      </form>
    </ModalWrapper>
  )
}

/* ── Baseline Config Form Modal ────────────────────────── */

interface BaselineFormData {
  metric_category: string
  item_key_patterns: string
  baseline_threshold: string
  is_enabled: boolean
  sort_order: string
  description: string
  group_id: string
}

const emptyBaselineForm: BaselineFormData = {
  metric_category: '',
  item_key_patterns: '',
  baseline_threshold: '',
  is_enabled: true,
  sort_order: '0',
  description: '',
  group_id: '',
}

function BaselineFormModal({
  initial,
  groups,
  onClose,
  onSave,
}: {
  initial: BaselineConfig | null
  groups: MetricGroup[]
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
          sort_order: String(initial.sort_order),
          description: initial.description ?? '',
          group_id: initial.group_id != null ? String(initial.group_id) : '',
        }
      : emptyBaselineForm,
  )
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isEdit = initial !== null

  const updateField = <K extends keyof BaselineFormData>(field: K, value: BaselineFormData[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      if (!form.metric_category.trim() || !form.item_key_patterns.trim() || !form.baseline_threshold.trim()) return
      setLoading(true)
      setError(null)
      try {
        const groupId = form.group_id ? parseInt(form.group_id, 10) : null

        if (isEdit && initial) {
          const data: BaselineConfigUpdateInput = {
            metric_category: form.metric_category.trim(),
            item_key_patterns: form.item_key_patterns.trim(),
            baseline_threshold: form.baseline_threshold.trim(),
            is_enabled: form.is_enabled,
            sort_order: parseInt(form.sort_order, 10) || 0,
            group_id: groupId,
          }
          if (form.description.trim()) data.description = form.description.trim()
          await updateBaselineConfig(initial.id, data)
        } else {
          const data: BaselineConfigCreateInput = {
            metric_category: form.metric_category.trim(),
            item_key_patterns: form.item_key_patterns.trim(),
            baseline_threshold: form.baseline_threshold.trim(),
            is_enabled: form.is_enabled,
            sort_order: parseInt(form.sort_order, 10) || 0,
            group_id: groupId,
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

  const enabledGroups = groups.filter((g) => g.is_enabled)

  return (
    <ModalWrapper title={isEdit ? '编辑指标配置' : '新建指标配置'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">
            指标类别 <span className="text-rose-400">*</span>
          </label>
          <input
            type="text"
            value={form.metric_category}
            onChange={(e) => updateField('metric_category', e.target.value)}
            placeholder="如: cpu, memory, disk"
            className={inputCls}
            required
            autoFocus
          />
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">
            匹配规则 <span className="text-rose-400">*</span>
          </label>
          <textarea
            value={form.item_key_patterns}
            onChange={(e) => updateField('item_key_patterns', e.target.value)}
            placeholder={"每行一个正则表达式，如:\n^cpu\\.usage.*$\n^system\\.cpu.*$"}
            rows={3}
            className={`${inputCls} resize-none font-mono`}
            required
          />
          <p className="text-[10px] text-slate-300 dark:text-slate-600 mt-1">支持正则表达式，每行一个模式</p>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">
            基线阈值 <span className="text-rose-400">*</span>
          </label>
          <input
            type="text"
            value={form.baseline_threshold}
            onChange={(e) => updateField('baseline_threshold', e.target.value)}
            placeholder="如: 80%, >90, <50"
            className={`${inputCls} font-mono`}
            required
          />
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">所属分组</label>
          <select
            value={form.group_id}
            onChange={(e) => updateField('group_id', e.target.value)}
            className={inputCls}
          >
            <option value="">未分组</option>
            {enabledGroups.map((g) => (
              <option key={g.id} value={String(g.id)}>
                {g.display_name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">启用状态</label>
            <div className="flex items-center gap-3 h-[42px]">
              <Toggle
                enabled={form.is_enabled}
                onToggle={() => updateField('is_enabled', !form.is_enabled)}
              />
              <span className="text-[13px] text-slate-300 dark:text-slate-600">
                {form.is_enabled ? '已启用' : '已禁用'}
              </span>
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">排序权重</label>
            <input
              type="number"
              value={form.sort_order}
              onChange={(e) => updateField('sort_order', e.target.value)}
              className={inputCls}
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 dark:text-slate-500 mb-1.5">描述</label>
          <input
            type="text"
            value={form.description}
            onChange={(e) => updateField('description', e.target.value)}
            placeholder="可选，描述该指标的用途"
            className={inputCls}
          />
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
            disabled={!form.metric_category.trim() || !form.item_key_patterns.trim() || !form.baseline_threshold.trim() || loading}
            className="px-4 py-2.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-300 text-[13px] font-medium transition flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {loading ? <SpinnerIcon /> : <CheckIcon />}
            {loading ? '保存中...' : '保存'}
          </button>
        </div>
      </form>
    </ModalWrapper>
  )
}

/* ── Metric Groups Tab ─────────────────────────────────── */

function MetricGroupsTab() {
  const [groups, setGroups] = useState<MetricGroup[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showModal, setShowModal] = useState(false)
  const [editingGroup, setEditingGroup] = useState<MetricGroup | null>(null)

  const fetchGroups = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await listMetricGroups()
      setGroups(data.items)
    } catch (err) {
      console.error('Failed to load metric groups:', err)
      setError(err instanceof Error ? err.message : '加载分组失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchGroups()
  }, [fetchGroups])

  const handleToggle = useCallback(
    async (group: MetricGroup) => {
      try {
        await updateMetricGroup(group.id, { is_enabled: !group.is_enabled })
        setGroups((prev) =>
          prev.map((g) => (g.id === group.id ? { ...g, is_enabled: !g.is_enabled } : g)),
        )
      } catch (err) {
        console.error('Failed to toggle group:', err)
      }
    },
    [],
  )

  const handleDelete = useCallback(
    async (group: MetricGroup) => {
      if (!window.confirm(`确定删除分组「${group.display_name}」？删除后该分组下的类别将归入未分组。`)) return
      try {
        await deleteMetricGroup(group.id)
        setGroups((prev) => prev.filter((g) => g.id !== group.id))
      } catch (err) {
        console.error('Failed to delete group:', err)
      }
    },
    [],
  )

  const handleMove = useCallback(
    async (index: number, direction: 'up' | 'down') => {
      const targetIndex = direction === 'up' ? index - 1 : index + 1
      if (targetIndex < 0 || targetIndex >= groups.length) return
      const newGroups = [...groups]
      ;[newGroups[index], newGroups[targetIndex]] = [newGroups[targetIndex]!, newGroups[index]!]
      const reorderItems = newGroups.map((g) => ({ id: g.id, sort_order: g.sort_order }))
      try {
        await reorderMetricGroups(reorderItems)
        setGroups(newGroups.map((g, i) => ({ ...g, sort_order: i + 1 })))
      } catch (err) {
        console.error('Failed to reorder groups:', err)
      }
    },
    [groups],
  )

  const handleSeed = useCallback(async () => {
    if (!window.confirm('重置将删除所有自定义分组，恢复 5 个默认分组。已有类别将重新分配到默认分组。确认？')) return
    try {
      await seedMetricGroups()
      fetchGroups()
    } catch (err) {
      console.error('Failed to seed groups:', err)
    }
  }, [fetchGroups])

  const handleEdit = useCallback((group: MetricGroup) => {
    setEditingGroup(group)
    setShowModal(true)
  }, [])

  const handleCloseModal = useCallback(() => {
    setShowModal(false)
    setEditingGroup(null)
  }, [])

  const handleSaveSuccess = useCallback(() => {
    setShowModal(false)
    setEditingGroup(null)
    fetchGroups()
  }, [fetchGroups])

  return (
    <>
      {/* Toolbar */}
      <div className="flex items-center justify-between animate-rise" style={{ animationDelay: '0.1s' }}>
        <p className="text-slate-400 dark:text-slate-500 text-[13px]">
          {loading ? '加载中...' : `共 ${groups.length} 个分组`}
        </p>
        <div className="flex items-center gap-3">
          <button
            onClick={handleSeed}
            className="px-4 py-2.5 rounded-lg border border-slate-300/40 dark:border-slate-700/40 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 text-[13px] font-medium transition flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M15.312 11.424a5.5 5.5 0 01-9.379 2.624l-1.22 1.22a.75.75 0 01-1.06-1.06l1.22-1.22A5.5 5.5 0 0111.424 4.688l-1.28-1.28a.75.75 0 011.06-1.06l2.5 2.5a.75.75 0 010 1.06l-2.5 2.5a.75.75 0 11-1.06-1.06l1.22-1.22a4 4 0 00-5.18 4.328l1.22-1.22a.75.75 0 111.06 1.06l-2.5 2.5a.75.75 0 01-1.06 0l-2.5-2.5a.75.75 0 011.06-1.06l1.28 1.28a5.5 5.5 0 019.38-2.624l1.22-1.22a.75.75 0 111.06 1.06l-1.22 1.22a4 4 0 01-5.18 4.328z"
                clipRule="evenodd"
              />
            </svg>
            重置默认
          </button>
          <button
            onClick={() => setShowModal(true)}
            className="px-4 py-2.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-300 text-[13px] font-medium transition flex items-center gap-2"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
              <path d="M10.75 4.75a.75.75 0 00-1.5 0v4.5h-4.5a.75.75 0 000 1.5h4.5v4.5a.75.75 0 001.5 0v-4.5h4.5a.75.75 0 000-1.5h-4.5v-4.5z" />
            </svg>
            新建分组
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl px-4 py-3 text-rose-600 dark:text-rose-300 text-[13px] animate-rise">
          {error}
        </div>
      )}

      {/* Table */}
      {loading ? (
        <div className="bg-white dark:bg-[#0b1222] rounded-2xl border border-slate-200 dark:border-[rgba(148,163,184,0.10)] overflow-hidden animate-rise" style={{ animationDelay: '0.15s' }}>
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="flex items-center gap-4 px-5 py-4 border-b border-slate-200/40 dark:border-slate-800/40 last:border-0 animate-pulse"
              style={{ animationDelay: `${i * 0.05}s` }}
            >
              <div className="h-3.5 bg-slate-200/60 dark:bg-slate-800/60 rounded w-4" />
              <div className="h-3.5 bg-slate-200/60 dark:bg-slate-800/60 rounded w-24" />
              <div className="h-3.5 bg-slate-200/60 dark:bg-slate-800/60 rounded w-20" />
              <div className="h-3.5 bg-slate-200/60 dark:bg-slate-800/60 rounded w-16" />
              <div className="h-5 bg-slate-200/60 dark:bg-slate-800/60 rounded-full w-9" />
              <div className="flex-1" />
              <div className="h-6 bg-slate-200/60 dark:bg-slate-800/60 rounded w-20" />
            </div>
          ))}
        </div>
      ) : groups.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 animate-rise">
          <div className="w-16 h-16 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 flex items-center justify-center mb-4">
            <svg className="w-6 h-6 text-slate-400 dark:text-slate-500" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M10 3.75a.75.75 0 01.673.418l1.882 3.815 4.21.612a.75.75 0 01.416 1.279l-3.046 2.97.719 4.192a.75.75 0 01-1.088.791L10 15.347l-3.766 1.98a.75.75 0 01-1.088-.79l.72-4.194L2.818 9.872a.75.75 0 01.416-1.28l4.21-.611 1.883-3.815A.75.75 0 0110 3.75z"
                clipRule="evenodd"
              />
            </svg>
          </div>
          <p className="text-slate-400 dark:text-slate-500 text-[13px] mb-1">暂无指标分组</p>
          <p className="text-slate-300 dark:text-slate-600 text-[11px]">
            点击右上角「新建分组」或「重置默认」开始
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#0b1222] rounded-2xl border border-slate-200 dark:border-[rgba(148,163,184,0.10)] overflow-hidden animate-rise" style={{ animationDelay: '0.15s' }}>
          {/* Table header */}
          <div className="flex items-center gap-4 px-5 py-3 border-b border-slate-200/60 dark:border-slate-800/60 text-[11px] text-slate-400 dark:text-slate-500 font-medium">
            <div className="w-[40px] shrink-0">颜色</div>
            <div className="w-[140px] shrink-0">名称</div>
            <div className="w-[120px] shrink-0">显示名称</div>
            <div className="w-[80px] shrink-0 text-center">类别数</div>
            <div className="w-[80px] shrink-0 text-center">排序</div>
            <div className="w-[60px] shrink-0">状态</div>
            <div className="flex-1" />
            <div className="w-[140px] shrink-0 text-right">操作</div>
          </div>

          {/* Table rows */}
          {groups.map((group, index) => (
            <div
              key={group.id}
              className="flex items-center gap-4 px-5 py-3.5 border-b border-slate-200/40 dark:border-slate-800/40 last:border-0 hover:bg-slate-200/20 dark:hover:bg-slate-800/20 transition"
            >
              <div className="w-[40px] shrink-0 flex items-center">
                <ColorDot color={group.color} size="md" />
              </div>
              <div className="w-[140px] shrink-0">
                <span className="font-mono text-[12px] text-slate-300 dark:text-slate-600">{group.name}</span>
              </div>
              <div className="w-[120px] shrink-0">
                <span className="text-slate-700 dark:text-slate-200 text-[13px] font-medium">{group.display_name}</span>
              </div>
              <div className="w-[80px] shrink-0 text-center">
                <span className="text-slate-400 dark:text-slate-500 text-[13px] font-mono">{group.category_count}</span>
              </div>
              <div className="w-[80px] shrink-0 flex items-center justify-center gap-1">
                <span className="text-slate-400 dark:text-slate-500 text-[13px] font-mono mr-1">{group.sort_order}</span>
                <button
                  onClick={() => handleMove(index, 'up')}
                  disabled={index === 0}
                  className="p-0.5 rounded text-slate-400 dark:text-slate-500 hover:text-slate-300 dark:hover:text-slate-600 disabled:opacity-20 disabled:cursor-not-allowed transition"
                >
                  <svg className="w-3 h-3" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M10 3a.75.75 0 01.53.22l4.25 4.25a.75.75 0 11-1.06 1.06L10 4.81 6.28 8.53a.75.75 0 01-1.06-1.06l4.25-4.25A.75.75 0 0110 3z" clipRule="evenodd" />
                  </svg>
                </button>
                <button
                  onClick={() => handleMove(index, 'down')}
                  disabled={index === groups.length - 1}
                  className="p-0.5 rounded text-slate-400 dark:text-slate-500 hover:text-slate-300 dark:hover:text-slate-600 disabled:opacity-20 disabled:cursor-not-allowed transition"
                >
                  <svg className="w-3 h-3" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M10 17a.75.75 0 01-.53-.22l-4.25-4.25a.75.75 0 111.06-1.06L10 15.19l3.72-3.72a.75.75 0 111.06 1.06l-4.25 4.25a.75.75 0 01-.53.22z" clipRule="evenodd" />
                  </svg>
                </button>
              </div>
              <div className="w-[60px] shrink-0">
                <Toggle enabled={group.is_enabled} onToggle={() => handleToggle(group)} />
              </div>
              <div className="flex-1" />
              <div className="w-[140px] shrink-0 flex items-center justify-end gap-2">
                <button
                  onClick={() => handleEdit(group)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] text-slate-400 dark:text-slate-500 hover:text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/10 transition"
                >
                  编辑
                </button>
                <button
                  onClick={() => handleDelete(group)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 transition"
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
        <MetricGroupFormModal
          initial={editingGroup}
          onClose={handleCloseModal}
          onSave={handleSaveSuccess}
        />
      )}
    </>
  )
}

/* ── Metric Categories Tab ─────────────────────────────── */

function MetricCategoriesTab({ groups }: { groups: MetricGroup[] }) {
  const [items, setItems] = useState<BaselineConfig[]>([])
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
    <>
      {/* Toolbar */}
      <div className="flex items-center justify-between animate-rise" style={{ animationDelay: '0.1s' }}>
        <div className="relative max-w-xs flex-1">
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
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="搜索指标类别..."
            className="w-full bg-white dark:bg-[#0b1222] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-lg pl-9 pr-3 py-2 text-[13px] text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition"
          />
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleSeed}
            className="px-4 py-2.5 rounded-lg border border-slate-300/40 dark:border-slate-700/40 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 text-[13px] font-medium transition flex items-center gap-2"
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
            className="px-4 py-2.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-300 text-[13px] font-medium transition flex items-center gap-2"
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
        <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl px-4 py-3 text-rose-600 dark:text-rose-300 text-[13px] animate-rise">
          {error}
        </div>
      )}

      {/* Table */}
      {loading ? (
        <div className="bg-white dark:bg-[#0b1222] rounded-2xl border border-slate-200 dark:border-[rgba(148,163,184,0.10)] overflow-hidden animate-rise" style={{ animationDelay: '0.15s' }}>
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="flex items-center gap-4 px-5 py-4 border-b border-slate-200/40 dark:border-slate-800/40 last:border-0 animate-pulse"
              style={{ animationDelay: `${i * 0.05}s` }}
            >
              <div className="h-3.5 bg-slate-200/60 dark:bg-slate-800/60 rounded w-20" />
              <div className="h-3.5 bg-slate-200/60 dark:bg-slate-800/60 rounded w-40" />
              <div className="h-3.5 bg-slate-200/60 dark:bg-slate-800/60 rounded w-16" />
              <div className="h-3.5 bg-slate-200/60 dark:bg-slate-800/60 rounded w-20" />
              <div className="h-5 bg-slate-200/60 dark:bg-slate-800/60 rounded-full w-9" />
              <div className="h-3.5 bg-slate-200/60 dark:bg-slate-800/60 rounded w-8" />
              <div className="flex-1" />
              <div className="h-6 bg-slate-200/60 dark:bg-slate-800/60 rounded w-12" />
              <div className="h-6 bg-slate-200/60 dark:bg-slate-800/60 rounded w-12" />
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 animate-rise">
          <div className="w-16 h-16 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 border border-slate-300 dark:border-slate-700 flex items-center justify-center mb-4">
            <svg className="w-6 h-6 text-slate-400 dark:text-slate-500" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M10 3.75a.75.75 0 01.673.418l1.882 3.815 4.21.612a.75.75 0 01.416 1.279l-3.046 2.97.719 4.192a.75.75 0 01-1.088.791L10 15.347l-3.766 1.98a.75.75 0 01-1.088-.79l.72-4.194L2.818 9.872a.75.75 0 01.416-1.28l4.21-.611 1.883-3.815A.75.75 0 0110 3.75z"
                clipRule="evenodd"
              />
            </svg>
          </div>
          <p className="text-slate-400 dark:text-slate-500 text-[13px] mb-1">暂无基线指标配置</p>
          <p className="text-slate-300 dark:text-slate-600 text-[11px]">
            {searchFilter
              ? '调整搜索关键字或清除过滤'
              : '点击右上角「新建指标」或「恢复默认配置」开始'}
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-[#0b1222] rounded-2xl border border-slate-200 dark:border-[rgba(148,163,184,0.10)] overflow-hidden animate-rise" style={{ animationDelay: '0.15s' }}>
          {/* Table header */}
          <div className="flex items-center gap-4 px-5 py-3 border-b border-slate-200/60 dark:border-slate-800/60 text-[11px] text-slate-400 dark:text-slate-500 font-medium">
            <div className="w-[120px] shrink-0">指标类别</div>
            <div className="w-[240px] shrink-0">匹配规则</div>
            <div className="w-[120px] shrink-0">基线阈值</div>
            <div className="w-[100px] shrink-0">所属分组</div>
            <div className="w-[60px] shrink-0">状态</div>
            <div className="w-[50px] shrink-0">排序</div>
            <div className="flex-1" />
            <div className="w-[110px] shrink-0 text-right">操作</div>
          </div>

          {/* Table rows */}
          {filteredItems.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-4 px-5 py-3.5 border-b border-slate-200/40 dark:border-slate-800/40 last:border-0 hover:bg-slate-200/20 dark:hover:bg-slate-800/20 transition"
            >
              <div className="w-[120px] shrink-0">
                <span className="text-slate-700 dark:text-slate-200 text-[13px] font-medium">{item.metric_category}</span>
              </div>
              <div className="w-[240px] shrink-0">
                <PatternCell patterns={item.item_key_patterns} />
              </div>
              <div className="w-[120px] shrink-0">
                <span className="font-mono text-[12px] text-cyan-600 dark:text-cyan-300">{item.baseline_threshold}</span>
              </div>
              <div className="w-[100px] shrink-0">
                {item.group_name ? (
                  <span className="inline-flex items-center gap-1.5 text-[12px] text-slate-300 dark:text-slate-600">
                    <ColorDot
                      color={groups.find((g) => g.id === item.group_id)?.color ?? null}
                    />
                    {item.group_name}
                  </span>
                ) : (
                  <span className="text-[12px] text-slate-300 dark:text-slate-600">未分组</span>
                )}
              </div>
              <div className="w-[60px] shrink-0">
                <Toggle enabled={item.is_enabled} onToggle={() => handleToggle(item)} />
              </div>
              <div className="w-[50px] shrink-0">
                <span className="text-slate-400 dark:text-slate-500 text-[13px] font-mono">{item.sort_order}</span>
              </div>
              <div className="flex-1" />
              <div className="w-[110px] shrink-0 flex items-center justify-end gap-2">
                <button
                  onClick={() => handleEdit(item)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] text-slate-400 dark:text-slate-500 hover:text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/10 transition"
                >
                  编辑
                </button>
                <button
                  onClick={() => handleDelete(item)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 transition"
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
          groups={groups}
          onClose={handleCloseModal}
          onSave={handleSaveSuccess}
        />
      )}
    </>
  )
}

/* ── Main Settings Page ────────────────────────────────── */

function Settings() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('sites')
  const [groups, setGroups] = useState<MetricGroup[]>([])

  // Fetch groups once for use in categories tab (group dropdown)
  const fetchGroups = useCallback(async () => {
    try {
      const data = await listMetricGroups()
      setGroups(data.items)
    } catch {
      // silent — groups tab handles its own errors
    }
  }, [])

  useEffect(() => {
    fetchGroups()
  }, [fetchGroups])

  const tabs: { key: SettingsTab; label: string }[] = [
    { key: 'sites', label: '站点管理' },
    { key: 'groups', label: '指标分组' },
    { key: 'categories', label: '指标类别' },
  ]

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="animate-rise">
        <h1 className="text-slate-800 dark:text-slate-100 text-page-title">系统设置</h1>
        <p className="text-slate-400 dark:text-slate-500 text-body mt-1">
          管理站点、指标分组与基线监控指标配置
        </p>
      </div>

      {/* Tab Switcher — Coverage.tsx pill style */}
      <div className="flex items-center gap-0.5 bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg p-0.5 text-[12px] w-fit animate-rise" style={{ animationDelay: '0.05s' }}>
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`px-3 py-1.5 rounded-md transition ${
              activeTab === tab.key
                ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 font-medium'
                : 'text-slate-400 dark:text-slate-500 hover:text-slate-300 dark:hover:text-slate-600'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'sites' ? (
        <Sites embedded />
      ) : activeTab === 'groups' ? (
        <MetricGroupsTab />
      ) : (
        <MetricCategoriesTab groups={groups} />
      )}
    </div>
  )
}

export default Settings
