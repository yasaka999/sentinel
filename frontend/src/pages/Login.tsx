import { useState } from 'react'
import { useAuth } from '../contexts/AuthContext'

function Login() {
  const { login } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await login(username, password)
    } catch {
      setError('用户名或密码错误')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#060b18] flex items-center justify-center relative">
      <div className="fixed w-[520px] h-[520px] rounded-full blur-[120px] pointer-events-none opacity-[0.12] bg-cyan-500 -top-[180px] -right-[120px]" />
      <div className="fixed w-[520px] h-[520px] rounded-full blur-[120px] pointer-events-none opacity-[0.12] bg-indigo-600 -bottom-[200px] -left-[80px]" />

      <div className="w-[400px] relative z-10">
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-3 mb-4">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center">
              <svg className="w-5 h-5 text-white" viewBox="0 0 20 20" fill="currentColor">
                <path d="M10 2a1 1 0 01.866.5l1 1.732a1 1 0 01-.366 1.366l-.134.077A4.974 4.974 0 0114 10c0 2.21-1.79 4-4 4s-4-1.79-4-4c0-1.88 1.298-3.451 3.05-3.868A1 1 0 0110 4a1 1 0 01-.866-.5l-1-1.732A1 1 0 019.134 2H10zM10 8a2 2 0 100 4 2 2 0 000-4z" />
              </svg>
            </div>
          </div>
          <h1 className="text-2xl font-semibold text-slate-800 dark:text-slate-100 tracking-tight">瞭望塔 Sentinel</h1>
          <p className="text-sm text-slate-400 dark:text-slate-500 mt-2">多地告警汇聚中心</p>
        </div>

        <form onSubmit={handleSubmit} className="bg-slate-100/60 dark:bg-[#070d1c]/60 backdrop-blur-xl rounded-2xl border border-slate-200/60 dark:border-slate-800/60 p-8 shadow-xl">
          {error && (
            <div className="mb-4 px-4 py-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm text-center">
              {error}
            </div>
          )}

          <div className="mb-5">
            <label className="block text-xs text-slate-400 dark:text-slate-500 mb-1.5 uppercase tracking-wider">用户名</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-4 py-2.5 rounded-lg bg-slate-100/80 dark:bg-slate-900/80 border border-slate-300/60 dark:border-slate-700/60 text-slate-700 dark:text-slate-200 text-sm focus:border-cyan-400/50 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 transition placeholder:text-slate-400 dark:placeholder:text-slate-600"
              placeholder="请输入用户名"
              autoFocus
              autoComplete="username"
            />
          </div>

          <div className="mb-6">
            <label className="block text-xs text-slate-400 dark:text-slate-500 mb-1.5 uppercase tracking-wider">密码</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-2.5 rounded-lg bg-slate-100/80 dark:bg-slate-900/80 border border-slate-300/60 dark:border-slate-700/60 text-slate-700 dark:text-slate-200 text-sm focus:border-cyan-400/50 focus:outline-none focus:ring-1 focus:ring-cyan-400/20 transition placeholder:text-slate-400 dark:placeholder:text-slate-600"
              placeholder="请输入密码"
              autoComplete="current-password"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !username || !password}
            className="w-full py-2.5 rounded-lg bg-gradient-to-r from-cyan-400 to-blue-600 text-white font-medium text-sm hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition"
          >
            {submitting ? '登录中...' : '登录'}
          </button>
        </form>
      </div>
    </div>
  )
}

export default Login
