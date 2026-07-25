# Sentinel 部署指南

> 本文档描述 Sentinel 监控告警汇聚中心（中心平台 + 站点导出器）的完整部署流程。
> 适用版本：MVP v0.1.0

---

## 1. 部署架构概览

### 1.1 架构图

```
┌─────────────────────────────────────────────────────────────────────────────
│                              各地内网（隔离环境）                              │
│                                                                             │
│   ┌──────────┐    ┌──────────┐    ──────────┐                             │
│   │ Zabbix A │    │ Zabbix B │    │ Zabbix C │                             │
│   └────┬─────┘    └────┬─────┘    └────┬─────┘                             │
│        │               │               │                                    │
│                       ▼               ▼                                    │
│   ┌──────────────────────────────────────────────────┐                      │
│   │         站点导出器 (sentinel-exporter.py)         │                      │
│   │  · 定时拉取 Zabbix 告警增量                      │                      │
│   │  · 生成 .spkg 离线包（含 SHA256 校验）            │                      │
│   │  · 人工通过 Web 上传至中心                        │                      │
│   └──────────────────────┬───────────────────────────┘                      │
│                          │                                                │
│                          ▼ .spkg 包                                      │
└──────────────────────────┼─────────────────────────────────────────────────┘
                           │
                           │  人工上传 / 安全通道（MVP 仅支持 Web 上传）
                           ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                              中心平台（Sentinel Hub）                        │
│                                                                             │
│   ┌──────────────┐    ┌──────────────┐    ┌──────────────┐                │
│   │   Nginx      │───▶│  FastAPI     │───▶│   SQLite     │                │
│   │  (静态文件    │    │  (后端 API)   │    │  (数据库)     │                │
│   │   + 反向代理) │    │              │    │              │                │
│   └──────────────┘    └──────────────┘    └──────────────                │
│          │                   │                                            │
│          │                   ▼                                            │
│          │            ┌──────────────┐                                   │
│          │            │  React +     │                                   │
│          │            │  Tailwind    │                                   │
│          │            │  (前端 UI)    │                                   │
│          │            └──────────────┘                                   │
│          │                                                                 │
│          └──────────▶  浏览器访问                                        │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 1.2 组件清单

| 组件 | 路径 | 用途 |
|------|------|------|
| 后端 API | `backend/` | FastAPI 服务，提供 REST API、数据导入、业务逻辑 |
| 前端 UI | `frontend/` | React + Tailwind 单页应用，提供可视化界面 |
| 站点导出器 | `exporter/sentinel-exporter.py` | Python 单文件，从 Zabbix 拉取数据生成 .spkg 包 |
| 数据库 | `backend/sentinel.db` | SQLite 单文件数据库，存储站点、告警、导入记录等 |

### 1.3 网络要求

| 组件 | 入站 | 出站 | 说明 |
|------|------|------|------|
| 中心平台 | 80/443 (HTTP/HTTPS) | 无 | 需开放给运维人员浏览器访问 |
| 站点导出器 | 无 | Zabbix API 端口 | 需能访问内网 Zabbix Server 的 JSON-RPC 接口 |

---

## 2. 中心平台部署

### 2.1 环境要求

| 项目 | 最低要求 | 推荐配置 |
|------|---------|---------|
| Python | 3.11+ | 3.11+ |
| Node.js | 18+ | 20 LTS |
| SQLite | 3.35+（Python 内置） | 3.35+ |
| 磁盘空间 | 1 GB | 10 GB+ |
| 内存 | 512 MB | 2 GB+ |

### 2.2 后端部署

```bash
# 1. 进入后端目录
cd /opt/sentinel/backend

# 2. 创建虚拟环境
python3 -m venv .venv
source .venv/bin/activate

# 3. 安装依赖
pip install -e .

# 4. 配置环境变量
cp .env.example .env
# 编辑 .env，根据实际环境修改 DATABASE_URL、CORS_ORIGINS 等

# 5. 启动服务（开发模式）
uvicorn app.main:app --host 0.0.0.0 --port 8000

