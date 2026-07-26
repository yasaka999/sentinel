import { NavLink } from 'react-router-dom'
import { useTheme } from '../contexts/ThemeContext'
import { useAuth } from '../contexts/AuthContext'

interface NavItem {
  to: string
  label: string
  icon: React.ReactNode
}

const navItems: NavItem[] = [
  {
    to: '/',
    label: '总览大屏',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
        <path d="M10 2a8 8 0 100 16 8 8 0 000-16zm0 1.5a6.5 6.5 0 110 13 6.5 6.5 0 010-13zM10 5a.75.75 0 01.75.75v4.5l3.25 1.88a.75.75 0 11-.75 1.3L9.63 11.3A.75.75 0 019.25 10.63V5.75A.75.75 0 0110 5z" />
      </svg>
    ),
  },
  {
    to: '/alerts',
    label: '告警列表',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
        <path d="M10 2a6 6 0 00-6 6v3.586l-.707.707A1 1 0 004 14h12a1 1 0 00.707-1.707L16 11.586V8a6 6 0 00-6-6zm0 16a3 3 0 01-3-3h6a3 3 0 01-3 3z" />
      </svg>
    ),
  },
  {
    to: '/sites',
    label: '站点管理',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
        <path
          fillRule="evenodd"
          d="M2 5a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 01-2 2H4a2 2 0 01-2-2V5zm14 1a1 1 0 11-2 0 1 1 0 012 0zM2 13a2 2 0 012-2h12a2 2 0 012 2v2a2 2 0 01-2 2H4a2 2 0 01-2-2v-2zm14 1a1 1 0 11-2 0 1 1 0 012 0z"
          clipRule="evenodd"
        />
      </svg>
    ),
  },
  {
    to: '/sync',
    label: '同步监控',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
        <path
          fillRule="evenodd"
          d="M15.312 11.424a5.5 5.5 0 01-9.379 2.624l-1.22 1.22a.75.75 0 01-1.06-1.06l1.22-1.22A5.5 5.5 0 0111.424 4.688l-1.28-1.28a.75.75 0 011.06-1.06l2.5 2.5a.75.75 0 010 1.06l-2.5 2.5a.75.75 0 11-1.06-1.06l1.22-1.22a4 4 0 00-5.18 4.328l1.22-1.22a.75.75 0 111.06 1.06l-2.5 2.5a.75.75 0 01-1.06 0l-2.5-2.5a.75.75 0 011.06-1.06l1.28 1.28a5.5 5.5 0 019.38-2.624l1.22-1.22a.75.75 0 111.06 1.06l-1.22 1.22a4 4 0 01-5.18 4.328z"
          clipRule="evenodd"
        />
      </svg>
    ),
  },
  {
    to: '/coverage',
    label: '覆盖盘点',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
        <path d="M5 3a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2V5a2 2 0 00-2-2H5zM5 11a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2v-2a2 2 0 00-2-2H5zM11 5a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V5zM11 13a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
      </svg>
    ),
  },
  {
    to: '/inventory',
    label: '监控项明细',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
        <path d="M3 4a1 1 0 011-1h12a1 1 0 011 1v2a1 1 0 01-1 1H4a1 1 0 01-1-1V4zM3 10a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H4a1 1 0 01-1-1v-6zM13 10a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z" />
      </svg>
    ),
  },
  {
    to: '/ingest',
    label: '数据导入',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
        <path d="M5.5 16a3.5 3.5 0 01-.369-6.98 4 4 0 117.753-1.977A4.5 4.5 0 1113.5 16h-8z" />
        <path d="M10 9.5a.5.5 0 00-1 0V13a.5.5 0 001 0V9.5zM8.354 12.146a.5.5 0 00-.708.708l2 2a.5.5 0 00.708 0l2-2a.5.5 0 00-.708-.708L10 13.793l-1.646-1.647z" />
      </svg>
    ),
  },
  {
    to: '/settings',
    label: '系统设置',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
        <path
          fillRule="evenodd"
          d="M8.34 1.804A1 1 0 019.32 1h1.36a1 1 0 01.98.804l.295 1.473c.497.241.971.52 1.416.833l1.452-.526a1 1 0 011.262.453l.68 1.176a1 1 0 01-.282 1.277l-1.156.948c.041.59.041 1.184 0 1.774l1.156.947a1 1 0 01.282 1.278l-.68 1.176a1 1 0 01-1.262.453l-1.452-.526c-.445.313-.919.592-1.416.833l-.295 1.473a1 1 0 01-.98.804H9.32a1 1 0 01-.98-.804l-.295-1.473a7.07 7.07 0 01-1.416-.833l-1.452.526a1 1 0 01-1.262-.453l-.68-1.176a1 1 0 01.282-1.277l1.156-.948a7.07 7.07 0 010-1.774l-1.156-.947a1 1 0 01-.282-1.278l.68-1.176a1 1 0 011.262-.453l1.452.526c.445-.313.919-.592 1.416-.833l.295-1.473zM10 13a3 3 0 100-6 3 3 0 000 6z"
          clipRule="evenodd"
        />
      </svg>
    ),
  },
]

