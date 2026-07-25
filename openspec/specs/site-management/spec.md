## ADDED Requirements

### Requirement: 站点注册

系统 SHALL 提供站点注册能力，管理员可登记一个新的内网监控站点，录入站点名称、所在区域、联系人、Zabbix 版本等元数据。系统 MUST 为每个站点自动生成唯一标识 `site_id`（UUID）和 `site_token`（随机 32 字符），`site_id` 用于数据归属，`site_token` 用于导入时校验来源合法性。

#### Scenario: 管理员注册新站点

- **WHEN** 管理员在站点管理页面填写站点名称"华东-上海机房"、区域"华东"、联系人"张三"、Zabbix 版本"6.0 LTS"并提交
- **THEN** 系统创建站点记录，状态为"active"，生成 `site_id`（如 `site-01HXYZ...`）和 `site_token`（32 字符随机串），并将其展示给管理员用于配置站点导出器

#### Scenario: site_id 全局唯一

- **WHEN** 系统生成新的 `site_id`
- **THEN** 该 `site_id` 在全局范围内唯一，不可与任何已存在站点重复

### Requirement: Token 认证

系统 SHALL 在导入 `.spkg` 包时通过 `manifest.json` 中的 `site_token` 字段校验来源合法性。token 不匹配时 MUST 拒绝导入并记录失败原因。

#### Scenario: Token 匹配导入成功

- **WHEN** 上传的 `.spkg` 包 manifest 中 `site_token` 与中心库中该 `site_id` 的 token 一致
- **THEN** 校验通过，继续后续 SHA256 和序列号校验

#### Scenario: Token 不匹配拒绝导入

- **WHEN** 上传的 `.spkg` 包 manifest 中 `site_token` 与中心库记录不一致
- **THEN** 系统拒绝导入，返回错误"token 校验失败"，并在导入历史中记录失败原因为"token_mismatch"

### Requirement: Token 重置

系统 SHALL 支持管理员重置某个站点的 `site_token`。重置后旧 token 立即失效，使用旧 token 的后续导入 MUST 被拒绝。

#### Scenario: 重置 token 后旧包被拒

- **WHEN** 管理员重置站点 A 的 token，随后有使用旧 token 的 `.spkg` 包上传
- **THEN** 系统拒绝该包导入，失败原因为"token_mismatch"，并提示管理员更新站点导出器配置

### Requirement: 站点状态管理

系统 SHALL 维护站点状态（active/inactive/decommissioned）。inactive 站点的导入 MUST 被拒绝并提示管理员激活站点。

#### Scenario: 停用站点拒绝导入

- **WHEN** 站点状态为 inactive，有 `.spkg` 包尝试导入
- **THEN** 系统拒绝导入，失败原因为"site_inactive"，提示"请先激活该站点"

### Requirement: 站点列表查询

系统 SHALL 提供站点列表查询 API 和页面，支持按名称、区域、状态筛选，返回每个站点的元数据、当前同步状态、最近导入时间。

#### Scenario: 按区域筛选站点

- **WHEN** 管理员在站点列表页选择区域筛选"华东"
- **THEN** 列表只显示区域为"华东"的站点，并显示每个站点的最近同步时间和数据延迟