# 6. 验证
 curl http://localhost:8000/api/health
# 预期输出：{"status":"ok","app":"Sentinel"}
```

### 2.3 前端部署

```bash
# 1. 进入前端目录
cd /opt/sentinel/frontend

# 2. 安装依赖
npm install

# 3. 构建生产包
npm run build
# 输出目录：dist/

# 4. 使用 nginx 托管（推荐）
# 见下方 2.4 节 nginx 配置示例
```

### 2.4 Nginx 反向代理配置

```nginx
server {
    listen 80;
    server_name sentinel.internal;

    # 前端静态文件
    location / {
        root /opt/sentinel/frontend/dist;
        try_files $uri $uri/ /index.html;
    }

    # API 代理
    location /api/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        client_max_body_size 50M;  # 允许上传 .spkg 包
    }
}
```

### 2.5 Systemd 服务配置

创建 `/etc/systemd/system/sentinel-backend.service`：

```ini
[Unit]
Description=Sentinel Backend API
After=network.target

[Service]
Type=simple
User=sentinel
WorkingDirectory=/opt/sentinel/backend
ExecStart=/opt/sentinel/backend/.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

启用并启动：

```bash
sudo systemctl daemon-reload
sudo systemctl enable sentinel-backend
sudo systemctl start sentinel-backend
sudo systemctl status sentinel-backend
```

---

## 3. 站点导出器部署

### 3.1 环境要求

| 项目 | 要求 |
|------|------|
| Python | 3.8+（仅标准库，零外部依赖） |
| Zabbix | 4.0+（推荐 5.4+，支持 API Token 认证） |
| 磁盘空间 | 100 MB（临时包存储） |
| 网络 | 能访问 Zabbix API（内网） |

### 3.2 安装步骤

```bash
# 1. 创建目录
mkdir -p /opt/sentinel-exporter
cd /opt/sentinel-exporter

# 2. 复制导出器（单文件）
cp /path/to/sentinel-exporter.py .
chmod +x sentinel-exporter.py

# 3. 创建配置文件
cp sentinel-exporter.conf.example sentinel-exporter.conf
# 编辑 sentinel-exporter.conf，设置 zabbix_url、site_id、site_token 等

# 4. 测试运行
python3 sentinel-exporter.py -c sentinel-exporter.conf -v

# 5. 设置 crontab（每 5 分钟）
crontab -e
# 添加：
# */5 * * * * /opt/sentinel-exporter/sentinel-exporter.py -c /opt/sentinel-exporter/sentinel-exporter.conf >> /var/log/sentinel-exporter.log 2>&1
```

### 3.3 站点接入流程

1. **在中心平台注册站点**：进入"站点管理"页面，新建站点，获取 `site_id` 和 `site_token`。
2. **配置导出器**：将 `site_id` 和 `site_token` 填入 `sentinel-exporter.conf`。
3. **测试运行**：执行导出器，检查 output/ 目录下是否生成 .spkg 包。
4. **上传包到中心**：通过中心平台"数据导入"页面上传 .spkg 包。
5. **验证导入**：在"导入历史"中确认导入成功，数据已入库。
6. **配置定时任务**：设置 crontab，实现自动定时导出。

---

## 4. 数据库维护

### 4.1 备份

```bash
# 每日备份（建议加入 crontab）
sqlite3 /opt/sentinel/backend/sentinel.db ".backup '/opt/sentinel/backup/sentinel_$(date +%Y%m%d).db'"

# 保留 30 天
find /opt/sentinel/backup/ -name "sentinel_*.db" -mtime +30 -delete
```

### 4.2 数据清理

```bash
# 清理已恢复的旧告警（保留 90 天）
sqlite3 sentinel.db "DELETE FROM alerts WHERE status='recovered' AND updated_at < datetime('now', '-90 days')"

# 清理旧导入记录（保留 90 天）
sqlite3 sentinel.db "DELETE FROM import_logs WHERE imported_at < datetime('now', '-90 days')"
```

