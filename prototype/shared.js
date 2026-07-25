// Sentinel Prototype · 共享布局组件
// 自动注入 Sidebar + Header，active 页面高亮

const SIDEBAR_HTML = `
<aside class="fixed left-0 top-0 bottom-0 w-[212px] bg-[#070d1c]/80 backdrop-blur-xl border-r border-slate-800/60 z-30 flex flex-col">
  <div class="px-5 pt-6 pb-4 border-b border-slate-800/60">
    <div class="flex items-center gap-3">
      <div class="relative">
        <div class="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center">
          <i class="fa-solid fa-tower-broadcast text-white text-sm"></i>
        </div>
        <div class="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 blink"></div>
      </div>
      <div>
        <div class="text-slate-100 font-semibold text-[15px] tracking-tight">瞭望塔 Sentinel</div>
        <div class="text-[10px] text-slate-500 mt-0.5">多地告警汇聚中心 v1.1</div>
      </div>
    </div>
  </div>
  <nav class="flex-1 px-2.5 pt-3 pb-2 overflow-y-auto scrollbar-hide text-[13px] font-medium" id="navMenu"></nav>
  <div class="p-3 border-t border-slate-800/60">
    <div class="flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-slate-800/40 cursor-pointer transition">
      <div class="w-8 h-8 rounded-full bg-gradient-to-br from-violet-400 to-indigo-600 flex items-center justify-center text-white text-xs font-semibold">运</div>
      <div class="flex-1 min-w-0">
        <div class="text-slate-200 text-[12px] font-medium truncate">值班运维</div>
        <div class="text-[10px] text-slate-500">华东区域 · 当班</div>
      </div>
      <i class="fa-solid fa-ellipsis-vertical text-slate-600 text-xs"></i>
    </div>
  </div>
</aside>
`;

const NAV_GROUPS = [
  { title: '监控', items: [
    { href: 'index.html', icon: 'fa-gauge-high', label: '全局总览', key: 'index' },
    { href: 'alerts.html', icon: 'fa-bell', label: '告警列表', key: 'alerts', badge: '17', badgeClass: 'bg-rose-500/20 text-rose-300' },
    { href: 'alert-detail.html', icon: 'fa-rectangle-list', label: '告警详情', key: 'alert-detail' },
  ]},
  { title: '汇聚', items: [
    { href: 'sync.html', icon: 'fa-arrows-rotate', label: '站点同步监控', key: 'sync' },
    { href: 'ingest.html', icon: 'fa-cloud-arrow-up', label: '数据导入', key: 'ingest' },
  ]},
  { title: '盘点', items: [
    { href: 'inventory.html', icon: 'fa-table-cells', label: '监控覆盖盘点', key: 'inventory' },
    { href: 'catalog.html', icon: 'fa-list-tree', label: '监控项目录', key: 'catalog' },
  ]},
  { title: '系统', items: [
    { href: 'sites.html', icon: 'fa-server', label: '站点管理', key: 'sites' },
    { href: 'reports.html', icon: 'fa-chart-line', label: '统计报表', key: 'reports' },
    { href: 'settings.html', icon: 'fa-sliders', label: '系统设置', key: 'settings' },
  ]},
];

function buildNav(activeKey) {
  const nav = document.getElementById('navMenu');
  let html = '';
  for (const g of NAV_GROUPS) {
    html += `<div class="px-3 pt-4 pb-1.5 text-[10px] uppercase tracking-wider text-slate-600">${g.title}</div>`;
    for (const it of g.items) {
      const active = it.key === activeKey;
      html += `<a href="${it.href}" class="nav-item ${active ? 'nav-active' : ''} flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all"><i class="fa-solid ${it.icon} w-4 text-center"></i>${it.label}`;
      if (it.badge) html += `<span class="ml-auto text-[11px] num ${it.badgeClass} px-1.5 py-0.5 rounded">${it.badge}</span>`;
      html += `</a>`;
    }
  }
  nav.innerHTML = html;
}

