# Sentinel Exporter

单文件 Python 导出器，从 Zabbix JSON-RPC API 拉取告警增量和监控项快照，生成 `.spkg`（tar.gz）离线包，用于内网隔离环境向 Sentinel 中心平台上报数据。

## 系统要求

- **Python 3.8+**（仅使用标准库，零外部依赖）
- 可访问 Zabbix Server 的 JSON-RPC 接口（`/api_jsonrpc.php`）
- Zabbix 4.0+（推荐 5.4+，支持 API Token 认证）

## 安装

无需安装，直接复制脚本到目标服务器：

```bash
cp sentinel-exporter.py /opt/sentinel/
chmod +x /opt/sentinel/sentinel-exporter.py
```

## 配置

1. 复制示例配置文件并编辑：

```bash
cp sentinel-exporter.conf.example sentinel-exporter.conf
```

2. 配置文件格式（INI）：

| 节 | 键 | 必填 | 说明 |
|---|-----|------|------|
| `[zabbix]` | `url` | 是 | Zabbix JSON-RPC 地址 |
| | `api_token` | 否¹ | API Token（Zabbix 5.4+，推荐） |
| | `user` | 否¹ | Zabbix 用户名 |
| | `password` | 否¹ | Zabbix 密码 |
| | `verify_ssl` | 否 | 验证 SSL 证书（默认 true） |
| `[sentinel]` | `site_id` | 是 | 站点标识，需与中心注册一致 |
| | `site_token` | 是 | 站点认证 Token，从中心获取 |
| | `output_dir` | 否 | .spkg 输出目录（默认 ./output） |
| | `cursor_file` | 否 | 游标文件路径（默认 ./cursor.json） |
| `[export]` | `mode` | 否 | 运行模式：`once` / `cron`（默认 once） |
| | `types` | 否 | 导出类型：`alerts` / `inventory` / `both`（默认 both） |
| | `inventory_interval` | 否 | 每 N 次告警导出触发一次清单快照（默认 6） |

¹ `api_token` 和 `user`+`password` 二选一，API Token 优先。

## 使用

### 手动运行

```bash
# 基础运行（读取同目录 sentinel-exporter.conf）
python3 sentinel-exporter.py

# 指定配置文件
python3 sentinel-exporter.py -c /opt/sentinel/sentinel-exporter.conf

# 详细日志模式
python3 sentinel-exporter.py -c /opt/sentinel/sentinel-exporter.conf -v

# 查看版本
python3 sentinel-exporter.py --version
```

### 定时任务（Crontab）

每 5 分钟导出告警增量：

```crontab
*/5 * * * * /opt/sentinel/sentinel-exporter.py -c /opt/sentinel/sentinel-exporter.conf >> /var/log/sentinel-exporter.log 2>&1
```

## 输出

每次运行在 `output_dir` 下生成一个 `.spkg` 文件：

```
output/
├── site_sh_01_000001_20260725_153000.spkg
├── site_sh_01_000002_20260725_153500.spkg
└── cursor.json
```

### .spkg 包结构（tar.gz）

```
{site_id}_{bundle_seq}_{timestamp}.spkg
├── manifest.json    # 包元数据（site_id, token, seq, SHA256, cursor_range 等）
├── alerts.jsonl     # 告警数据，每行一个 JSON 对象
├── meta.json        # 站点元数据快照（Zabbix 版本、主机数等）
└── inventory.jsonl  # 监控项清单（仅 inventory/both 类型包）
```

### alerts.jsonl 字段

| 字段 | 类型 | 说明 |
|------|------|------|
| `alert_id` | string | 全局唯一告警 ID：`{site_id}#zbx#{eventid}` |
| `source_system` | string | 固定 "zbx" |
| `source_eventid` | string | Zabbix eventid |
| `host` | string | 主机名 |
| `item_key` | string | 监控项 key |
| `item_name` | string | 监控项名称 |
| `severity` | string | information/warning/average/high/disaster |
| `status` | string | problem / recovered |
| `event_time` | string | 告警发生时间（ISO 8601） |
| `recv_time` | string | 导出时间（ISO 8601） |
| `last_value` | string | 最新值 |
| `threshold` | string | 告警阈值 |
| `duration` | int | 持续秒数（恢复时） |

### 游标文件（cursor.json）

```json
{
  "last_eventid": "12345",
  "bundle_seq": 8821,
  "last_inventory_export": "2025-07-25T04:00:00Z",
  "inventory_count": 0
}
```

游标丢失或损坏时，导出器会自动备份旧文件并重新开始。

## 退出状态码

| 码 | 含义 |
|----|------|
| 0 | 成功 |
| 1 | 配置或通用错误 |
| 2 | Zabbix API 连接失败 |
| 3 | Zabbix 认证失败 |
| 4 | 文件/磁盘写入错误 |

## 故障排查

### 连接错误（exit code 2）

```
Zabbix API unreachable after 3 attempts: <urlopen error ...>
```

- 确认 Zabbix Server 正在运行
- 检查 `url` 配置是否正确
- 如果使用 HTTPS，检查证书或设置 `verify_ssl = false`

### 认证错误（exit code 3）

```
Authentication failed: Login failed for user 'Admin': ...
```

- 检查用户名和密码
- 如果使用 API Token，确认 Token 有效且未过期
- 确认 Zabbix 版本 ≥ 5.4（API Token 功能）

### 无新告警

如果自上次导出后没有新告警，导出器仍会生成一个 `alert_count=0` 的包（心跳包）。

### 游标文件损坏

损坏的游标文件会自动备份为 `cursor.json.bak.{timestamp}`，导出器从头开始。

## 安全注意事项

- **Token 管理**：`site_token` 和 `api_token` 以明文存储，确保配置文件的文件权限为 `600`：
  ```bash
  chmod 600 sentinel-exporter.conf
  ```
- **SSL 验证**：生产环境建议启用 `verify_ssl = true`，仅在内网自签证书环境关闭
- **网络隔离**：导出器生成离线 `.spkg` 包后，由人工通过 Web 上传至中心平台，不直接向外网发起连接
