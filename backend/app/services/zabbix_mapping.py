"""Zabbix standard template mapping — regex-based item_key → metric_category."""

import re

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.inventory import InventoryItem
from app.models.site import Site

# ── Core mapping table ─────────────────────────────────────────────────

ZABBIX_TEMPLATE_MAPPING: list[tuple[str, list[str], str]] = [
    # CPU
    ("CPU 使用率", [r"^system\.cpu\.util", r"^cpu\.usage"], "> 90%"),
    ("CPU 负载", [r"^system\.cpu\.load", r"^cpu\.load"], "> 5"),
    ("CPU 上下文切换", [r"^system\.cpu\.switches", r"^system\.cpu\.intr"], "monitor"),
    # 内存
    ("内存使用率", [r"^vm\.memory", r"^system\.memory", r"^mem\.usage"], "> 90%"),
    # 磁盘
    ("磁盘使用率", [r"^vfs\.fs\.(size|dependent\.size)\[.*pused\]", r"^vfs\.fs\.usage", r"^disk\.usage"], "> 85%"),
    ("磁盘 inode 使用率", [r"^vfs\.fs\.(dependent\.)?inode\[.*p(used|free)\]", r"^vfs\.fs\.inode"], "> 80%"),
    ("磁盘 IO", [r"^vfs\.dev\.", r"^io\.", r"^disk\.io"], "> 80%"),
    # Swap
    ("Swap 使用率", [r"^system\.swap", r"^swap\.usage"], "> 30%"),
    # 网络
    ("网络流入带宽", [r"^net\.if\.in(?!.*(?:dropped|errors))", r"^network\.in"], "> 80%"),
    ("网络流出带宽", [r"^net\.if\.out(?!.*(?:dropped|errors))", r"^network\.out"], "> 80%"),
    ("网络错误包", [r"^net\.if\.(in|out)\[.*(errors|dropped)\]"], "monitor"),
    ("TCP 连接数", [r"^net\.tcp\.count", r"^tcp\.connections"], "> 8000"),
    # 主机存活
    ("主机存活 ping", [r"icmpping", r"^agent\.ping", r"^system\.status"], "down"),
    # 进程
    ("进程数", [r"^proc\.num", r"^proc\.count", r"^system\.proc"], "> 500"),
    # 系统
    ("系统启动时间", [r"^system\.uptime", r"^system\.boottime", r"^system\.boot"], "uptime"),
    ("登录用户数", [r"^system\.users\.num", r"^system\.users"], "monitor"),
    # 内核
    ("内核参数", [r"^kernel\."], "monitor"),
    # 文件监控
    ("文件完整性", [r"^vfs\.file\."], "monitor"),
    # K8s
    ("K8s 集群状态", [r"^k8s\."], "monitor"),
    # Zabbix 内部
    ("Zabbix 服务状态", [r"^zabbix\["], "monitor"),
    # 中间件 (保留现有)
    ("MySQL 可用性", [r"mysql\.ping", r"mysql\.alive"], "down"),
    ("MySQL 慢查询", [r"mysql\.slowqueries"], "> 10/s"),
    ("Redis 内存", [r"redis\.memory", r"redis\.used_memory"], "> 90%"),
    ("Redis 连接数", [r"redis\.connected_clients"], "> 10000"),
    ("Nginx 5xx 错误率", [r"nginx\.status.*5xx", r"nginx\.errors"], "> 1%"),
    ("HTTP 响应时间", [r"web\.test\.perf", r"http\.response_time"], "> 2s"),
    ("Kafka 消费 Lag", [r"kafka\.consumer.*lag", r"kafka\.lag"], "> 10000"),
    ("ES 集群状态", [r"elasticsearch\.cluster\.status", r"es\.cluster"], "yellow"),
    # 服务检测
    ("SSH 登录检测", [r"ssh\.service", r"net\.tcp\.service\[ssh\]"], "down"),
    ("NTP 时钟偏移", [r"ntp\.offset", r"^system\.ntp"], "> 5s"),
    ("证书过期天数", [r"cert\.expire", r"x509\.expire"], "< 30d"),
    ("日志文件增长", [r"log\.rate", r"^vfs\.file\.grow"], "> 1G/min"),
    ("定时任务 crontab", [r"cron\.status", r"crontab\.changed"], "changed"),
]

BASELINE_THRESHOLDS: dict[str, str] = {
    cat: threshold for cat, _, threshold in ZABBIX_TEMPLATE_MAPPING
}


# ── Public helpers ─────────────────────────────────────────────────────


def _load_active_configs(db: Session) -> list[tuple[str, list[re.Pattern[str]], str]]:
    """Load enabled BaselineConfig entries from DB, compile patterns, return (category, [compiled_patterns], threshold)."""
    from app.services.baseline_config_service import get_all_active_for_mapping

    configs = get_all_active_for_mapping(db)
    result: list[tuple[str, list[re.Pattern[str]], str]] = []
    for cfg in configs:
        patterns = [re.compile(p) for p in cfg.item_key_patterns.split("\n") if p.strip()]
        result.append((cfg.metric_category, patterns, cfg.baseline_threshold))
    return result


def map_item_key_to_category(item_key: str, db: Session) -> str:
    """Return the matched metric_category for an item_key, or '未分类'."""
    for cat, patterns, _ in _load_active_configs(db):
        for pattern in patterns:
            if pattern.search(item_key):
                return cat
    return "未分类"


def get_baseline_threshold(category: str, db: Session) -> str:
    """Return the baseline threshold description for a category, or '' if unknown."""
    for cat, _, threshold in _load_active_configs(db):
        if cat == category:
            return threshold
    return ""


def get_all_categories(db: Session) -> list[str]:
    """Return all known metric category names from DB."""
    return [cat for cat, _, _ in _load_active_configs(db)]


def get_unmapped_keys(
    db: Session, site_id: str | None = None
) -> list[dict[str, object]]:
    """Query inventory_items where metric_category='未分类', grouped by item_key.

    Returns list of dicts: [{item_key, count, sample_host, site_name}]
    """
    conditions = [
        InventoryItem.metric_category == "未分类",
        InventoryItem.change_type != "removed",
    ]
    if site_id:
        conditions.append(InventoryItem.site_id == site_id)

    subq = (
        db.query(
            InventoryItem.item_key,
            func.min(InventoryItem.host).label("sample_host"),
            func.min(InventoryItem.site_id).label("site_id"),
        )
        .filter(*conditions)
        .group_by(InventoryItem.item_key)
        .subquery()
    )

    stmt = (
        db.query(
            subq.c.item_key,
            func.count(subq.c.item_key).label("cnt"),
            subq.c.sample_host,
            Site.name.label("site_name"),
        )
        .join(Site, Site.id == subq.c.site_id)
        .group_by(subq.c.item_key, subq.c.sample_host, Site.name)
        .order_by(func.count(subq.c.item_key).desc())
    )

    results: list[dict[str, object]] = []
    for row in db.execute(stmt).all():
        results.append({
            "item_key": row.item_key,
            "count": row.cnt,
            "sample_host": row.sample_host,
            "site_name": row.site_name,
        })
    return results
