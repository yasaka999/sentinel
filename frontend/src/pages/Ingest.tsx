import { useState, useEffect, useCallback, useRef } from 'react'
import type { IngestPreview, IngestResult, ImportLog } from '../types/ingest'
import { previewPackage, ingestPackage, listImportLogs } from '../api/ingest'

type UploadState = 'idle' | 'previewing' | 'preview_ready' | 'ingesting' | 'done' | 'error'

type TimeFilter = '24h' | '7d'

const PAGE_SIZE = 10

/* ------------------------------------------------------------------ */
/*  Utility helpers                                                    */
/* ------------------------------------------------------------------ */

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function formatRelativeTime(dateStr: string | null): string {
  if (!dateStr) return '—'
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
  return `${Math.floor(days / 30)}个月前`
}

function formatTime(dateStr: string): string {
  const d = new Date(dateStr)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
}

function extractFileName(filePath: string | null): string {
  if (!filePath) return '—'
  const parts = filePath.split('/')
  return parts[parts.length - 1] ?? filePath
}

/* ------------------------------------------------------------------ */
/*  SVG Icon components                                                */
/* ------------------------------------------------------------------ */

function IconUpload({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  )
}

function IconShield({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path fillRule="evenodd" d="M9.661 2.237a.531.531 0 01.678 0 11.947 11.947 0 007.078 2.749.5.5 0 01.479.425c.069.52.104 1.05.104 1.59 0 5.162-3.26 9.563-7.834 11.256a.48.48 0 01-.332 0C5.26 16.564 2 12.163 2 7c0-.538.035-1.069.104-1.589a.5.5 0 01.48-.425 11.947 11.947 0 007.077-2.75z" clipRule="evenodd" />
    </svg>
  )
}

function IconLock({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd" />
    </svg>
  )
}

function IconFingerprint({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path fillRule="evenodd" d="M6.679 3.529A8.964 8.964 0 0110 2.75a8.963 8.963 0 018.114 5.12.75.75 0 01-1.345.664A7.464 7.464 0 0010 4.25c-1.394 0-2.692.384-3.794 1.054a.75.75 0 01-.786-1.264l.26-.511zM3.5 10a.75.75 0 01.75.75c0 2.511 1.029 4.781 2.698 6.408a.75.75 0 11-1.048 1.073A10.462 10.462 0 012.75 10.75a.75.75 0 01.75-.75zm5.25.75a.75.75 0 011.5 0v.025a5.25 5.25 0 01-3.21 4.832.75.75 0 11-.58-1.383 3.75 3.75 0 002.29-3.449v-.025zM10 8a.75.75 0 01.75.75v.025a3.25 3.25 0 01-1.956 2.974.75.75 0 11-.589-1.38A1.75 1.75 0 009.75 8.75.75.75 0 0110 8z" clipRule="evenodd" />
    </svg>
  )
}

function IconCheck({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z" clipRule="evenodd" />
    </svg>
  )
}

function IconX({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
    </svg>
  )
}

function IconFileZip({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path fillRule="evenodd" d="M4.5 2A1.5 1.5 0 003 3.5v13A1.5 1.5 0 004.5 18h11a1.5 1.5 0 001.5-1.5V7.621a1.5 1.5 0 00-.44-1.06l-3.12-3.122A1.5 1.5 0 0012.378 3H4.5zm2 4.75a.75.75 0 011.5 0v.5h.5a.75.75 0 010 1.5H8v.5a.75.75 0 01-1.5 0v-.5H6a.75.75 0 010-1.5h.5v-.5zM8 11a.75.75 0 01.75.75v1.5a.75.75 0 01-.75.75H6.5a.75.75 0 01-.75-.75v-1.5A.75.75 0 016.5 11H8zm5.25-.75a.75.75 0 00-1.5 0v3a.75.75 0 001.5 0v-3z" clipRule="evenodd" />
    </svg>
  )
}

function IconInfo({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a.75.75 0 000 1.5h.253a.25.25 0 01.244.304l-.459 2.066A1.75 1.75 0 0010.747 15H11a.75.75 0 000-1.5h-.253a.25.25 0 01-.244-.304l.459-2.066A1.75 1.75 0 009.253 9H9z" clipRule="evenodd" />
    </svg>
  )
}

