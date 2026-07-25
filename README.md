# 瞭望塔 Sentinel

面向隔离网络的近线多站点告警集中化与监控覆盖盘点平台。

不依赖互联网实时上报，通过 `.spkg` 离线包实现跨站点告警聚合与覆盖矩阵分析。

---

## 核心特性

- **离线优先**：站点导出器从 Zabbix 拉取数据，打包为 `.spkg`，通过 Web 上传/邮件/SFTP/网闸流转
- **覆盖盘点**：跨站点监控项快照对比，识别监控缺口与阈值偏差
- **告警聚合**：全局告警视图，状态生命周期管理，站点恢复自动合并
- **同步监控**：序列号对账，断号检测，数据新鲜度可视化

---

## 架构

```
+-------------+     +--------------+     +-----------------+
|  Zabbix     |---->|  Sentinel    |---->|  .spkg 包       |
|  (各站点)   |     |  Exporter    |     |  (tar.gz)       |
+-------------+     +--------------+     +--------+--------+
                                                  |
                    +-----------------------------+
                    | Web上传 / SFTP / 邮件 / 网闸
                    v
+-----------------------------------------------------------+
|                  Sentinel 中心平台                       |
|  +----------+  +----------+  +----------+  +---------+ |
|  | 采集网关 |->| 告警聚合 |  | 覆盖盘点 |  | 同步监控| |
|  +----------+  +----------+  +----------+  +---------+ |
|         |                                          |   |
|         v                                          v   |
|  +-----------------+              +------------------+|
|  |   SQLite DB     |              |  React 前端      ||
|  +-----------------+              +------------------+|
+-----------------------------------------------------------+
```

---

## 技术栈

| 组件 | 技术 | 说明 |
|------|------|------|
| 后端 | FastAPI + SQLAlchemy 2.0 | Python 3.10+ |
| 数据库 | SQLite | MVP，可升级 PostgreSQL |
| 前端 | React 18 + TypeScript + Tailwind CSS | Vite 构建 |
| 导出器 | Python 单文件 | 仅标准库，Python 3.8+ |
| 包格式 | `.spkg` (tar.gz) | manifest + alerts.jsonl + inventory.jsonl |

---

## 目录结构

```
sentinel/
├── backend/              # FastAPI 后端
│   ├── app/
│   │   ├── api/          # API 路由
│   │   ├── models/       # ORM 模型
│   │   ├── services/     # 业务逻辑
│   │   ├── core/         # 数据库、配置
│   │   └── main.py       # 应用入口
│   ├── tests/            # 单元测试 + e2e
│   └── pyproject.toml
├── frontend/             # React 前端
│   ├── src/
│   │   ├── api/          # API 调用
│   │   ├── pages/        # 页面组件
│   │   ├── components/   # 通用组件
│   │   └── types/        # TypeScript 类型
│   └── package.json
├── exporter/             # 站点导出器
│   ├── sentinel-exporter.py       # 单文件脚本
│   ├── sentinel-exporter.conf.example
│   └── README.md
├── prototype/            # 原型页面 (HTML)
├── docs/
│   └── DEPLOYMENT.md     # 部署文档
├── openspec/             # 规格文档
└── prd.md                # 产品需求文档
```

---

## 快速启动

### 1. 启动后端

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -e .
cp .env.example .env
# 初始化数据库
python -c "from app.core.database import init_db; init_db()"
# 启动
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 2. 启动前端

```bash
cd frontend
npm install
npm run dev
# 打开 http://localhost:5173
```

### 3. 配置导出器

```bash
cd exporter
cp sentinel-exporter.conf.example sentinel-exporter.conf
# 编辑配置: zabbix_url, site_id, site_token
python3 sentinel-exporter.py -c sentinel-exporter.conf -v
```

### 4. 首次使用

1. 启动中心平台 (后端 + 前端)
2. 在"站点管理"页面注册站点，获取 `site_id` 和 `site_token`
3. 配置站点导出器，运行生成 `.spkg` 包
4. 在"数据导入"页面上传 `.spkg` 包
5. 查看总览大屏、告警列表、覆盖矩阵

---

## 功能模块

| 模块 | 说明 | 路由 |
|------|------|------|
| 总览大屏 | 全局告警汇总、站点健康度、7天趋势 | `/` |
| 告警列表 | 跨站点告警查询、筛选、确认 | `/alerts` |
| 告警详情 | 单条告警详情、确认、备注 | `/alerts/:id` |
| 数据导入 | `.spkg` 上传、预览、导入历史 | `/ingest` |
| 覆盖盘点 | 监控覆盖矩阵、缺口分析、阈值偏差 | `/coverage` |
| 同步监控 | 站点同步状态、序列号追踪、时序图 | `/sync` |
| 站点管理 | 站点注册、Token 管理 | `/sites` |

---

## API 概览

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/sites` | 站点列表 |
| POST | `/api/sites` | 注册站点 |
| GET | `/api/alerts` | 告警列表 |
| GET | `/api/alerts/{id}` | 告警详情 |
| POST | `/api/alerts/{id}/ack` | 确认告警 |
| POST | `/api/ingest/preview` | 上传预览 |
| POST | `/api/ingest` | 执行导入 |
| GET | `/api/ingest/logs` | 导入历史 |
| GET | `/api/coverage/overview` | 覆盖总览 |
| GET | `/api/coverage/matrix` | 覆盖矩阵 |
| GET | `/api/coverage/gaps` | 监控缺口 |
| GET | `/api/sync/overview` | 同步总览 |
| GET | `/api/overview/summary` | 大屏汇总 |

---

## 测试

```bash
cd backend
.venv/bin/python -m pytest tests/ -v
```

---

## 部署

详见 [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)

---

## 开发文档

- 产品需求: [prd.md](prd.md)
- 技术设计: [openspec/changes/sentinel-mvp/design.md](openspec/changes/sentinel-mvp/design.md)
- 规格文档: [openspec/changes/sentinel-mvp/specs/](openspec/changes/sentinel-mvp/specs/)
- 部署指南: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- 导出器文档: [exporter/README.md](exporter/README.md)

---

## 路线图

- [x] **MVP**: Web 上传 + 告警聚合 + 覆盖矩阵 + 同步监控
- [ ] **Phase 2**: SFTP 自动轮询通道
- [ ] **Phase 3**: 邮件/网闸通道
- [ ] **Phase 4**: 自定义指标归一化规则
- [ ] **Phase 5**: 心跳包机制
- [ ] **Phase 6**: PostgreSQL + TimescaleDB 迁移
- [ ] **Phase 7**: 多用户权限管理
