## Context

Sentinel MVP 的指标体系是扁平的：`BaselineConfig` 表中 24 个指标类别（如"CPU 使用率"、"内存使用率"），每个类别有 item_key 匹配正则和基线阈值。覆盖矩阵以这 24 个类别为行、站点为列展示覆盖状态。

实际运维中指标天然有层级关系：
- **主机资源类**：CPU、内存、磁盘、网络（Zabbix 标准模板自带）
- **中间件类**：Redis、MySQL、Nginx（需额外配置）
- **业务类**：按产品划分，每个产品有多个接口/业务指标

当前扁平结构无法回答"主机资源类指标是否齐全"、"产品 A 的业务指标覆盖率"这类分组维度的问题。

现有数据模型：
- `BaselineConfig`（`baseline_configs` 表）：`metric_category`（唯一）、`item_key_patterns`、`baseline_threshold`、`is_enabled`、`sort_order`、`description`
- `InventoryItem`（`inventory_items` 表）：`metric_category` 字段（字符串，匹配 BaselineConfig.metric_category）

## Goals / Non-Goals

**Goals:**
- 新增 `MetricGroup` 实体，作为指标类别的父级容器
- BaselineConfig 归属到某个 MetricGroup
- 覆盖矩阵支持按分组折叠/展开
- 覆盖盘点新增分组维度视图
- 设置页面支持分组 CRUD + 类别分组分配
- 内置 4-5 个默认分组，24 个现有类别自动归类
- 向后兼容：无 group_id 的类别归入"未分组"

**Non-Goals:**
- 不改导出器（分组是中心侧管理层，不影响站点端）
- 不改 item_key 匹配逻辑（正则规则不变，分组只是展示层）
- 不支持三级及以上的指标层级（MVP 只做两级：分组 → 类别）
- 不做自动业务发现（业务指标仍需管理员手动创建类别和匹配规则）

## Decisions

### D1: MetricGroup 数据模型

新增 `metric_groups` 表：

```python
class MetricGroup(Base, TimestampMixin):
    __tablename__ = "metric_groups"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    display_name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, default=None)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    color: Mapped[Optional[str]] = mapped_column(String(20), default=None)  # 可选，用于前端标识
```

`BaselineConfig` 加外键：
```python
group_id: Mapped[Optional[int]] = mapped_column(
    Integer, ForeignKey("metric_groups.id"), nullable=True, default=None
)
```

`group_id` 可空——向后兼容现有无分组的类别（归入"未分组"）。

### D2: 内置默认分组

`init_db()` 时自动创建 5 个默认分组：

| 分组 | display_name | sort_order | color | 包含的现有类别 |
|------|-------------|-----------|-------|--------------|
| `host_resource` | 主机资源 | 0 | `cyan` | CPU 使用率、CPU 负载、CPU 上下文切换、内存使用率、Swap 使用率、磁盘使用率、磁盘 inode 使用率、磁盘 IO、文件完整性 |
| `network` | 网络通信 | 1 | `blue` | 网络流入带宽、网络流出带宽、网络错误包、网络丢包率 |
| `middleware` | 中间件 | 2 | `violet` | Redis 状态、MySQL 状态、Nginx 状态 |
| `container` | 容器与编排 | 3 | `orange` | K8s 集群状态、Docker 容器状态 |
| `system` | 系统状态 | 4 | `emerald` | Zabbix 服务状态、系统运行时间、系统负载、进程状态 |

`seed_default_configs()` 在创建 BaselineConfig 时根据内置映射表设置 `group_id`。

### D3: 覆盖矩阵分组展开

覆盖矩阵 API 返回结构升级：

```python
class GroupedMatrixGroup(BaseModel):
    group_id: int
    group_name: str
    group_display_name: str
    color: str | None
    sort_order: int
    categories: list[str]  # 该分组下的类别名
    # 分组级聚合：每个站点在该分组下的覆盖率
    group_cells: list[MatrixCell]  # 平行于 sites

class GroupedCoverageMatrixResponse(BaseModel):
    sites: list[MatrixSite]
    groups: list[GroupedMatrixGroup]
    # 完整矩阵仍然返回（前端用于展开时渲染）
    categories: list[str]
    matrix: list[list[MatrixCell]]
    baseline_thresholds: list[str]
    # 类别 → 分组 的映射
    category_group_map: dict[str, int]
    total: int | None = None
```

前端默认显示分组折叠视图（每个分组一行，显示分组级覆盖率），点击展开显示该分组下的类别明细。

分组级覆盖率计算：`group_covered_hosts / group_total_hosts`（分组内所有类别都覆盖才算 covered，部分覆盖算 partial）。

### D4: 覆盖盘点新增分组视图 Tab

Coverage 页面新增"分组视图"Tab：
- 以分组为行，站点为列
- 每个格子显示该分组在该站点的整体覆盖率（分组内所有类别的平均覆盖率）
- 点击格子 → 展开该分组在该站点的类别级明细

### D5: 设置页面分组管理

Settings 页面拆分为两个子 Tab：
1. **指标分组**：CRUD MetricGroup，支持拖拽排序、启用/禁用、颜色选择
2. **指标类别**：现有 BaselineConfig 管理，新增"所属分组"下拉选择

### D6: API 设计

新增 `/api/settings/metric-groups` CRUD：
- `GET /api/settings/metric-groups` — 列出所有分组（含每个分组下的类别数）
- `POST /api/settings/metric-groups` — 创建分组
- `PATCH /api/settings/metric-groups/{id}` — 更新分组
- `DELETE /api/settings/metric-groups/{id}` — 删除分组（关联的类别 group_id 置空）
- `POST /api/settings/metric-groups/reorder` — 批量重排序
- `POST /api/settings/metric-groups/seed` — 重置为默认分组

修改现有 API：
- `GET /api/settings/baseline` — 返回每个类别附带 `group_id` 和 `group_name`
- `PATCH /api/settings/baseline/{id}` — 支持更新 `group_id`
- `GET /api/coverage/matrix` — 新增 `?grouped=true` 参数，返回 GroupedCoverageMatrixResponse
- `GET /api/coverage/overview` — 返回分组级覆盖率汇总

## Risks / Trade-offs

- **[向后兼容]** 现有 BaselineConfig 无 group_id → 归入"未分组"，不影响已有覆盖矩阵功能。迁移时 `group_id` 可空，`seed_default_configs()` 自动分配。
- **[分组覆盖率聚合逻辑]** 分组级覆盖率如何聚合（平均值 vs 最小值 vs 加权平均）→ MVP 采用"分组内类别都覆盖才算 covered"的严格模式，避免分组覆盖率虚高。
- **[前端矩阵复杂度]** 分组折叠/展开增加矩阵渲染复杂度 → 用懒加载方式，展开时才请求类别级明细。
- **[业务指标匹配]** 业务指标的 item_key 匹配规则依赖管理员手动配置 → 后续可考虑从 Zabbix 应用模板自动发现，但 MVP 不做。