function IconWarning({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path fillRule="evenodd" d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495zM10 5a.75.75 0 01.75.75v3.5a.75.75 0 01-1.5 0v-3.5A.75.75 0 0110 5zm0 9a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
    </svg>
  )
}

function IconRetry({ className = 'w-3 h-3' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="currentColor">
      <path fillRule="evenodd" d="M15.312 11.424a5.5 5.5 0 01-9.379 2.624l-1.42 1.42a.75.75 0 11-1.06-1.061l2.47-2.47a.75.75 0 011.06 0l2.47 2.47a.75.75 0 11-1.06 1.06l-1.22-1.219a4 4 0 006.827-1.824.75.75 0 011.312.001zM4.688 8.576a5.5 5.5 0 019.379-2.624l1.42-1.42a.75.75 0 111.06 1.061l-2.47 2.47a.75.75 0 01-1.06 0L10.547 5.6a.75.75 0 111.06-1.06l1.22 1.219A4 4 0 006 7.583a.75.75 0 01-1.312 0z" clipRule="evenodd" />
    </svg>
  )
}

function Spinner({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={`${className} animate-spin`} viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  )
}

/* ------------------------------------------------------------------ */
/*  Status badge config                                                */
/* ------------------------------------------------------------------ */

const statusBadge: Record<
  ImportLog['status'],
  { bg: string; border: string; text: string; label: string }
> = {
  success: {
    bg: 'bg-emerald-500/10',
    border: 'border-emerald-500/20',
    text: 'text-emerald-600 dark:text-emerald-300',
    label: '成功',
  },
  failed: {
    bg: 'bg-rose-500/10',
    border: 'border-rose-500/20',
    text: 'text-rose-600 dark:text-rose-300',
    label: '失败',
  },
  duplicate: {
    bg: 'bg-amber-500/10',
    border: 'border-amber-500/20',
    text: 'text-amber-600 dark:text-amber-300',
    label: '重复',
  },
}

/* ------------------------------------------------------------------ */
/*  Upload Zone                                                        */
/* ------------------------------------------------------------------ */

function UploadZone({
  onFileSelected,
}: {
  onFileSelected: (file: File) => void
}) {
  const [dragActive, setDragActive] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const validateFile = useCallback((file: File): string | null => {
    const maxSize = 50 * 1024 * 1024
    if (file.size > maxSize) return '文件超过 50MB 限制'
    const name = file.name.toLowerCase()
    if (!name.endsWith('.spkg') && !name.endsWith('.tar.gz')) {
      return '仅支持 .spkg 和 .tar.gz 格式'
    }
    return null
  }, [])

  const handleFile = useCallback(
    (file: File) => {
      const err = validateFile(file)
      if (err) {
        alert(err)
        return
      }
      onFileSelected(file)
    },
    [onFileSelected, validateFile],
  )

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setDragActive(false)
      const file = e.dataTransfer.files[0]
      if (file) handleFile(file)
    },
    [handleFile],
  )

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      if (file) handleFile(file)
      if (inputRef.current) inputRef.current.value = ''
    },
    [handleFile],
  )

  return (
    <div className="bg-white dark:bg-[#0b1222] rounded-2xl p-8 border border-slate-200 dark:border-[rgba(148,163,184,0.10)] animate-rise" style={{ animationDelay: '0.05s' }}>
      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragActive(true) }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={`border-2 border-dashed rounded-2xl py-14 text-center cursor-pointer group transition ${
          dragActive
            ? 'border-cyan-500/60 bg-cyan-500/10'
            : 'border-slate-300/60 dark:border-slate-700/60 hover:border-cyan-500/50 hover:bg-cyan-500/5'
        }`}
      >
        <div className="w-16 h-16 mx-auto rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center mb-4 group-hover:scale-110 transition">
          <IconUpload className="w-6 h-6 text-cyan-400" />
        </div>
        <h3 className="text-slate-700 dark:text-slate-200 font-semibold text-[15px] mb-1">拖拽 .spkg 文件到此处</h3>
        <p className="text-slate-400 dark:text-slate-500 text-[12px]">
          或 <span className="text-cyan-400">点击选择文件</span> · 支持 .spkg / .tar.gz 格式 · 单文件最大 50MB
        </p>
        <div className="flex items-center justify-center gap-4 mt-5 text-[11px] text-slate-300 dark:text-slate-600">
          <span className="flex items-center gap-1"><IconShield className="w-3 h-3 text-cyan-500" />SHA256 校验</span>
          <span className="flex items-center gap-1"><IconLock className="w-3 h-3 text-cyan-500" />Token 认证</span>
          <span className="flex items-center gap-1"><IconFingerprint className="w-3 h-3 text-cyan-500" />序列号对账</span>
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept=".spkg,.tar.gz"
        onChange={handleChange}
        className="hidden"
      />
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Preview Card                                                       */
/* ------------------------------------------------------------------ */

