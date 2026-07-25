## 1. 项目初始化与脚手架

- [x] 1.1 创建中心平台项目结构（backend/、frontend/、exporter/、docs/ 目录）
- [x] 1.2 初始化 FastAPI 后端项目（pyproject.toml、依赖：fastapi/uvicorn/sqlalchemy/pydantic、目录结构：app/api、app/models、app/services、app/core）
- [x] 1.3 初始化 React 前端项目（Vite + React + TypeScript + Tailwind CSS）
- [x] 1.4 配置 SQLite 数据库连接和 SQLAlchemy ORM 基础（app/core/database.py、app/core/config.py）
- [x] 1.5 实现数据库迁移脚本和初始建表（sites、alerts、alert_status_history、inventory_items、import_logs）
- [x] 1.6 搭建前端布局框架（参考原型 shared.js 的布局模式：侧边栏 + 顶栏 + 主内容区，暗色主题）

## 2. 站点管理（site-management）

- [x] 2.1 实现 Site ORM 模型（含 id/name/region/contact/zabbix_version/site_token/status/last_bundle_seq/last_import_at 字段）
- [x] 2.2 实现站点注册 API（POST /api/sites）：自动生成 UUID site_id 和 32 字符 site_token
- [x] 2.3 实现站点列表 API（GET /api/sites）：支持按名称、区域、状态筛选
- [x] 2.4 实现站点详情 API（GET /api/sites/{site_id}）：含同步状态汇总
- [x] 2.5 实现站点更新 API（PATCH /api/sites/{site_id}）：更新元数据和状态
- [x] 2.6 实现 Token 重置 API（POST /api/sites/{site_id}/reset-token）：生成新 token，旧 token 立即失效
- [x] 2.7 实现站点列表页面（参考原型 inventory.html）：表格展示、筛选、新增站点的对话框
- [x] 2.8 实现站点详情页面：展示元数据、同步状态、最近导入记录、活跃告警数

## 3. 数据导入（data-ingest）

- [x] 3.1 定义 .spkg 包解析器（tarfile 解包、manifest.json 解析、字段校验）
- [x] 3.2 实现导入校验流程服务（app/services/ingest_service.py）：
  - [x] 3.2.1 Token 校验（site_id → sites.site_token 比对、site.status=active 检查）
  - [x] 3.2.2 SHA256 完整性校验（计算 alerts.jsonl SHA256 比对 manifest.alerts_sha256）
  - [x] 3.2.3 序列号对账（new_seq vs last_bundle_seq：重复/连续/断号三种情况）
  - [x] 3.2.4 幂等去重入库（alert_id 存在则更新状态，不存在则插入；记录状态变化到 alert_status_history）
- [x] 3.3 实现告警状态合并算法（design.md D5：站点上报 ok→recovered、problem+中心ack→ack 等）
- [x] 3.4 实现监控项快照入库（inventory.jsonl 解析、对比上次快照生成 change_type、应用内置 Zabbix 模板映射）
- [x] 3.5 实现上传 API（POST /api/ingest/upload）：接收 .spkg 文件、调用校验流程、返回导入结果
- [x] 3.6 实现导入历史 API（GET /api/ingest/history）：支持按站点、状态筛选
- [x] 3.7 实现重试 API（POST /api/ingest/{log_id}/retry）：重新执行校验入库
- [x] 3.8 实现数据导入页面（参考原型 ingest.html）：文件上传、校验结果展示、导入历史列表
- [x] 3.9 实现导入历史页面：失败记录重试、序列号缺口高亮显示

## 4. 告警聚合（alert-aggregation）

- [x] 4.1 实现 Alert 和 AlertStatusHistory ORM 模型
- [x] 4.2 实现告警列表 API（GET /api/alerts）：支持站点/严重级别/状态/时间/主机/item_key 筛选、分页
- [x] 4.3 实现告警详情 API（GET /api/alerts/{alert_id}）：含状态历史
- [x] 4.4 实现告警确认 API（POST /api/alerts/{alert_id}/ack）：记录 center_acked_at/center_ack_user
- [x] 4.5 实现告警备注 API（PATCH /api/alerts/{alert_id}/note）：更新 center_note
- [x] 4.6 实现告警状态历史 API（GET /api/alerts/{alert_id}/history）
- [x] 4.7 实现告警列表页面（参考原型 alerts.html）：多条件筛选、严重级别颜色标识、分页
- [x] 4.8 实现告警详情页面（参考原型 alert-detail.html）：完整字段、状态时间线、中心确认/备注操作、同主机相关告警

