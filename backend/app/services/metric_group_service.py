"""Metric group service — CRUD operations, seed default groups, and group lookup."""

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.baseline_config import BaselineConfig
from app.models.metric_group import MetricGroup
from app.schemas.metric_group import MetricGroupCreate, MetricGroupUpdate, MetricGroupReorderItem

DEFAULT_GROUPS: list[dict] = [
    {"name": "host_resource", "display_name": "主机资源", "description": "CPU、内存、磁盘、Swap 等主机资源指标", "sort_order": 0, "is_enabled": True, "color": "cyan"},
    {"name": "network", "display_name": "网络通信", "description": "网络带宽、错误包、连接数等网络指标", "sort_order": 1, "is_enabled": True, "color": "blue"},
    {"name": "middleware", "display_name": "中间件", "description": "Redis、MySQL、Nginx 等中间件服务指标", "sort_order": 2, "is_enabled": True, "color": "violet"},
    {"name": "container", "display_name": "容器与编排", "description": "K8s、Docker 等容器平台指标", "sort_order": 3, "is_enabled": True, "color": "orange"},
    {"name": "system", "display_name": "系统状态", "description": "Zabbix 服务、系统运行时间等系统级指标", "sort_order": 4, "is_enabled": True, "color": "emerald"},
]

# Mapping from ZABBIX_TEMPLATE_MAPPING metric_category → group name
CATEGORY_TO_GROUP: dict[str, str] = {
    # host_resource
    "CPU 使用率": "host_resource",
    "CPU 负载": "host_resource",
    "CPU 上下文切换": "host_resource",
    "内存使用率": "host_resource",
    "Swap 使用率": "host_resource",
    "磁盘使用率": "host_resource",
    "磁盘 inode 使用率": "host_resource",
    "磁盘 IO": "host_resource",
    "文件完整性": "host_resource",
    # network
    "网络流入带宽": "network",
    "网络流出带宽": "network",
    "网络错误包": "network",
    "TCP 连接数": "network",
    # middleware
    "Redis 内存": "middleware",
    "Redis 连接数": "middleware",
    "MySQL 可用性": "middleware",
    "MySQL 慢查询": "middleware",
    "Nginx 5xx 错误率": "middleware",
    # container
    "K8s 集群状态": "container",
    # system
    "Zabbix 服务状态": "system",
    "系统启动时间": "system",
    "进程数": "system",
}


def _count_categories_in_group(db: Session, group_id: int) -> int:
    """Count how many BaselineConfig rows reference this group."""
    return (
        db.query(func.count(BaselineConfig.id))
        .filter(BaselineConfig.group_id == group_id)
        .scalar()
        or 0
    )


def list_metric_groups(db: Session) -> list[MetricGroup]:
    """Return all metric groups ordered by sort_order."""
    return db.query(MetricGroup).order_by(MetricGroup.sort_order).all()


def get_metric_group(db: Session, group_id: int) -> MetricGroup | None:
    return db.get(MetricGroup, group_id)


def create_metric_group(db: Session, data: MetricGroupCreate) -> MetricGroup:
    max_order = (
        db.query(func.coalesce(func.max(MetricGroup.sort_order), -1)).scalar() or -1
    )
    group = MetricGroup(
        name=data.name,
        display_name=data.display_name,
        description=data.description,
        sort_order=data.sort_order if data.sort_order != 0 else max_order + 1,
        is_enabled=data.is_enabled,
        color=data.color,
    )
    db.add(group)
    db.commit()
    db.refresh(group)
    return group


def update_metric_group(db: Session, group_id: int, data: MetricGroupUpdate) -> MetricGroup | None:
    group = db.get(MetricGroup, group_id)
    if group is None:
        return None
    update_data = data.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(group, field, value)
    db.commit()
    db.refresh(group)
    return group


def delete_metric_group(db: Session, group_id: int) -> bool:
    group = db.get(MetricGroup, group_id)
    if group is None:
        return False
    # Clear group_id on associated BaselineConfigs
    db.query(BaselineConfig).filter(BaselineConfig.group_id == group_id).update(
        {BaselineConfig.group_id: None}
    )
    db.delete(group)
    db.commit()
    return True


def reorder_metric_groups(db: Session, items: list[MetricGroupReorderItem]) -> list[MetricGroup]:
    groups: list[MetricGroup] = []
    for item in items:
        group = db.get(MetricGroup, item.id)
        if group is not None:
            group.sort_order = item.sort_order
            groups.append(group)
    db.commit()
    # Re-fetch for consistent ordering
    return db.query(MetricGroup).order_by(MetricGroup.sort_order).all()


def seed_default_groups(db: Session, force: bool = False) -> dict[str, MetricGroup]:
    """Insert 5 default metric groups. If force=True, delete existing first.

    Returns a dict mapping group name → MetricGroup object.
    """
    if force:
        db.query(BaselineConfig).update({BaselineConfig.group_id: None})
        db.query(MetricGroup).delete()
        db.flush()

    existing = db.query(MetricGroup).count()
    if existing > 0 and not force:
        name_to_group: dict[str, MetricGroup] = {}
        for group in db.query(MetricGroup).all():
            name_to_group[group.name] = group
        return name_to_group

    name_to_group: dict[str, MetricGroup] = {}
    for data in DEFAULT_GROUPS:
        group = MetricGroup(**data)
        db.add(group)
        db.flush()
        name_to_group[group.name] = group

    db.commit()
    return name_to_group
