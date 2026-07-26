import { type ReactNode } from 'react'
import Sidebar from './Sidebar'
import Topbar from './Topbar'

interface LayoutProps {
  children: ReactNode
}

function Layout({ children }: LayoutProps) {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#060b18] text-slate-300 dark:text-slate-600 relative overflow-x-hidden">
      {/* Ambient glow effects */}
      <div className="fixed w-[520px] h-[520px] rounded-full blur-[120px] pointer-events-none z-0 opacity-[0.18] bg-cyan-500 -top-[180px] -right-[120px]" />
      <div className="fixed w-[520px] h-[520px] rounded-full blur-[120px] pointer-events-none z-0 opacity-[0.18] bg-indigo-600 -bottom-[200px] -left-[80px]" />

      {/* Sidebar */}
      <Sidebar />

      {/* Main content area */}
      <div className="ml-[212px] min-h-screen relative z-10">
        <Topbar />
        <main className="px-7 py-6">{children}</main>
      </div>
    </div>
  )
}

export default Layout
