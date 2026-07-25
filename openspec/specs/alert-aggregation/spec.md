## ADDED Requirements

### Requirement: 告警归一化存储

系统 SHALL 将各站点上报的告警归一化存储，统一字段包括：`alert_id`（全局唯一）、`site_id`、`source_system`（如 zabbix）、`source_eventid`、`host`、`item_key`、`severity`、`status`（problem/ok/ack）、`message`、`first_seen_at`、`last_seen_at`、`center_acked_at`、`center_ack_user`、`center_note`。

#### Scenario: 告警字段归一化

- **WHEN** 站点上报一条 Zabbix 告警，原始字段包含 `eventid.0`、`hosts.0.host`、`items.0.key_` 等
- **THEN** 系统将其映射为 `source_eventid`、`host`、`item_key` 等归一化字段存储

### Requirement: 跨站点告警查询

系统 SHALL 提供告警列表查询 API，支持按站点、严重级别、状态、时间范围、主机名、指标 key 多维度筛选，支持分页。

#### Scenario: 多条件筛选告警

- **WHEN** 用户在告警列表页选择站点="华东-上海机房"、严重级别="严重"、状态="活跃"，并查询
- **THEN** 列表返回该站点所有严重级别的活跃告警，按 `last_seen_at` 倒序排列

### Requirement: 告警详情查看

系统 SHALL 提供单条告警的详情页，展示告警完整字段、历史状态变化时间线、中心侧确认/备注信息、同主机相关告警。

#### Scenario: 查看告警详情

- **WHEN** 用户点击告警列表中某条告警
- **THEN** 跳转到详情页，展示告警所有字段、状态变化历史、中心确认信息

### Requirement: 告警确认与备注

系统 SHALL 允许中心值班人员对告警进行确认（ack）和添加备注。确认和备注仅记录在中心侧，不回传站点。

#### Scenario: 确认告警

- **WHEN** 值班人员在告警详情页点击"确认"并填写备注"已通知运维处理"
- **THEN** 系统记录 `center_acked_at`（当前时间）、`center_ack_user`（当前用户）、`center_note`（备注内容），告警状态标注为"已确认"

### Requirement: 告警状态生命周期合并

系统 SHALL 根据站点后续上报的状态自动合并中心告警状态。合并规则：
- 中心已确认 + 站点上报 `status=ok` → 最终状态为 `recovered`
- 中心已确认 + 站点上报 `status=problem` → 最终状态为 `ack`（已确认但仍告警）
- 中心未操作 + 站点上报 `status=ok` → 最终状态为 `recovered`（自动恢复）
- 中心未操作 + 站点上报 `status=ack` → 最终状态为 `ack`（站点已确认）
- 中心侧备注/确认记录 MUST 在状态合并时保留，不被覆盖。

#### Scenario: 站点恢复自动合并

- **WHEN** 中心有一条 `alert_id=siteA-zabbix-ev123` 状态为 `problem` 的告警，站点 A 新上报包中该告警 `status=ok`
- **THEN** 系统将该告警状态更新为 `recovered`，记录 `recovered_at`，保留中心侧已有的 ack/备注信息

#### Scenario: 中心确认不影响站点状态

- **WHEN** 中心值班人员确认了一条告警，随后站点上报该告警 `status=problem`
- **THEN** 告警状态为 `ack`（已确认但仍告警），`center_acked_at` 和 `center_note` 保留不变

### Requirement: 告警严重级别

系统 SHALL 支持 Zabbix 的 6 级严重级别：未分类(0)、信息(1)、警告(2)、一般严重(3)、严重(4)、灾难(5)。展示时 MUST 用颜色区分（信息-蓝、警告-黄、一般严重-橙、严重-红、灾难-深红）。

#### Scenario: 严重级别颜色展示

- **WHEN** 告警列表展示一条严重级别为"灾难(5)"的告警
- **THEN** 该行用深红色标识严重级别，区别于其他级别
