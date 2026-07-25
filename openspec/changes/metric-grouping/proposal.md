## Why

当前 Sentinel 的覆盖矩阵和基线配置采用扁平的指标类别（如"CPU 使用率"、"内存使用率"），无法体现指标的业务归属和层级关系。实际运维中，指标天然分为"主机资源"、"网络通信"、"业务指标（按产品划分）"等分组；缺少分组层导致覆盖盘点只能按 33 个扁平类别展示，无法回答"产品 A 的接口指标覆盖了多少"或"主机资源类指标是否齐全"这类业务问题。引入两级指标分组（MetricGroup → BaselineConfig），使中心的标准指标体系具备层级结构，各站点的覆盖情况可按分组下钻分析。

## What Changes

- 新增 `MetricGroup`（指标分组）实体，作为指标类别的父级容器。分组支持排序、启用/禁用、颜色标注。
- `BaselineConfig`（现有指标类别）新增 `group_id` 外键，归属到某个分组。现有 24 个默认类别重新归类到 4-5 个内置分组。
- 覆盖矩阵支持按分组折叠/展开：默认按分组聚合显示，展开后显示该分组下的类别明细。矩阵新增"分组覆盖率"汇总行。
- 覆盖盘点新增"分组视图"Tab：以分组为维度展示覆盖率，支持点击分组下钻到类别。
- 系统设置页面新增"指标分组管理"：CRUD 分组，拖拽排序，为类别分配分组。
- 业务指标支持：管理员可创建"业务指标"分组，按产品创建子类别（如"产品A-接口1响应时间"），配置 item_key 匹配规则。站点导入时自动归类。
- 导出器无需改动——item_key 匹配逻辑不变，分组是中心侧的展示和管理层。

## Capabilities

### New Capabilities
- `metric-grouping`: 指标分组管理——CRUD MetricGroup，为 BaselineConfig 分配分组，内置默认分组初始化

### Modified Capabilities
- `coverage-inventory`: 覆盖矩阵和覆盖盘点支持按分组维度展示，新增分组折叠/展开和分组下钻视图
- `overview-dashboard`: 大屏覆盖概览卡片支持按分组汇总展示

## Impact

- **后端模型**: 新增 `MetricGroup` 表；`BaselineConfig` 加 `group_id` 外键
- **后端 API**: 新增 `/api/settings/metric-groups` CRUD；`/api/coverage/matrix` 和 `/api/coverage/overview` 返回结构加分组维度
- **后端服务**: `coverage_service` 矩阵构建逻辑改为先按分组聚合再按类别展开；`baseline_config_service` 加分组关联
- **前端类型**: 新增 `MetricGroup` 类型；`BaselineConfig` 加 `group_id`；矩阵响应类型加分组层
- **前端页面**: Coverage 页面加分组折叠/展开 + 分组视图 Tab；Settings 页面加分组管理
- **数据库迁移**: `init_db()` 中新增 `metric_groups` 表创建 + 24 个默认类别分配到内置分组
- **导出器**: 无需改动（item_key 匹配逻辑不变，分组是中心侧管理层）
- **向后兼容**: 现有 BaselineConfig 无 group_id 时归入"未分组"类别，不影响已导入数据
