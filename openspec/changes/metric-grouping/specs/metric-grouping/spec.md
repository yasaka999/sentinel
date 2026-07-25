## ADDED Requirements

### Requirement: 指标分组管理

系统 SHALL 支持创建、查看、更新、删除指标分组（MetricGroup），每个分组包含名称、显示名称、描述、排序序号、启用状态和可选颜色标识。分组用于组织 BaselineConfig 指标类别，形成两级指标体系。

#### Scenario: 创建指标分组

- **WHEN** 管理员在系统设置页面创建名为"业务指标"的分组，display_name 为"业务指标"，颜色为 orange
- **THEN** 系统创建 MetricGroup 记录，返回分组 ID，新分组默认 sort_order 为现有最大值 +1

#### Scenario: 查看分组列表

- **WHEN** 管理员进入指标分组管理页面
- **THEN** 系统返回所有分组，按 sort_order 排序，每个分组附带其下属的类别数量

#### Scenario: 更新分组

- **WHEN** 管理员编辑"网络通信"分组，将颜色改为 blue，描述更新为"网络相关监控指标"
- **THEN** 系统更新对应 MetricGroup 记录，返回更新后的完整对象

#### Scenario: 删除分组

- **WHEN** 管理员删除"业务指标"分组，该分组下有 5 个 BaselineConfig
- **THEN** 系统删除 MetricGroup 记录，5 个 BaselineConfig 的 group_id 置为 NULL（归入"未分组"），不删除类别本身

#### Scenario: 分组排序

- **WHEN** 管理员拖拽"主机资源"分组到"网络通信"下方
- **THEN** 系统批量更新受影响分组的 sort_order，前端列表立即反映新顺序

### Requirement: 指标类别归属分组

系统 SHALL 支持为每个 BaselineConfig 指标类别分配所属的 MetricGroup。一个类别最多归属一个分组。未分配分组的类别归入"未分组"。

#### Scenario: 为类别分配分组

- **WHEN** 管理员编辑"CPU 使用率"类别，将所属分组设置为"主机资源"
- **THEN** 系统更新 BaselineConfig.group_id 为"主机资源"的 ID，返回更新后的类别对象含 group_name

#### Scenario: 取消分组归属

- **WHEN** 管理员将"Redis 状态"类别的所属分组清除
- **THEN** 系统 BaselineConfig.group_id 置为 NULL，该类别在覆盖矩阵中归入"未分组"

#### Scenario: 查询类别含分组信息

- **WHEN** 前端请求 `GET /api/settings/baseline` 获取类别列表
- **THEN** 每个 BaselineConfig 对象附带 `group_id`（可空）和 `group_name`（可空）字段

### Requirement: 内置默认分组初始化

系统 SHALL 在首次初始化时创建 5 个内置默认分组：主机资源、网络通信、中间件、容器与编排、系统状态，并将现有 24 个默认 BaselineConfig 类别分配到对应分组。

#### Scenario: 首次初始化

- **WHEN** 系统首次启动，`metric_groups` 表为空
- **THEN** 系统自动创建 5 个默认分组，并将 24 个默认 BaselineConfig 按"CPU/内存/磁盘 → 主机资源、网络相关 → 网络通信、Redis/MySQL/Nginx → 中间件、K8s/Docker → 容器与编排、其余 → 系统状态"规则分配 group_id

#### Scenario: 重置为默认分组

- **WHEN** 管理员调用 `POST /api/settings/metric-groups/seed`
- **THEN** 系统清空现有分组，重建 5 个默认分组，并将所有 BaselineConfig 按 D2 规则重新分配 group_id

### Requirement: 分组重置与默认恢复

系统 SHALL 支持重置分组配置为内置默认值。重置操作会重建默认分组，但保留管理员自定义的 BaselineConfig 类别（仅重新分配默认类别的 group_id）。

#### Scenario: 重置不丢失自定义类别

- **WHEN** 管理员创建了 2 个自定义分组和 3 个自定义类别后调用重置
- **THEN** 系统重建 5 个默认分组，24 个默认类别重新分配 group_id，3 个自定义类别 group_id 置 NULL（保留记录但归入未分组），2 个自定义分组被删除