## 5. 覆盖盘点（coverage-inventory）

- [x] 5.1 实现 InventoryItem ORM 模型（含 metric_category 字段用于映射后的大类）
- [x] 5.2 实现内置 Zabbix 标准模板映射规则（design.md D6：正则匹配 item_key → metric_category）
- [x] 5.3 实现覆盖矩阵 API（GET /api/coverage/matrix）：行=指标大类、列=站点、单元格=覆盖状态
- [x] 5.4 实现覆盖缺口 API（GET /api/coverage/gaps/{site_id}）：某站点缺失的指标监控详情
- [x] 5.5 实现阈值偏差 API（GET /api/coverage/thresholds）：各站点同指标阈值对比
- [x] 5.6 实现未映射 key API（GET /api/coverage/unmapped-keys）：未匹配内置规则的 key 列表
- [x] 5.7 实现覆盖盘点页面（参考原型 catalog.html）：矩阵视图、缺口清单、阈值偏差清单、未映射 key 清单分栏展示
- [x] 5.8 实现覆盖变化提示：本次快照新增/删除项的高亮标识

## 6. 同步监控（sync-monitoring）

- [x] 6.1 实现全局同步健康度 API（GET /api/sync/overview）：正常/超时/有缺口站点数、整体成功率
- [x] 6.2 实现站点同步状态 API（GET /api/sites/{site_id}/sync-status）：延迟、序列号、成功率
- [x] 6.3 实现 24h 到达时序 API（GET /api/sync/sites/{site_id}/timeline）：按小时聚合的包数量和告警条数
- [x] 6.4 实现超时标黄逻辑：数据延迟 > 2 小时标黄、成功率 < 80% 标红
- [x] 6.5 实现同步监控页面（参考原型 sync.html）：全局健康度汇总卡片、站点同步状态表格、序列号缺口展示、24h 时序图

## 7. 总览大屏（overview-dashboard）

- [x] 7.1 实现汇总卡片 API（GET /api/overview/summary）：活跃告警数（按级别）、站点健康度、24h 新增/恢复
- [x] 7.2 实现严重级别分布 API（GET /api/overview/alert-distribution）
- [x] 7.3 实现站点状态网格 API（GET /api/overview/site-grid）：含同步状态颜色计算
- [x] 7.4 实现 7 天趋势 API（GET /api/overview/trend）：每日新增 vs 恢复
- [x] 7.5 实现总览大屏页面（参考原型 index.html）：4 个汇总卡片、严重级别分布图、站点状态网格、7 天趋势折线图
- [x] 7.6 实现下钻交互：点击级别数字跳转告警列表（带筛选）、点击站点卡片跳转站点详情

## 8. 站点导出器（site-exporter）

- [x] 8.1 创建 sentinel-exporter.py 单文件脚本骨架（配置加载、日志、主流程）
- [x] 8.2 实现 Zabbix JSON-RPC API 调用（urllib + json，支持 API Token 认证）
- [x] 8.3 实现告警增量拉取（fetch_alerts）：基于 cursor.json 的 last_eventid 游标续传
- [x] 8.4 实现监控项快照拉取（fetch_inventory）：全量拉取所有主机监控项
- [x] 8.5 实现 .spkg 包生成（build_spkg）：tar.gz 打包、manifest.json 生成、SHA256 计算
- [x] 8.6 实现游标管理（update_cursor）：每次成功生成包后更新 cursor.json
- [x] 8.7 实现错误处理与日志：API 不可达、游标丢失、Zabbix 版本兼容等异常场景
- [x] 8.8 编写导出器使用文档（README）：配置说明、crontab 示例、故障排查

## 9. 集成与测试

- [x] 9.1 编写后端单元测试：导入校验流程、状态合并算法、映射规则、序列号对账
- [x] 9.2 生成模拟 .spkg 测试包（含合法包、token 错误、SHA256 错误、断号、重复等场景）
- [x] 9.3 端到端测试：导出器生成包 → 中心导入 → 告警展示 → 覆盖矩阵 → 同步监控全流程
- [x] 9.4 前端页面联调：5 大模块页面与后端 API 对接、筛选/分页/操作交互验证
- [x] 9.5 编写部署文档：中心平台部署、导出器分发与配置、数据库备份

## 10. 收尾

- [x] 10.1 编写项目 README（架构说明、快速启动、技术栈、目录结构）
- [x] 10.2 代码质量检查：lsp_diagnostics 全量、类型检查、lint
- [x] 10.3 更新 prd.md 标注已实现范围与后续路线图
