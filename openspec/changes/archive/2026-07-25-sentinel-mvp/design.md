## Context

各地运维系统平台处于内网隔离环境，使用 Zabbix 进行本地监控。总部需要一个统一监控告警中心掌握全局态势，但数据无法通过互联网实时上报。本设计实现一个"离线优先、通道无关"的汇聚中心 Sentinel（瞭望塔），通过定时导出-导入的方式将各地告警和监控项快照汇聚到中心。

当前为 MVP 阶段，约束：
- 通道仅人工 Web 上传
- 安全为 SHA256 + token + 序列号对账（不加密）
- 不实现心跳包机制
- 指标归一化仅内置 Zabbix 标准模板映射，不支持自定义
- 技术栈：FastAPI + SQLite + React/Tailwind

## Goals / Non-Goals

**Goals:**
- 实现中心平台 Web UI，提供全局总览、告警列表、站点同步监控、覆盖盘点、数据导入 5 大功能模块
- 实现 Python 单文件导出器，零依赖运行，从 Zabbix API 拉取数据生成 `.spkg` 离线包
- 定义标准 `.spkg` 包格式，支持 SHA256 完整性校验、token 认证、序列号对账、幂等去重
- 实现监控覆盖矩阵，内置 Zabbix 标准模板映射，识别覆盖缺口和阈值偏差
- 实现告警状态生命周期合并，站点上报 ok 时自动恢复中心对应告警

**Non-Goals:**
- 不实现实时上报（SFTP/邮件/网闸通道为后续阶段）
- 不实现数据加密（GPG/AES）
- 不实现心跳包机制（靠超时标黄）
- 不实现自定义指标归一化规则配置
- 不实现多用户权限体系（MVP 单管理员）
- 不实现告警确认回传站点
- 不实现 TimescaleDB 时序存储（MVP 用 SQLite，生产可升级）

## Decisions

### D1: 技术栈选型

**选择**：FastAPI + SQLite + React/Tailwind

**理由**：
- FastAPI：异步性能好、自带 OpenAPI 文档、与导出器同语言（Python），团队技能统一
- SQLite：MVP 零运维成本，单文件部署；生产可无缝迁移到 PostgreSQL（SQLAlchemy ORM 屏蔽差异）
- React + Tailwind：原型已用 Tailwind 样式，可直接迁移；React 生态成熟

**备选**：
- Go 后端：性能更优，但导出器用 Python 会跨语言，增加维护成本
- PostgreSQL 直接上：MVP 阶段过重，SQLite 足够支撑百万级告警查询（配合索引）
- Vue：与 React 持平，选 React 因生态更广

### D2: .spkg 包格式

**选择**：tar.gz 压缩包，内含 manifest.json + alerts.jsonl + meta.json + inventory.jsonl（可选）

**结构**：
```
siteA_20260725_153000_seq6.spkg (tar.gz)
├── manifest.json    # 包元数据
├── alerts.jsonl     # 告警数据，每行一条 JSON
├── meta.json        # 站点元数据快照
└── inventory.jsonl  # 监控项快照（可选，仅 inventory/both 类型包）
```

**manifest.json 字段**：
```json
{
  "format_version": "1.0",
  "package_type": "alerts | inventory | both",
  "site_id": "site-01HXYZ...",
  "site_token": "32-char-random-string",
  "bundle_seq": 6,
  "cursor_range": {"first_eventid": "1001", "last_eventid": "1200"},
  "alerts_count": 42,
  "alerts_sha256": "abc123...",
  "inventory_count": 1000,
  "generated_at": "2026-07-25T15:30:00Z",
  "exporter_version": "1.0.0"
}
```

**理由**：
- tar.gz：标准格式，Python 标准库 tarfile 可处理，无需外部依赖
- JSONL：行式存储，流式解析友好，避免大 JSON 内存问题
- manifest 集中元数据：校验时无需解析整个包

**备选**：
- 自定义二进制格式：性能更优但可调试性差，MVP 不需要
- Zip：与 tar.gz 持平，选 tar.gz 因 Python tarfile 更简洁

### D3: 数据模型

**核心表**：