### 4.3 迁移到 PostgreSQL（未来）

当数据量增长到一定程度时，建议迁移到 PostgreSQL：

- **触发条件**：站点数 > 100、告警量 > 100 万、并发用户 > 10
- **迁移步骤**：
  1. 修改 `.env` 中的 `DATABASE_URL` 为 PostgreSQL 连接串
  2. 使用 SQLAlchemy 的 `create_all()` 在新库创建表结构
  3. 使用 `pgloader` 或自定义脚本将 SQLite 数据迁移到 PostgreSQL
  4. 验证数据一致性后切换服务

---

## 5. 监控与运维

### 5.1 健康检查

| 检查项 | 命令/方法 |
|--------|----------|
| API 健康 | `curl http://localhost:8000/api/health` |
| 磁盘空间 | `df -h /opt/sentinel` |
| 日志轮转 | 配置 logrotate，轮转 `/var/log/sentinel-*.log` |

### 5.2 常见问题排查

| 问题 | 可能原因 | 解决方案 |
|------|---------|---------|
| 导出器连接 Zabbix 失败 | URL 错误或网络不通 | 检查 `zabbix_url`，用 curl 测试连通性 |
| 上传 .spkg 被拒绝 | token 错误或 SHA 不匹配 | 核对 `site_token`，重新生成包 |
| 告警数量为 0 | 游标问题或 Zabbix 无活跃告警 | 检查 `cursor.json`，删除后重新全量导出 |
| 前端页面空白 | API 未启动或代理配置错误 | 检查后端进程、nginx 配置 |
| 数据库锁定 | 并发写入 | SQLite 限制，考虑迁移 PostgreSQL |

---

## 6. 安全注意事项

- 修改默认配置，尤其是敏感字段。
- 限制 API 访问 IP（nginx allow/deny）。
- 定期更换 `site_token`。
- 导出器配置文件权限：`chmod 600 sentinel-exporter.conf`。
- SQLite 数据库文件权限：`chmod 600 sentinel.db`。
- 建议在内网部署，不在公网暴露服务。

---

## 7. 升级流程

1. **备份数据库**：
   ```bash
   cp /opt/sentinel/backend/sentinel.db /opt/sentinel/backup/sentinel_$(date +%Y%m%d).db
   ```
2. **拉取新代码**：
   ```bash
   cd /opt/sentinel
   git pull origin main
   ```
3. **运行数据库迁移（如有）**：
   ```bash
   cd backend
   source .venv/bin/activate
   # 如有迁移脚本，执行之
   ```
4. **重启服务**：
   ```bash
   sudo systemctl restart sentinel-backend
   ```
5. **验证功能**：访问 Web UI，检查各模块是否正常。

---

## 附录：目录结构参考

```
sentinel/
├── backend/                          # 后端服务
│   ├── app/
│   │   ├── api/                     # API 路由
│   │   ├── core/                    # 配置、数据库
│   │   ├── models/                  # SQLAlchemy 模型
│   │   ├── schemas/                 # Pydantic 模型
│   │   ├── services/                # 业务逻辑
│   │   └── main.py                  # 应用入口
│   ├── .env.example                 # 环境变量示例
│   ├── pyproject.toml               # Python 依赖
│   └── sentinel.db                  # SQLite 数据库（运行时生成）
├── frontend/                        # 前端应用
│   ├── src/                         # React 源码
│   ├── index.html                   # 入口 HTML
│   ├── package.json                 # npm 依赖
│   └── vite.config.ts               # Vite 配置
├── exporter/                        # 站点导出器
│   ├── sentinel-exporter.py         # 单文件导出器
│   ├── sentinel-exporter.conf.example  # 配置示例
│   └── README.md                    # 导出器说明
├── docs/                            # 文档
│   └── DEPLOYMENT.md                # 本文件
├── openspec/
│   └── changes/
│       └── sentinel-mvp/
│           └── design.md            # 技术设计文档
└── prd.md                           # 产品需求文档
```