## ADDED Requirements

### Requirement: .spkg 包格式

系统 SHALL 接受 `.spkg` 格式的离线数据包（tar.gz 压缩）。`.spkg` 包内 MUST 包含以下文件：
- `manifest.json`：包元数据，含 `site_id`、`site_token`、`bundle_seq`、`cursor_range`（起止事件 ID）、`alerts_count`、`alerts_sha256`、`generated_at`、`package_type`（alerts/inventory/both）
- `alerts.jsonl`：告警数据，每行一条 JSON 记录（若 `package_type` 含 alerts）
- `meta.json`：站点元数据快照（Zabbix 版本、导出器版本、导出时间窗口）
- `inventory.jsonl`：监控项快照数据（若 `package_type` 含 inventory）

#### Scenario: 合法包结构校验

- **WHEN** 上传一个包含 manifest.json、alerts.jsonl、meta.json 的 `.spkg` 包
- **THEN** 系统解析包结构成功，进入校验流程

#### Scenario: 缺失 manifest 拒绝

- **WHEN** 上传的 `.spkg` 包内没有 `manifest.json` 文件
- **THEN** 系统拒绝导入，失败原因为"missing_manifest"

### Requirement: SHA256 完整性校验

系统 SHALL 对 `alerts.jsonl` 计算 SHA256 并与 `manifest.json` 中的 `alerts_sha256` 比对。不匹配时 MUST 拒绝导入。

#### Scenario: SHA256 匹配通过

- **WHEN** 上传包 `alerts.jsonl` 的实际 SHA256 与 manifest 中 `alerts_sha256` 一致
- **THEN** 完整性校验通过，继续后续处理

#### Scenario: SHA256 不匹配拒绝

- **WHEN** 上传包 `alerts.jsonl` 的实际 SHA256 与 manifest 中 `alerts_sha256` 不一致（传输损坏）
- **THEN** 系统拒绝导入，失败原因为"sha256_mismatch"，丢弃包内容

### Requirement: 序列号连续性对账

系统 SHALL 维护每个站点的 `last_bundle_seq`（最后成功导入的包序号）。导入时 MUST 检查新包 `bundle_seq` 是否等于 `last_bundle_seq + 1`。断号时 MUST 标记为"序列号不连续"但仍允许导入，并记录缺口范围供管理员核查。

#### Scenario: 序列号连续

- **WHEN** 站点 A 上次成功导入 `bundle_seq=5`，新上传包 `bundle_seq=6`
- **THEN** 序列号校验通过，正常导入

#### Scenario: 序列号断号

- **WHEN** 站点 A 上次成功导入 `bundle_seq=5`，新上传包 `bundle_seq=8`（缺 6、7）
- **THEN** 系统允许导入但标记为"sequence_gap"，记录缺口 [6, 7] 供管理员核查，并在导入历史中高亮显示

#### Scenario: 序列号重复

- **WHEN** 站点 A 上次成功导入 `bundle_seq=5`，新上传包 `bundle_seq=5`
- **THEN** 系统拒绝导入，失败原因为"duplicate_seq"，提示该包已导入过

### Requirement: 幂等去重入库

系统 SHALL 基于 `alert_id = site_id + source_system + source_eventid` 进行告警去重。同一 `alert_id` 的重复包 MUST 不产生重复记录，但 SHALL 更新该告警的最近一次状态。

#### Scenario: 重复告警去重

- **WHEN** 导入的 `.spkg` 包含一条 `alert_id=siteA-zabbix-ev123` 的告警，而该 alert_id 已存在于中心库
- **THEN** 系统不新增记录，但更新该告警的 `last_seen_at` 和 `current_status`（若状态发生变化）

### Requirement: 人工 Web 上传

系统 SHALL 提供 Web 页面和 API 支持管理员手动上传 `.spkg` 包。上传时 MUST 选择归属站点（或由 manifest 中 `site_id` 自动识别）。

#### Scenario: Web 上传成功

- **WHEN** 管理员在数据导入页面选择一个 `.spkg` 文件并点击上传
- **THEN** 系统接收文件，执行校验流程，返回导入结果（成功/失败、告警条数、序列号状态）

#### Scenario: 上传非 spkg 文件

- **WHEN** 管理员上传一个 `.txt` 文件
- **THEN** 系统拒绝并提示"仅支持 .spkg 格式"

### Requirement: 导入历史记录

系统 SHALL 记录每次导入尝试的历史，包括导入时间、站点、`bundle_seq`、告警条数、校验状态、成功/失败、失败原因。管理员可在导入历史页面查看和重试失败的导入。

#### Scenario: 查看导入历史

- **WHEN** 管理员进入导入历史页面
- **THEN** 列表按时间倒序展示所有导入记录，支持按站点、状态筛选

#### Scenario: 重试失败导入

- **WHEN** 管理员点击某条失败导入记录的"重试"按钮
- **THEN** 系统重新执行校验和入库流程，更新该记录的状态
