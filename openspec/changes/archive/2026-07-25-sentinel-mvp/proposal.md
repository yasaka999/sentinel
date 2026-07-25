## Why

各地运维系统平台处于内网隔离环境，无法通过互联网实时上报告警数据，但总部需要一个统一监控告警中心来掌握全局态势。现有 Zabbix 监控方案各自为政，指标不统一、告警不可见、覆盖盲区无法发现。需要一个"离线优先、通道无关"的汇聚中心，通过定时导出-导入的方式将各地告警和监控项快照汇聚到中心，实现跨站点统一可视化和覆盖盘点。

## What Changes

- 新建中心平台"瞭望塔 Sentinel"，提供 Web UI 进行多地告警的统一查看、筛选、确认
- 新建站点导出器（Python 单文件），从 Zabbix 定时导出告警增量 + 监控项快照为 `.spkg` 离线包
- 新建数据导入能力，支持人工 Web 上传 `.spkg` 包，完成 SHA256 校验 + token 认证 + 序列号对账 + 幂等去重入库
- 新建监控覆盖盘点能力，基于监控项快照生成跨站点覆盖矩阵，内置 Zabbix 标准模板映射规则，识别覆盖缺口和阈值偏差
- 新建站点同步监控能力，跟踪各站点数据延迟、序列号连续性、导入成功率
- 新建全局总览大屏，聚合展示活跃告警数、站点健康度、同步状态等关键指标
- 告警确认（ack）仅在中心侧生效不回传站点；站点后续上报同告警 `status=ok` 时中心自动合并为已恢复

### MVP 范围约束

- **通道**：仅人工 Web 上传（SFTP/邮件/网闸为后续阶段）
- **安全**：SHA256 完整性校验 + site token 认证 + 序列号连续性对账（不加密）
- **心跳**：不做，靠超时标黄提示
- **指标归一化**：内置 Zabbix 标准模板映射，不支持自定义映射规则配置
- **技术栈**：FastAPI + SQLite + React/Tailwind（生产可升级到 PostgreSQL/TimescaleDB）

## Capabilities

### New Capabilities

- `site-management`: 站点注册、token 分配、站点列表与状态管理，是数据导入和告警归属的基础
- `data-ingest`: `.spkg` 离线包的人工 Web 上传、校验（SHA256 + token + 序列号）、幂等去重入库、导入历史与失败重试
- `alert-aggregation`: 告警数据的归一化存储、跨站点查询筛选、告警详情、确认/备注操作、状态生命周期合并（站点上报 ok 自动恢复）
- `coverage-inventory`: 基于监控项快照的跨站点覆盖矩阵、内置 Zabbix 标准模板映射、覆盖缺口识别、阈值偏差比对
- `sync-monitoring`: 站点同步健康度监控，包括数据延迟、序列号连续性、导入成功率、24h 到达时序
- `overview-dashboard`: 全局总览大屏，聚合活跃告警、站点状态、同步健康度等关键指标
- `site-exporter`: Python 单文件导出器，从 Zabbix API 拉取告警增量和监控项快照，生成 `.spkg` 离线包

### Modified Capabilities

（无，本项目为全新建设）

## Impact

- **新建代码库**：中心平台（FastAPI 后端 + React 前端）+ 站点导出器（Python 单文件）
- **依赖**：FastAPI、SQLAlchemy/SQLite、React、Tailwind CSS；导出器仅用 Python 标准库（urllib/json/hashlib/tarfile）
- **外部系统**：Zabbix 6.0 LTS（通过 JSON-RPC API 采集，兼容 5.0+）
- **数据流向**：站点 Zabbix → 导出器 → `.spkg` 文件 → 人工上传 → 中心入库 → Web UI 展示
- **部署形态**：中心平台单机部署（SQLite），导出器分发到各站点 crontab 运行
