## 1. 数据模型与迁移

- [x] 1.1 创建 `MetricGroup` ORM 模型（`backend/app/models/metric_group.py`），字段：id、name（唯一）、display_name、description、sort_order、is_enabled、color
- [x] 1.2 `BaselineConfig` 模型加 `group_id` 外键字段（nullable=True，ForeignKey → metric_groups.id）
- [x] 1.3 在 `init_db()` 中创建 `metric_groups` 表，seed 5 个默认分组（主机资源、网络通信、中间件、容器与编排、系统状态）
- [x] 1.4 更新 `seed_default_configs()`，为 24 个默认 BaselineConfig 分配 group_id（按 design.md D2 映射表）
- [x] 1.5 在 `models/__init__.py` 导出 MetricGroup

## 2. 后端 API — 分组管理

- [x] 2.1 创建 Pydantic schemas（`schemas/metric_group.py`）：MetricGroupCreate、MetricGroupUpdate、MetricGroupResponse、MetricGroupListResponse（含 category_count）
- [x] 2.2 创建 service（`services/metric_group_service.py`）：list_metric_groups、create_metric_group、update_metric_group、delete_metric_group（关联类别 group_id 置空）、reorder_metric_groups、seed_default_groups
- [x] 2.3 创建 API routes（`api/metric_groups.py`）：GET/POST `/api/settings/metric-groups`、GET/PATCH/DELETE `/api/settings/metric-groups/{id}`、POST `/api/settings/metric-groups/reorder`、POST `/api/settings/metric-groups/seed`
- [x] 2.4 在 `api/router.py` 注册 metric_groups 路由

## 3. 后端 API — 类别分组关联

- [x] 3.1 更新 `schemas/baseline_config.py`：BaselineConfigResponse 加 group_id 和 group_name 字段；BaselineConfigUpdate 加 group_id
- [x] 3.2 更新 `services/baseline_config_service.py`：list 方法 JOIN metric_groups 返回 group_name；update 方法支持更新 group_id；seed 方法分配 group_id

## 4. 后端 — 覆盖矩阵分组维度

- [x] 4.1 创建 GroupedCoverageMatrixResponse schema（`schemas/coverage.py`）：含 groups（list[GroupedMatrixGroup]）、category_group_map、保留原有 categories/matrix/baseline_thresholds
- [x] 4.2 更新 `services/coverage_service.get_coverage_matrix()`：支持 `grouped=True` 参数，返回分组聚合结构；计算分组级覆盖率（严格模式：分组内所有类别都覆盖才算 covered）
- [x] 4.3 新增 `services/coverage_service.get_grouped_overview()`：返回每个分组的类别数、平均覆盖率
- [x] 4.4 更新 `GET /api/coverage/matrix` API：加 `?grouped=true` 查询参数，返回 GroupedCoverageMatrixResponse
- [x] 4.5 更新 `GET /api/coverage/overview` API：返回结果加 `group_summary` 字段

## 5. 前端类型与 API 层

- [x] 5.1 创建 `frontend/src/types/metricGroup.ts`：MetricGroup、MetricGroupCreateInput、MetricGroupUpdateInput、MetricGroupListResponse 类型
- [x] 5.2 创建 `frontend/src/api/metricGroup.ts`：list/get/create/update/delete/reorder/seed 函数
- [x] 5.3 更新 `frontend/src/types/coverage.ts`：加 GroupedMatrixGroup、GroupedCoverageMatrixResponse、GroupSummary 类型
- [x] 5.4 更新 `frontend/src/types/baselineConfig.ts`（或 settings.ts）：BaselineConfig 加 group_id、group_name
- [x] 5.5 更新 `frontend/src/api/coverage.ts`：getCoverageMatrix 加 grouped 参数；加 getGroupedOverview 函数

## 6. 前端 — 系统设置页面分组管理

- [x] 6.1 Settings 页面拆分为两个子 Tab："指标分组"和"指标类别"
- [x] 6.2 "指标分组" Tab：分组列表表格（名称、显示名、颜色、类别数、排序、启用、操作），CRUD Modal，拖拽排序
- [x] 6.3 "指标类别" Tab：现有 BaselineConfig 表格加"所属分组"列和编辑 Modal 分组下拉选择
- [x] 6.4 分组 CRUD Modal：名称、显示名、颜色选择器（预设 6 色）、描述、排序序号
- [x] 6.5 重置默认按钮：调用 `/api/settings/metric-groups/seed`，确认对话框

## 7. 前端 — 覆盖矩阵分组折叠/展开

- [x] 7.1 更新 Coverage 页面矩阵组件：支持分组折叠模式，默认按分组聚合显示一行
- [x] 7.2 分组行可展开：点击展开图标展开该分组下的类别明细行
- [x] 7.3 分组级格子显示覆盖率（covered/total），颜色按比例渐变
- [x] 7.4 "未分组"组固定在矩阵底部
- [x] 7.5 分组展开/折叠状态持久化到 localStorage

## 8. 前端 — 覆盖盘点分组视图

- [x] 8.1 Coverage 页面新增"分组视图"Tab（与"矩阵视图""缺口分析""偏差分析"并列）
- [x] 8.2 分组视图：分组 × 站点矩阵，每格显示分组整体覆盖率百分比，颜色渐变
- [x] 8.3 点击分组格子下钻：展开该分组在该站点的类别级明细
- [x] 8.4 分组视图底部显示汇总行：全站平均覆盖率

## 9. 前端 — 大屏覆盖概览分组汇总

- [x] 9.1 更新 Overview 大屏覆盖概览卡片：按分组排列显示，每个分组显示名称+覆盖率+类别数
- [x] 9.2 分组覆盖率颜色标识：≥90% 绿色、60-89% 黄色、<60% 橙色
- [x] 9.3 点击分组卡片跳转到覆盖盘点分组视图

## 10. 集成测试与验证

- [x] 10.1 后端测试：MetricGroup CRUD、分组删除后类别归入未分组、seed 默认分组
- [x] 10.2 后端测试：覆盖矩阵 grouped=true 返回结构正确，分组级覆盖率计算正确
- [x] 10.3 前端 tsc --noEmit 通过
- [x] 10.4 前端 npm run build 通过
- [x] 10.5 端到端验证：无锡站点覆盖矩阵按分组折叠/展开正常，分组视图数据正确，大屏分组概览显示正常
- [x] 10.6 向后兼容验证：group_id 为 NULL 的类别归入"未分组"，不报错