```
sites (站点表)
├── id (PK, UUID)
├── name
├── region
├── contact
├── zabbix_version
├── site_token (32 char)
├── status (active/inactive/decommissioned)
├── last_bundle_seq (最后成功导入的包序号)
├── last_import_at
├── created_at / updated_at

alerts (告警表)
├── alert_id (PK, site_id + source_system + source_eventid)
├── site_id (FK → sites.id)
├── source_system (zabbix)
├── source_eventid
├── host
├── item_key
├── severity (0-5)
├── status (problem/ok/ack/recovered)
├── message
├── first_seen_at
├── last_seen_at
├── recovered_at
├── center_acked_at
├── center_ack_user
├── center_note
├── created_at / updated_at

alert_status_history (告警状态历史)
├── id (PK)
├── alert_id (FK → alerts.alert_id)
├── old_status
├── new_status
├── changed_at
├── source (site_import / center_ack)

inventory_items (监控项快照表)
├── id (PK)
├── site_id (FK)
├── host
├── item_key
├── item_name
├── item_type
├── units
├── last_value
├── thresholds (JSON)
├── metric_category (映射后的指标大类，如 "CPU 使用率")
├── snapshot_at
├── change_type (new/changed/removed/unchanged)

import_logs (导入历史表)
├── id (PK)
├── site_id (FK)
├── bundle_seq
├── package_type
├── alerts_count
├── status (success/failed/duplicate)
├── failure_reason
├── sequence_gap (JSON, 缺口范围)
├── file_path (原包存储路径)
├── imported_at
```

**索引**：
- alerts: (site_id, last_seen_at)、(site_id, severity, status)、(alert_id)
- inventory_items: (site_id, host)、(site_id, metric_category)
- import_logs: (site_id, imported_at)

### D4: 导入校验流程

```
上传 .spkg
    │
    ▼
┌─────────────────────────────────┐
│ 1. 解包：tar.gz → 临时目录       │
│    检查 manifest.json 存在      │
└─────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────┐
│ 2. Token 校验                   │
│    manifest.site_id → sites     │
│    校验 site_token 匹配         │
│    校验 site.status = active    │
└─────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────┐
│ 3. SHA256 完整性校验            │
│    计算 alerts.jsonl SHA256     │
│    比对 manifest.alerts_sha256  │
└─────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────┐
│ 4. 序列号对账                   │
│    new_seq = manifest.bundle_seq│
│    last_seq = site.last_bundle_seq
│    若 new_seq <= last_seq → 重复│
│    若 new_seq > last_seq + 1 → 缺口│
│    若 new_seq = last_seq + 1 → 正常│
└─────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────┐
│ 5. 幂等去重入库                 │
│    逐行解析 alerts.jsonl        │
│    alert_id 已存在 → 更新状态   │
│    alert_id 不存在 → 插入       │
│    记录状态变化到 history       │
└─────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────┐
│ 6. 监控项快照入库（若含 inventory）│
│    对比上次快照生成 change_type │
│    应用内置 Zabbix 模板映射      │
│    更新 inventory_items         │
└─────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────┐
│ 7. 更新站点元数据               │
│    last_bundle_seq = new_seq    │
│    last_import_at = now()       │
│    记录 import_logs             │
└─────────────────────────────────┘
```

### D5: 告警状态合并算法

```
def merge_alert_status(center_alert, site_status):
    """
    合并中心侧状态和站点上报状态
    center_alert: 中心库中现有告警（含 center_acked_at）
    site_status: 本次上报的 status 字段
    """
    is_acked = center_alert.center_acked_at is not None

    if site_status == "ok":
        # 站点已恢复 → 无论中心是否确认，最终为 recovered
        return "recovered", set_recovered_at=now()
    elif site_status == "ack":
        # 站点已确认 → 中心标记为 ack
        return "ack", preserve_center_fields=True
    elif site_status == "problem":
        # 站点仍在告警
        if is_acked:
            return "ack", preserve_center_fields=True
        else:
            return "problem"
```

### D6: 内置 Zabbix 标准模板映射规则

```
metric_mappings = {
    "CPU 使用率": [
        r"^system\.cpu\.util\[.*\]$",
        r"^cpu\.usage\.percent$",
    ],
    "内存使用率": [
        r"^vm\.memory\.size\[p.*\]$",
        r"^memory\.usage\.percent$",
    ],
    "磁盘使用率": [
        r"^vfs\.fs\.size\[.*pused.*\]$",
        r"^vfs\.fs\.pused\[.*\]$",
    ],
    "磁盘空间": [
        r"^vfs\.fs\.size\[.*free.*\]$",
    ],
    "网络流入流量": [
        r"^net\.if\.in\[.*\]$",
    ],
    "网络流出流量": [
        r"^net\.if\.out\[.*\]$",
    ],
    "主机存活": [
        r"^agent\.ping$",
        r"^icmpping$",
    ],
    "系统负载": [
        r"^system\.cpu\.load\[.*\]$",
    ],
    # ... 更多标准模板
}
# 未匹配的 key → metric_category = "未分类"
```