function PreviewCard({
  file,
  preview,
  onConfirm,
  onCancel,
  loading,
}: {
  file: File
  preview: IngestPreview
  onConfirm: () => void
  onCancel: () => void
  loading: boolean
}) {
  const isValid = preview.validation_status === 'valid'

  return (
    <div className="bg-white dark:bg-[#0b1222] rounded-2xl p-6 border border-slate-200 dark:border-[rgba(148,163,184,0.10)] animate-rise">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[15px] flex items-center gap-2">
          <IconFileZip className="w-3.5 h-3.5 text-cyan-400" />
          包预览 · {file.name}
          <span className="text-slate-400 dark:text-slate-500 text-[11px] font-normal">({formatFileSize(file.size)})</span>
        </h2>
        <span className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] ${
          isValid
            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-300'
            : 'bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-300'
        }`}>
          {isValid ? <IconCheck className="w-2.5 h-2.5" /> : <IconX className="w-2.5 h-2.5" />}
          {isValid ? '校验通过' : '校验失败'}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-3 mb-4">
        <div className="bg-slate-100/40 dark:bg-slate-900/40 rounded-xl p-3 border border-slate-200/60 dark:border-slate-800/60">
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-1">站点</div>
          <div className="text-[13px] text-slate-700 dark:text-slate-200">{preview.site_name}</div>
        </div>
        <div className="bg-slate-100/40 dark:bg-slate-900/40 rounded-xl p-3 border border-slate-200/60 dark:border-slate-800/60">
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-1">序列号</div>
          <div className="text-[13px] text-slate-700 dark:text-slate-200 font-mono">#{preview.bundle_seq}</div>
        </div>
        <div className="bg-slate-100/40 dark:bg-slate-900/40 rounded-xl p-3 border border-slate-200/60 dark:border-slate-800/60">
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-1">告警条数</div>
          <div className="text-[13px] text-slate-700 dark:text-slate-200 font-mono">{preview.alerts_count} 条</div>
        </div>
        <div className="bg-slate-100/40 dark:bg-slate-900/40 rounded-xl p-3 border border-slate-200/60 dark:border-slate-800/60">
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-1">事件 ID 范围</div>
          <div className="text-[11px] text-slate-700 dark:text-slate-200 font-mono truncate" title={`${preview.cursor_range.first_eventid} ~ ${preview.cursor_range.last_eventid}`}>
            {preview.cursor_range.first_eventid.slice(0, 8)} ~ {preview.cursor_range.last_eventid.slice(0, 8)}
          </div>
        </div>
      </div>

      {preview.sequence_gap && (
        <div className="bg-amber-500/5 border border-amber-500/15 rounded-xl p-3 mb-4">
          <div className="text-[11px] text-amber-500 font-medium mb-1">序列不连续</div>
          <div className="text-[11px] text-amber-600 dark:text-amber-300/80">{preview.sequence_gap}</div>
        </div>
      )}

      {preview.validation_errors.length > 0 && (
        <div className="bg-rose-500/5 border border-rose-500/15 rounded-xl p-3 mb-4">
          <div className="text-[11px] text-rose-400 font-medium mb-1.5">校验错误</div>
          {preview.validation_errors.map((err, i) => (
            <div key={i} className="text-[11px] text-rose-600 dark:text-rose-300/80 flex items-start gap-1.5">
              <IconX className="w-3 h-3 mt-0.5 shrink-0" />
              <span>{err}</span>
            </div>
          ))}
        </div>
      )}

      <div className="bg-slate-100/40 dark:bg-slate-900/40 rounded-xl p-3 border border-slate-200/60 dark:border-slate-800/60 mb-4">
        <div className="flex items-center justify-between text-[12px] mb-2">
          <span className="text-slate-400 dark:text-slate-500">校验进度</span>
          <span className={isValid ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'}>
            {isValid ? '100%' : '失败'}
          </span>
        </div>
        <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full ${
              isValid
                ? 'bg-gradient-to-r from-emerald-400 to-cyan-400'
                : 'bg-rose-400'
            }`}
            style={{ width: isValid ? '100%' : '0%' }}
          />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={onConfirm}
          disabled={!isValid || loading}
          className="flex-1 px-4 py-2.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-300 text-[13px] font-medium transition flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {loading ? <Spinner className="w-3.5 h-3.5" /> : <IconCheck className="w-3.5 h-3.5" />}
          {loading ? '导入中...' : '确认导入'}
        </button>
        <button
          onClick={onCancel}
          disabled={loading}
          className="px-4 py-2.5 rounded-lg bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 text-[13px] transition disabled:opacity-40"
        >
          取消
        </button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Ingest Result Card                                                 */
