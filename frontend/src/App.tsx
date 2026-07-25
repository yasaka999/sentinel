import { Routes, Route } from 'react-router-dom'
import Layout from './components/Layout'
import Overview from './pages/Overview'
import Alerts from './pages/Alerts'
import Sites from './pages/Sites'
import SiteDetail from './pages/SiteDetail'
import Sync from './pages/Sync'
import Coverage from './pages/Coverage'
import Inventory from './pages/Inventory'
import Ingest from './pages/Ingest'
import AlertDetail from './pages/AlertDetail'
import Settings from './pages/Settings'

function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Overview />} />
        <Route path="/alerts" element={<Alerts />} />
        <Route path="/alerts/:alertId" element={<AlertDetail />} />
        <Route path="/sites" element={<Sites />} />
        <Route path="/sites/:siteId" element={<SiteDetail />} />
        <Route path="/sync" element={<Sync />} />
        <Route path="/coverage" element={<Coverage />} />
        <Route path="/inventory" element={<Inventory />} />
        <Route path="/ingest" element={<Ingest />} />
        <Route path="/settings" element={<Settings />} />
      </Routes>
    </Layout>
  )
}

export default App
