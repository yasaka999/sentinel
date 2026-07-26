import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'

const pageNames: Record<string, string> = {
  '/': '总览大屏',
  '/alerts': '告警列表',
  '/sites': '站点管理',
  '/sync': '同步监控',
  '/coverage': '覆盖盘点',
  '/ingest': '数据导入',
}

function formatTime(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function Topbar() {
  const location = useLocation()
  const [time, setTime] = useState<string>(formatTime(new Date()))

  useEffect(() => {
    const timer = setInterval(() => {
      setTime(formatTime(new Date()))
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  const pageTitle =
    location.pathname.match(/^\/sites\/.+/)
      ? '站点详情'
      : pageNames[location.pathname] ?? '未知页面'

  return (
    <header className="sticky top-0 z-20 backdrop-blur-xl bg-slate-50/70 dark:bg-[#060b18]/70 border-b border-slate-200/50 dark:border-slate-800/50">
      <div className="flex items-center gap-4 px-7 h-16">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 text-[13px]">
          <span className="text-slate-400 dark:text-slate-500">监控</span>
          <svg className="w-2.5 h-2.5 text-slate-400 dark:text-slate-600" viewBox="0 0 20 20" fill="currentColor">
            <path
              fillRule="evenodd"
              d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
              clipRule="evenodd"
            />
          </svg>
          <span className="text-slate-700 dark:text-slate-200">{pageTitle}</span>
        </div>

        <div className="flex-1" />

        {/* System status */}
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
          <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-blink" />
          <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">系统运行中</span>
        </div>

        {/* Clock */}
        <div className="text-[12px] text-slate-400 dark:text-slate-500 font-mono tabular-nums">{time}</div>
      </div>
    </header>
  )
}

export default Topbar