function Sidebar() {
  const { theme, toggleTheme } = useTheme()
  const { username, logout } = useAuth()
   
  return (
    <aside className="fixed left-0 top-0 bottom-0 w-[212px] bg-slate-100/80 dark:bg-[#070d1c]/80 backdrop-blur-xl border-r border-slate-200/60 dark:border-slate-800/60 z-30 flex flex-col">
      {/* Logo */}
      <div className="px-5 pt-6 pb-4 border-b border-slate-200/60 dark:border-slate-800/60">
        <div className="flex items-center gap-3">
          <div className="relative">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center">
              {/* Tower/Broadcast icon */}
              <svg className="w-4 h-4 text-white" viewBox="0 0 20 20" fill="currentColor">
                <path d="M10 2a1 1 0 01.866.5l1 1.732a1 1 0 01-.366 1.366l-.134.077A4.974 4.974 0 0114 10c0 2.21-1.79 4-4 4s-4-1.79-4-4c0-1.88 1.298-3.451 3.05-3.868A1 1 0 0110 4a1 1 0 01-.866-.5l-1-1.732A1 1 0 019.134 2H10zM10 8a2 2 0 100 4 2 2 0 000-4z" />
              </svg>
            </div>
            <div className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 animate-blink" />
          </div>
          <div>
            <div className="text-slate-800 dark:text-slate-100 font-semibold text-[15px] tracking-tight">瞭望塔 Sentinel</div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">多地告警汇聚中心 v1.1</div>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-2.5 pt-3 pb-2 overflow-y-auto scrollbar-hide text-[13px] font-medium">
        <div className="px-3 pt-2 pb-1.5 text-[10px] uppercase tracking-wider text-slate-300 dark:text-slate-600">导航</div>
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all border-l-2 ${
                isActive
                  ? 'bg-gradient-to-r from-cyan-400/18 to-transparent text-cyan-400 border-l-cyan-400'
                  : 'text-slate-400 dark:text-slate-500 border-l-transparent hover:bg-slate-200/60 dark:hover:bg-slate-800/60 hover:text-slate-700 dark:hover:text-slate-200'
              }`
            }
          >
            <span className="w-4 text-center">{item.icon}</span>
            {item.label}
          </NavLink>
        ))}
      </nav>

      {/* Footer user */}
      <div className="p-3 border-t border-slate-200/60 dark:border-slate-800/60">
        {/* Theme toggle */}
        <button
          onClick={toggleTheme}
          className="w-full flex items-center gap-3 px-2 py-2 mb-1 rounded-lg hover:bg-slate-200/40 dark:hover:bg-slate-800/40 transition"
          title={theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'}
        >
          {theme === 'dark' ? (
            <svg className="w-4 h-4 text-slate-400 dark:text-slate-500" viewBox="0 0 20 20" fill="currentColor">
              <path d="M10 2a1 1 0 011 1v1a1 1 0 11-2 0V3a1 1 0 011-1zm4 8a4 4 0 11-8 0 4 4 0 018 0zm-.464 4.95l.707.707a1 1 0 001.414-1.414l-.707-.707a1 1 0 00-1.414 1.414zm2.12-10.607a1 1 0 010 1.414l-.706.707a1 1 0 11-1.414-1.414l.707-.707a1 1 0 011.414 0zM17 11a1 1 0 100-2h-1a1 1 0 100 2h1zm-7 4a1 1 0 011 1v1a1 1 0 11-2 0v-1a1 1 0 011-1zM5.05 6.464A1 1 0 106.465 5.05l-.708-.707a1 1 0 00-1.414 1.414l.707.707zm1.414 8.486l-.707.707a1 1 0 01-1.414-1.414l.707-.707a1 1 0 011.414 1.414zM4 11a1 1 0 100-2H3a1 1 0 000 2h1z" />
            </svg>
          ) : (
            <svg className="w-4 h-4 text-slate-400 dark:text-slate-500" viewBox="0 0 20 20" fill="currentColor">
              <path d="M17.293 13.293A8 8 0 016.707 2.707a8.001 8.001 0 1010.586 10.586z" />
            </svg>
          )}
          <span className="flex-1 text-left text-slate-700 dark:text-slate-200 text-[12px] font-medium">{theme === 'dark' ? '深色模式' : '浅色模式'}</span>
        </button>
        
        <div className="flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-slate-200/40 dark:hover:bg-slate-800/40 cursor-pointer transition" onClick={logout}>
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-violet-400 to-indigo-600 flex items-center justify-center text-white text-xs font-semibold">
            {username ? username.charAt(0).toUpperCase() : '?'}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-slate-700 dark:text-slate-200 text-[12px] font-medium truncate">{username || '未知用户'}</div>
            <div className="text-[10px] text-slate-400 dark:text-slate-500">点击退出登录</div>
          </div>
        </div>
      </div>
    </aside>
  )
}

export default Sidebar
