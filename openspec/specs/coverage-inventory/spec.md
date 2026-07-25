## ADDED Requirements

### Requirement: 监控项快照入库

系统 SHALL 在导入 `.spkg` 包时，将 `inventory.jsonl` 中的监控项快照存入中心库。每个监控项记录包含：`site_id`、`host`、`item_key`、`item_name`、`item_type`、`units`、`last_value`、`thresholds`（如有）、`snapshot_at`、`change_type`（new/changed/removed/unchanged）。

#### Scenario: 首次导入监控项快照

- **WHEN** 站点 A 首次上传包含 `inventory.jsonl` 的 `.spkg` 包，含 1000 个监控项
- **THEN** 系统将全部 1000 个监控项入库，`change_type` 标记为 `new`

#### Scenario: 增量快照对比

- **WHEN** 站点 A 第二次上传监控项快照，其中 5 个 key 是新增、3 个阈值变化、2 个被删除
- **THEN** 系统对比上次快照，新 key 标记 `change_type=new`，阈值变化标记 `changed`，删除的标记 `removed`，其余标记 `unchanged`

### Requirement: 跨站点覆盖矩阵

系统 SHALL 提供跨站点监控覆盖矩阵视图，行为主机类别（或指标大类），列为各站点，单元格展示该站点该指标的覆盖状态（已覆盖/未覆盖/阈值偏差）。

#### Scenario: 查看覆盖矩阵

- **WHEN** 管理员进入覆盖盘点页面
- **THEN** 展示矩阵视图，行为"CPU 使用率"、"内存使用率"、"磁盘使用率"等指标大类，列为所有已注册站点，单元格用颜色标识覆盖状态（绿色=已覆盖、灰色=未覆盖、黄色=阈值偏差）

#### Scenario: 识别覆盖缺口

- **WHEN** 管理员点击矩阵中某站点未覆盖的"磁盘使用率"单元格
- **THEN** 展示该站点所有主机的磁盘相关监控项列表，标注哪些主机缺失磁盘使用率监控

### Requirement: 内置 Zabbix 标准模板映射

系统 SHALL 内置一套 Zabbix 标准模板的 item key 映射规则，将常见 Zabbix item key 映射到统一指标大类（如 `system.cpu.util[*]` → "CPU 使用率"，`vm.memory.size[*]` → "内存使用率"，`vfs.fs.size[*]` → "磁盘使用率"）。MVP 阶段不支持自定义映射规则配置。

#### Scenario: 标准 key 自动归类

- **WHEN** 站点上报 item key 为 `system.cpu.util[all,avg]` 的监控项
- **THEN** 系统自动将其归类到指标大类"CPU 使用率"

#### Scenario: 未匹配 key 列表

- **WHEN** 站点上报 item key 为 `custom.app.queue_size` 的监控项，内置映射规则无法匹配
- **THEN** 系统将其归入"未分类"指标大类，并在覆盖矩阵的"未映射 key"清单中列出，供管理员后续处理

### Requirement: 阈值偏差比对

系统 SHALL 比对各站点同指标大类的阈值配置，识别偏差较大的项（如某站点 CPU 告警阈值为 90%，而其他站点普遍为 80%）。MVP 阶段仅展示偏差，不做自动归一化。

#### Scenario: 阈值偏差识别

- **WHEN** 站点 A 的 CPU 使用率告警阈值为 95%，而站点 B、C 均为 80%
- **THEN** 覆盖矩阵中站点 A 的 CPU 单元格标记为"阈值偏差"（黄色），点击可查看具体阈值对比详情

### Requirement: 覆盖变化追踪

系统 SHALL 追踪覆盖矩阵的变化历史，当某站点新增或删除监控项时，在矩阵视图中提示"本次新增 N 项/删除 N 项"。

#### Scenario: 新增监控提示

- **WHEN** 站点 A 本次快照比上次新增了 5 个监控项
- **THEN** 覆盖矩阵站点 A 列顶部显示"本次新增 5 项"提示，新增项在矩阵中高亮标识
