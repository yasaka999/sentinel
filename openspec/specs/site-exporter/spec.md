## ADDED Requirements

### Requirement: 站点导出器

系统 SHALL 提供一个 Python 单文件导出器（`sentinel-exporter.py`），可在站点内网环境通过 crontab 定时运行，从 Zabbix JSON-RPC API 拉取告警增量和监控项快照，生成 `.spkg` 离线包。导出器 MUST 仅使用 Python 标准库（urllib/json/hashlib/tarfile），无外部依赖。

#### Scenario: 定时导出告警增量

- **WHEN** crontab 按设定时间触发导出器运行
- **THEN** 导出器从 Zabbix API 拉取自上次导出以来的告警增量（基于 eventid 游标），生成 `.spkg` 包，包内含 manifest.json、alerts.jsonl、meta.json

#### Scenario: 零依赖运行

- **WHEN** 站点环境为标准 Python 3.8+，未安装任何第三方库
- **THEN** 导出器脚本可直接 `python sentinel-exporter.py` 运行，无需 pip install

### Requirement: 导出器配置

导出器 SHALL 通过命令行参数或配置文件（`exporter.conf`）读取配置，包括：Zabbix Server URL、Zabbix API Token、`site_id`、`site_token`、导出间隔、输出目录。

#### Scenario: 首次配置运行

- **WHEN** 管理员在站点配置 `exporter.conf` 并首次运行导出器
- **THEN** 导出器读取配置，连接 Zabbix API，拉取最近 N 天的告警（默认 7 天）作为初始全量，生成 `bundle_seq=1` 的 `.spkg` 包

### Requirement: 游标续传

导出器 SHALL 维护本地游标文件（`cursor.json`）记录上次导出的最后 `eventid`。每次运行时从该游标继续拉取增量，避免重复或遗漏。

#### Scenario: 游标续传

- **WHEN** 导出器上次运行最后拉取的 eventid 为 1000，本次运行时
- **THEN** 导出器从 eventid=1001 开始拉取，生成新的 `.spkg` 包，更新游标为本次最后 eventid

#### Scenario: 游标丢失重新全量

- **WHEN** 导出器本地游标文件丢失或损坏
- **THEN** 导出器提示管理员，可选择重新全量拉取最近 7 天数据，并重置游标

### Requirement: 监控项快照导出

导出器 SHALL 支持导出 Zabbix 监控项快照（`host`、`item_key`、`item_name`、`item_type`、`units`、`last_value`、`thresholds`），生成 `inventory.jsonl`。快照导出频率 SHOULD 低于告警增量（如每日一次）。

#### Scenario: 监控项快照导出

- **WHEN** 导出器按每日一次的频率运行监控项快照导出
- **THEN** 导出器从 Zabbix API 拉取所有主机的监控项列表，生成含 `inventory.jsonl` 的 `.spkg` 包，`package_type=inventory` 或 `both`

### Requirement: 包完整性自校验

导出器 SHALL 在生成 `.spkg` 包时计算 `alerts.jsonl` 的 SHA256 并写入 `manifest.json` 的 `alerts_sha256` 字段，确保中心导入时可通过校验。

#### Scenario: 生成包写入 SHA256

- **WHEN** 导出器生成 `.spkg` 包
- **THEN** manifest.json 中包含正确的 `alerts_sha256` 字段，值为 alerts.jsonl 的实际 SHA256

### Requirement: 错误处理与日志

导出器 SHALL 在运行过程中记录日志到标准输出和日志文件（`exporter.log`），包括运行时间、拉取条数、生成包路径、错误信息。API 调用失败时 MUST 明确提示错误原因并退出非 0 状态码。

#### Scenario: Zabbix API 不可达

- **WHEN** 导出器运行时无法连接 Zabbix API
- **THEN** 导出器记录错误日志"无法连接 Zabbix API: <错误详情>"，退出状态码为 1，不生成 `.spkg` 包