function buildHeader(breadcrumb, opts = {}) {
  const alertCount = opts.alertCount !== false;
  return `
  <header class="sticky top-0 z-20 backdrop-blur-xl bg-[#060b18]/70 border-b border-slate-800/50">
    <div class="flex items-center gap-4 px-7 h-16">
      <div class="flex items-center gap-2 text-[13px]">
        ${breadcrumb}
      </div>
      <div class="flex-1"></div>
      <div class="relative w-72">
        <i class="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-slate-600 text-xs"></i>
        <input type="text" placeholder="搜索告警 / 主机 / 站点…" class="w-full bg-slate-900/60 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-[13px] text-slate-300 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition">
      </div>
      <button class="relative w-9 h-9 rounded-lg bg-slate-900/60 border border-slate-800 hover:border-slate-700 flex items-center justify-center transition group">
        <i class="fa-solid fa-bell text-slate-400 group-hover:text-slate-200 text-sm"></i>
        ${alertCount ? '<span class="absolute top-1 right-1 w-2 h-2 rounded-full bg-rose-500"></span>' : ''}
      </button>
      <div class="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
        <div class="w-1.5 h-1.5 rounded-full bg-emerald-400 blink"></div>
        <span class="text-[11px] text-emerald-300 font-medium">系统运行中</span>
      </div>
      <div class="text-[12px] text-slate-500 num" id="clock">--:--:--</div>
    </div>
  </header>`;
}

function initLayout(activeKey, breadcrumb, opts) {
  function _go() {
    document.body.insertAdjacentHTML('afterbegin', SIDEBAR_HTML);
    const main = document.querySelector('.main-content');
    if (main) {
      main.insertAdjacentHTML('afterbegin', buildHeader(breadcrumb, opts));
      // 把 <main> 内容移进 .main-content 容器（继承 ml-[212px] 左边距）
      document.querySelectorAll('main').forEach(m => main.appendChild(m));
    }
    buildNav(activeKey);
    // clock
    function tick(){const d=new Date();const p=n=>String(n).padStart(2,'0');const el=document.getElementById('clock');if(el)el.textContent=`${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`}
    tick();setInterval(tick,1000);
  }
  // 必须等到 DOM 解析完毕，否则紧跟其后尚未解析的 <main> 取不到
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', _go, {once:true});
  else
    _go();
}

// 共享 CSS（各页面 head 已引入 Tailwind + FontAwesome 后追加）
const SHARED_STYLES = `
<style>
:root{color-scheme:dark}
body{font-family:'PingFang SC','HarmonyOS Sans','-apple-system','Microsoft YaHei',sans-serif;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
.num{font-family:'JetBrains Mono','SF Mono','Menlo',ui-monospace,monospace;font-variant-numeric:tabular-nums}
.scrollbar-hide::-webkit-scrollbar{display:none}.scrollbar-hide{-ms-overflow-style:none;scrollbar-width:none}
.card{background:#0b1222;border:1px solid rgba(148,163,184,.10)}
.ambient{position:fixed;width:520px;height:520px;border-radius:50%;filter:blur(120px);pointer-events:none;z-index:0;opacity:.18}
.blink{animation:bk 1.6s ease-in-out infinite}@keyframes bk{0%,100%{opacity:1}50%{opacity:.35}}
.rise{animation:rs .55s cubic-bezier(.16,1,.3,1) backwards}@keyframes rs{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
.nav-active{background:linear-gradient(90deg,rgba(34,211,238,.18),transparent);color:#22d3ee;border-left:2px solid #22d3ee}
.nav-item:hover{background:rgba(148,163,184,.06);color:#e2e8f0}
.nav-item{color:#64748b;border-left:2px solid transparent}
.tag-disaster{background:rgba(239,68,68,.14);color:#fca5a5;border:1px solid rgba(239,68,68,.35)}
.tag-high{background:rgba(249,115,22,.14);color:#fdba74;border:1px solid rgba(249,115,22,.35)}
.tag-avg{background:rgba(234,179,8,.14);color:#fde047;border:1px solid rgba(234,179,8,.35)}
.tag-warn{background:rgba(59,130,246,.14);color:#93c5fd;border:1px solid rgba(59,130,246,.35)}
.tag-info{background:rgba(148,163,184,.12);color:#cbd5e1;border:1px solid rgba(148,163,184,.3)}
::-webkit-scrollbar{width:8px;height:8px}::-webkit-scrollbar-track{background:transparent}::-webkit-scrollbar-thumb{background:#1e293b;border-radius:4px}::-webkit-scrollbar-thumb:hover{background:#334155}
</style>
`;