/* ------------------------------------------------------------------ */

function IngestResultCard({
  result,
  error,
  onReset,
}: {
  result: IngestResult | null
  error: string | null
  onReset: () => void
}) {
  const isSuccess = result?.status === 'success'
  const isDuplicate = result?.status === 'duplicate'

  return (
    <div className={`bg-white dark:bg-[#0b1222] rounded-2xl p-6 border animate-rise ${
      isSuccess || isDuplicate
        ? 'border-emerald-500/20'
        : 'border-rose-500/20'
    }`}>
      {result ? (
        <>
          <div className="flex items-center gap-3 mb-4">
            <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${
              isSuccess || isDuplicate
                ? 'bg-emerald-500/10 border-emerald-500/20'
                : 'bg-rose-500/10 border-rose-500/20'
            }`}>
              {isSuccess || isDuplicate
                ? <IconCheck className="w-5 h-5 text-emerald-400" />
                : <IconX className="w-5 h-5 text-rose-400" />
              }
            </div>
            <div>
              <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[15px]">
                {isSuccess ? '导入成功' : isDuplicate ? '重复导入' : '导入失败'}
              </h2>
              <p className="text-slate-400 dark:text-slate-500 text-[11px]">
                站点 {result.site_id} · 序列号 #{result.bundle_seq}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 mb-4">
            <div className="bg-slate-100/40 dark:bg-slate-900/40 rounded-xl p-3 border border-slate-200/60 dark:border-slate-800/60">
              <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-1">新增告警</div>
              <div className="text-[15px] text-slate-700 dark:text-slate-200 font-mono">{result.alerts_imported}</div>
            </div>
            <div className="bg-slate-100/40 dark:bg-slate-900/40 rounded-xl p-3 border border-slate-200/60 dark:border-slate-800/60">
              <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-1">更新告警</div>
              <div className="text-[15px] text-slate-700 dark:text-slate-200 font-mono">{result.alerts_updated}</div>
            </div>
            <div className="bg-slate-100/40 dark:bg-slate-900/40 rounded-xl p-3 border border-slate-200/60 dark:border-slate-800/60">
              <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-1">库存导入</div>
              <div className="text-[15px] text-slate-700 dark:text-slate-200 font-mono">{result.inventory_imported}</div>
            </div>
          </div>

          {result.sequence_gap && (
            <div className="bg-amber-500/5 border border-amber-500/15 rounded-xl p-3 mb-4">
              <div className="text-[11px] text-amber-600 dark:text-amber-300 flex items-center gap-1.5">
                <IconWarning className="w-3.5 h-3.5" />
                序列号跳号: {result.sequence_gap}
              </div>
            </div>
          )}
        </>
      ) : error ? (
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center">
            <IconX className="w-5 h-5 text-rose-400" />
          </div>
          <div>
            <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[15px]">导入失败</h2>
            <p className="text-rose-600 dark:text-rose-300 text-[12px] mt-0.5">{error}</p>
          </div>
        </div>
      ) : null}

      <button
        onClick={onReset}
        className="w-full px-4 py-2.5 rounded-lg bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 text-[13px] transition"
      >
        返回上传
      </button>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Import History Table                                               */
/* ------------------------------------------------------------------ */

function ImportHistory({
  logs,
  total,
  loading,
  page,
  timeFilter,
  onPageChange,
  onFilterChange,
}: {
  logs: ImportLog[]
  total: number
  loading: boolean
  page: number
  timeFilter: TimeFilter
  onPageChange: (page: number) => void
  onFilterChange: (filter: TimeFilter) => void
}) {
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="bg-white dark:bg-[#0b1222] rounded-2xl overflow-hidden border border-slate-200 dark:border-[rgba(148,163,184,0.10)] animate-rise" style={{ animationDelay: '0.15s' }}>
      <div className="px-6 py-4 border-b border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between">
        <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[15px]">导入历史</h2>
        <select
          value={timeFilter}
          onChange={(e) => onFilterChange(e.target.value as TimeFilter)}
          className="bg-slate-50 dark:bg-[#060b18] border border-slate-200 dark:border-[rgba(148,163,184,0.10)] rounded-lg px-3 py-1.5 text-[12px] text-slate-400 dark:text-slate-500 focus:outline-none focus:border-cyan-500/50 transition cursor-pointer"
        >
          <option value="24h">最近 24 小时</option>
          <option value="7d">最近 7 天</option>
        </select>
      </div>

      {loading ? (
        <div className="p-8 flex items-center justify-center">
          <Spinner className="w-5 h-5 text-cyan-400" />
        </div>
      ) : logs.length === 0 ? (
        <div className="p-8 text-center text-slate-400 dark:text-slate-500 text-[13px]">暂无导入记录</div>
      ) : (
        <>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-[11px] text-slate-400 dark:text-slate-500 uppercase tracking-wider border-b border-slate-200/60 dark:border-slate-800/60">
                <th className="px-6 py-3 text-left font-medium">文件名</th>
                <th className="px-6 py-3 text-left font-medium">站点</th>
                <th className="px-6 py-3 text-left font-medium">序列号</th>
                <th className="px-6 py-3 text-left font-medium">条数</th>
                <th className="px-6 py-3 text-left font-medium">导入时间</th>
                <th className="px-6 py-3 text-left font-medium">结果</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => {
                const badge = statusBadge[log.status]
                return (
                  <tr key={log.id} className="border-b border-slate-200/40 dark:border-slate-800/40 hover:bg-slate-200/20 dark:hover:bg-slate-800/20 transition">
                    <td className="px-6 py-3">
                      <div className="flex items-center gap-2">
                        <IconFileZip className="w-3 h-3 text-slate-300 dark:text-slate-600" />
                        <span className="text-slate-300 dark:text-slate-600 text-[12px] font-mono truncate max-w-[200px]" title={extractFileName(log.file_path)}>
                          {extractFileName(log.file_path)}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-3 text-slate-400 dark:text-slate-500 text-[12px]">{log.site_id}</td>
                    <td className="px-6 py-3 text-slate-400 dark:text-slate-500 text-[12px] font-mono">#{log.bundle_seq}</td>
                    <td className="px-6 py-3 text-slate-400 dark:text-slate-500 text-[12px] font-mono">{log.alerts_count}</td>
                    <td className="px-6 py-3 text-slate-400 dark:text-slate-500 text-[12px]" title={formatRelativeTime(log.imported_at)}>
                      {formatTime(log.imported_at)}
                    </td>
                    <td className="px-6 py-3">
                      {log.status === 'failed' && log.failure_reason ? (
                        <span className={`flex items-center gap-1 ${badge.text} text-[11px]`}>
                          <IconX className="w-2.5 h-2.5" />
                          {log.failure_reason}
                        </span>
                      ) : (
                        <span className={`flex items-center gap-1 ${badge.text} text-[11px]`}>
                          {log.status === 'success' ? <IconCheck className="w-2.5 h-2.5" /> : null}
                          {badge.label}
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          {totalPages > 1 && (
            <div className="px-6 py-3 border-t border-slate-200/60 dark:border-slate-800/60 flex items-center justify-between">
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                共 {total} 条 · 第 {page}/{totalPages} 页
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => onPageChange(page - 1)}
                  disabled={page <= 1}
                  className="px-3 py-1.5 rounded-lg text-[11px] text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  上一页
                </button>
                <button
                  onClick={() => onPageChange(page + 1)}
                  disabled={page >= totalPages}
                  className="px-3 py-1.5 rounded-lg text-[11px] text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 bg-slate-100/60 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  下一页
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Flow Description (Sidebar)                                         */
/* ------------------------------------------------------------------ */

function FlowDescription() {
  return (
    <div className="bg-white dark:bg-[#0b1222] rounded-2xl p-5 border border-slate-200 dark:border-[rgba(148,163,184,0.10)] animate-rise" style={{ animationDelay: '0.05s' }}>
      <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[14px] mb-3 flex items-center gap-2">
        <IconInfo className="w-3 h-3 text-cyan-400" />
        导入流程说明
      </h2>
      <div className="space-y-2.5 text-[12px] text-slate-400 dark:text-slate-500">
        <div className="flex gap-3">
          <span className="text-cyan-400 font-semibold shrink-0">1.</span>
          <span>站点导出器生成 .spkg 数据包（告警增量 / 监控项快照）</span>
        </div>
        <div className="flex gap-3">
          <span className="text-cyan-400 font-semibold shrink-0">2.</span>
          <span>通过允许通道送达中心（邮件 / SFTP / 网闸 / 人工 U 盘）</span>
        </div>
        <div className="flex gap-3">
          <span className="text-cyan-400 font-semibold shrink-0">3.</span>
          <span>中心自动校验：SHA256 完整性校验 → 站点 Token 认证 → manifest 校验 → 序列号连续性检查</span>
        </div>
        <div className="flex gap-3">
          <span className="text-cyan-400 font-semibold shrink-0">4.</span>
          <span>归一化 & 幂等去重（按 alert_id）→ 写入存储 → 更新站点同步水位</span>
        </div>
        <div className="flex gap-3">
          <span className="text-cyan-400 font-semibold shrink-0">5.</span>
          <span>断号 / 校验失败 → 自动标记，可在历史中查看并重试</span>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Recent Failures (Sidebar)                                          */
/* ------------------------------------------------------------------ */

function RecentFailures({
  failures,
  loading,
}: {
  failures: ImportLog[]
  loading: boolean
}) {
  return (
    <div className="bg-white dark:bg-[#0b1222] rounded-2xl p-5 border border-slate-200 dark:border-[rgba(148,163,184,0.10)] animate-rise" style={{ animationDelay: '0.1s' }}>
      <h2 className="text-slate-800 dark:text-slate-100 font-semibold text-[14px] mb-3 flex items-center gap-2">
        <IconWarning className="w-3 h-3 text-amber-400" />
        最近失败
      </h2>
      {loading ? (
        <div className="py-4 flex items-center justify-center">
          <Spinner className="w-4 h-4 text-cyan-400" />
        </div>
      ) : failures.length === 0 ? (
        <p className="text-[12px] text-slate-300 dark:text-slate-600 py-2">暂无失败记录</p>
      ) : (
        <div className="space-y-2">
          {failures.map((log) => (
            <div key={log.id} className="flex items-center gap-3 p-2.5 rounded-lg bg-rose-500/5 border border-rose-500/15">
              <IconX className="w-3 h-3 text-rose-400 shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="text-slate-300 dark:text-slate-600 text-[12px] truncate">
                  {extractFileName(log.file_path)}
                </div>
                <div className="text-[10px] text-rose-400">
                  {log.failure_reason ?? '未知错误'}
                </div>
              </div>
              <button className="flex items-center gap-1 text-[11px] text-cyan-400 hover:text-cyan-600 dark:text-cyan-300 shrink-0">
                <IconRetry className="w-3 h-3" />
                重试
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Main Page Component                                                */
/* ------------------------------------------------------------------ */

function Ingest() {
  // Upload state machine
  const [uploadState, setUploadState] = useState<UploadState>('idle')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<IngestPreview | null>(null)
  const [result, setResult] = useState<IngestResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Import history
  const [logs, setLogs] = useState<ImportLog[]>([])
  const [totalLogs, setTotalLogs] = useState(0)
  const [logsLoading, setLogsLoading] = useState(false)
  const [page, setPage] = useState(1)
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('24h')

  // Recent failures
  const [failures, setFailures] = useState<ImportLog[]>([])
  const [failuresLoading, setFailuresLoading] = useState(false)

  const fetchLogs = useCallback(async (currentPage: number, filter: TimeFilter) => {
    setLogsLoading(true)
    try {
      const cutoff = filter === '24h'
        ? new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
        : new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
      const skip = (currentPage - 1) * PAGE_SIZE
      const data = await listImportLogs({ skip, limit: PAGE_SIZE })
      // Client-side time filtering since backend doesn't have date param
      const filtered = data.items.filter((log) => log.imported_at >= cutoff)
      setLogs(filtered)
      setTotalLogs(filter === '24h' || filter === '7d' ? filtered.length : data.total)
    } catch {
      setLogs([])
      setTotalLogs(0)
    } finally {
      setLogsLoading(false)
    }
  }, [])

  const fetchFailures = useCallback(async () => {
    setFailuresLoading(true)
    try {
      const data = await listImportLogs({ status: 'failed', limit: 5 })
      setFailures(data.items)
    } catch {
      setFailures([])
    } finally {
      setFailuresLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchLogs(page, timeFilter)
  }, [fetchLogs, page, timeFilter])

  useEffect(() => {
    fetchFailures()
  }, [fetchFailures])

  const refreshAll = useCallback(() => {
    fetchLogs(page, timeFilter)
    fetchFailures()
  }, [fetchLogs, fetchFailures, page, timeFilter])

  // Upload flow handlers
  const handleFileSelected = useCallback((file: File) => {
    setSelectedFile(file)
    setPreview(null)
    setResult(null)
    setError(null)
    setUploadState('previewing')

    previewPackage(file)
      .then((data) => {
        setPreview(data)
        setUploadState('preview_ready')
      })
      .catch((err: Error) => {
        setError(err.message || '预览失败')
        setUploadState('error')
      })
  }, [])

  const handleConfirm = useCallback(() => {
    if (!selectedFile) return
    setUploadState('ingesting')
    setError(null)

    ingestPackage(selectedFile)
      .then((data) => {
        setResult(data)
        setUploadState('done')
        refreshAll()
      })
      .catch((err: Error) => {
        setError(err.message || '导入失败')
        setUploadState('error')
      })
  }, [selectedFile, refreshAll])

  const handleCancel = useCallback(() => {
    setUploadState('idle')
    setSelectedFile(null)
    setPreview(null)
    setResult(null)
    setError(null)
  }, [])

  const handleReset = useCallback(() => {
    handleCancel()
  }, [handleCancel])

  const handleFilterChange = useCallback((filter: TimeFilter) => {
    setTimeFilter(filter)
    setPage(1)
  }, [])

  const handlePageChange = useCallback((newPage: number) => {
    setPage(newPage)
  }, [])

  const showUploadZone = uploadState === 'idle'
  const showPreview = (uploadState === 'previewing' || uploadState === 'preview_ready' || uploadState === 'ingesting') && selectedFile
  const showResult = uploadState === 'done' || (uploadState === 'error' && error)

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="animate-rise">
        <h1 className="text-slate-800 dark:text-slate-100 text-page-title">数据导入</h1>
        <p className="text-slate-400 dark:text-slate-500 text-body mt-1">
          人工上传离线告警包 (.spkg) · 支持校验预览、确认导入、失败重试
        </p>
      </div>

      <div className="grid grid-cols-12 gap-5">
        {/* Left column */}
        <div className="col-span-7 space-y-5">
          {showUploadZone && <UploadZone onFileSelected={handleFileSelected} />}

          {showPreview && preview && (
            <PreviewCard
              file={selectedFile}
              preview={preview}
              onConfirm={handleConfirm}
              onCancel={handleCancel}
              loading={uploadState === 'ingesting'}
            />
          )}

          {showResult && (
            <IngestResultCard
              result={result}
              error={error}
              onReset={handleReset}
            />
          )}

          <ImportHistory
            logs={logs}
            total={totalLogs}
            loading={logsLoading}
            page={page}
            timeFilter={timeFilter}
            onPageChange={handlePageChange}
            onFilterChange={handleFilterChange}
          />
        </div>

        {/* Right column */}
        <div className="col-span-5 space-y-5">
          <FlowDescription />
          <RecentFailures failures={failures} loading={failuresLoading} />
        </div>
      </div>
    </div>
  )
}

export default Ingest