### D7: API 设计

```
# 站点管理
GET    /api/sites                    # 站点列表（支持筛选）
POST   /api/sites                    # 注册站点
GET    /api/sites/{site_id}          # 站点详情
PATCH  /api/sites/{site_id}          # 更新站点
POST   /api/sites/{site_id}/reset-token  # 重置 token
GET    /api/sites/{site_id}/sync-status   # 同步状态

# 数据导入
POST   /api/ingest/upload            # 上传 .spkg 包
GET    /api/ingest/history           # 导入历史
POST   /api/ingest/{log_id}/retry    # 重试失败导入

# 告警
GET    /api/alerts                   # 告警列表（支持筛选分页）
GET    /api/alerts/{alert_id}        # 告警详情
POST   /api/alerts/{alert_id}/ack    # 确认告警
PATCH  /api/alerts/{alert_id}/note   # 更新备注
GET    /api/alerts/{alert_id}/history  # 状态历史

# 覆盖盘点
GET    /api/coverage/matrix          # 覆盖矩阵
GET    /api/coverage/gaps/{site_id}  # 某站点覆盖缺口详情
GET    /api/coverage/thresholds      # 阈值偏差列表
GET    /api/coverage/unmapped-keys   # 未映射 key 列表

# 同步监控
GET    /api/sync/overview            # 全局同步健康度
GET    /api/sync/sites/{site_id}/timeline  # 24h 到达时序

# 总览大屏
GET    /api/overview/summary         # 汇总卡片数据
GET    /api/overview/alert-distribution  # 严重级别分布
GET    /api/overview/site-grid       # 站点状态网格
GET    /api/overview/trend           # 7 天告警趋势
```

### D8: 前端路由设计

```
/                          → 总览大屏
/alerts                    → 告警列表
/alerts/:alert_id          → 告警详情
/sites                     → 站点列表
/sites/:site_id            → 站点详情
/sync                      → 同步监控
/coverage                  → 覆盖盘点
/ingest                    → 数据导入
/ingest/history            → 导入历史
```

### D9: 导出器架构

```
sentinel-exporter.py (单文件)
├── load_config()          # 读取 exporter.conf
├── zabbix_api_call()      # urllib 调 Zabbix JSON-RPC
├── fetch_alerts()         # 拉取告警增量（基于游标）
├── fetch_inventory()      # 拉取监控项快照
├── build_manifest()       # 生成 manifest.json
├── build_spkg()           # 打包 tar.gz
├── update_cursor()        # 更新本地游标
└── main()                 # 主流程
```

游标文件 `cursor.json`：
```json
{
  "site_id": "site-01HXYZ...",
  "last_eventid": "1200",
  "last_bundle_seq": 6,
  "last_export_at": "2026-07-25T15:30:00Z"
}
```

## Risks / Trade-offs

- **[SQLite 并发写入]** → MVP 单管理员场景写入压力低；若后续多用户并发，迁移到 PostgreSQL
- **[SQLite 全文搜索]** → 告警 message 字段搜索性能有限；MVP 用 LIKE，生产可引入 FTS5 或迁移 PG
- **[无心跳包机制]** → 无法区分"站点正常无告警"和"导出器挂了"；MVP 靠超时标黄提示，生产加心跳包
- **[指标归一化覆盖不全]** → 内置映射无法覆盖自定义 key；MVP 提供"未映射 key"清单引导管理员，生产加自定义规则配置
- **[序列号断号数据丢失]** → 断号期间的告警永久丢失；MVP 记录缺口供人工核查，生产可要求站点补传
- **[告警 message 字段大文本]** → SQLite 单行大小有限；MVP 截断超长 message，生产迁移 PG 无此问题
- **[单文件导出器可维护性]** → 随功能增加单文件会膨胀；MVP 接受，生产可拆分模块
- **[无多用户权限]** → MVP 单管理员，所有操作无鉴权；生产加 RBAC
