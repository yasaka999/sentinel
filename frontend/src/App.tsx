import { Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { ThemeProvider } from './contexts/ThemeContext'
import Layout from './components/Layout'
import Login from './pages/Login'
import Overview from './pages/Overview'
import Alerts from './pages/Alerts'
import SiteDetail from './pages/SiteDetail'
import Sync from './pages/Sync'
import Coverage from './pages/Coverage'
import Inventory from './pages/Inventory'
import Ingest from './pages/Ingest'
import AlertDetail from './pages/AlertDetail'
import Settings from './pages/Settings'

function AuthGuard({ children }: { children: React.ReactNode }) {
  const { token, loading } = useAuth()
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#060b18] flex items-center justify-center">
        <div className="text-slate-400 dark:text-slate-500 text-sm">加载中...</div>
      </div>
    )
  }
  if (!token) {
    return <Navigate to="/login" replace />
  }
  return <>{children}</>
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/*"
        element={
          <AuthGuard>
            <Layout>
              <Routes>
                <Route path="/" element={<Overview />} />
                <Route path="/alerts" element={<Alerts />} />
                <Route path="/alerts/:alertId" element={<AlertDetail />} />
                <Route path="/sites" element={<Settings />} />
                <Route path="/sites/:siteId" element={<SiteDetail />} />
                <Route path="/sync" element={<Sync />} />
                <Route path="/coverage" element={<Coverage />} />
                <Route path="/inventory" element={<Inventory />} />
                <Route path="/ingest" element={<Ingest />} />
                <Route path="/settings" element={<Settings />} />
              </Routes>
            </Layout>
          </AuthGuard>
        }
      />
    </Routes>
  )
}

function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <AppRoutes />
      </ThemeProvider>
    </AuthProvider>
  )
}

export default App
