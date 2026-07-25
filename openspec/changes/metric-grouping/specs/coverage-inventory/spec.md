## MODIFIED Requirements

### Requirement: 跨站点覆盖矩阵

系统 SHALL 提供跨站点监控覆盖矩阵视图，行为指标类别，列为各站点，单元格展示该站点该类别的覆盖状态。矩阵 SHALL 支持按指标分组（MetricGroup）折叠/展开：默认按分组聚合显示，展开后显示该分组下的类别明细。分组级覆盖率采用严格模式——分组内所有类别都覆盖才算 covered，否则为 partial。

#### Scenario: 查看分组折叠矩阵

- **WHEN** 管理员进入覆盖盘点页面，请求 `GET /api/coverage/matrix?grouped=true`
- **THEN** 返回按分组聚合的矩阵：每个分组显示一行，列为各站点，单元格显示该分组在该站点的覆盖率（covered_hosts / total_hosts，严格模式下所有类别都覆盖才算 covered）

#### Scenario: 展开分组查看类别明细

- **WHEN** 管理员点击"主机资源"分组行展开
- **THEN** 展开显示该分组下的所有类别（CPU 使用率、内存使用率、磁盘使用率等），每行一个类别，保持站点列对齐

#### Scenario: 未分组类别单独显示

- **WHEN** 存在 group_id 为 NULL 的 BaselineConfig 类别
- **THEN** 矩阵底部显示"未分组"组，包含所有无分组的类别

### Requirement: 分组维度覆盖视图

系统 SHALL 提供以指标分组为维度的覆盖视图，展示每个分组在所有站点的整体覆盖率。分组覆盖率 = 分组内所有类别的平均覆盖主机比例。

#### Scenario: 查看分组维度覆盖

- **WHEN** 管理员切换到覆盖盘点的"分组视图"Tab
- **THEN** 展示分组 × 站点矩阵，每个格子显示该分组在该站点的整体覆盖率百分比，颜色按比例渐变（红→橙→黄→绿）

#### Scenario: 点击分组格子下钻

- **WHEN** 管理员点击"主机资源"在"无锡站点"的格子
- **THEN** 展开该分组在该站点的类别级明细，显示每个类别的 covered_hosts/total_hosts

## ADDED Requirements

### Requirement: 覆盖概览支持分组汇总

系统 SHALL 在覆盖概览（`GET /api/coverage/overview`）中返回分组维度的覆盖率汇总，包括每个分组的类别数、平均覆盖率。

#### Scenario: 覆盖概览含分组汇总

- **WHEN** 前端请求覆盖概览 API
- **THEN** 返回结果包含 `group_summary` 字段，列出每个分组的 id、name、category_count、avg_coverage_rate
