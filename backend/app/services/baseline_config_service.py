import uuid

from sqlalchemy.orm import Session

from app.models.baseline_config import BaselineConfig
from app.schemas.baseline_config import BaselineConfigCreate, BaselineConfigUpdate
from app.services.zabbix_mapping import ZABBIX_TEMPLATE_MAPPING


def list_configs(
    db: Session, skip: int = 0, limit: int = 100, enabled_only: bool = False
) -> tuple[list[BaselineConfig], int]:
    query = db.query(BaselineConfig)
    if enabled_only:
        query = query.filter(BaselineConfig.is_enabled == True)
    total = query.count()
    items = query.order_by(BaselineConfig.sort_order).offset(skip).limit(limit).all()
    return items, total


def get_config(db: Session, config_id: str) -> BaselineConfig | None:
    return db.get(BaselineConfig, config_id)


def get_config_by_category(db: Session, category: str) -> BaselineConfig | None:
    return db.query(BaselineConfig).filter(BaselineConfig.metric_category == category).first()


def create_config(db: Session, data: BaselineConfigCreate) -> BaselineConfig:
    existing = get_config_by_category(db, data.metric_category)
    if existing is not None:
        raise ValueError(f"metric_category '{data.metric_category}' already exists")
    config = BaselineConfig(
        id=uuid.uuid4().hex,
        metric_category=data.metric_category,
        item_key_patterns=data.item_key_patterns,
        baseline_threshold=data.baseline_threshold,
        is_enabled=data.is_enabled,
        sort_order=data.sort_order,
        description=data.description,
    )
    db.add(config)
    db.commit()
    db.refresh(config)
    return config


def update_config(
    db: Session, config_id: str, data: BaselineConfigUpdate
) -> BaselineConfig | None:
    config = db.get(BaselineConfig, config_id)
    if config is None:
        return None

    update_data = data.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(config, field, value)

    db.commit()
    db.refresh(config)
    return config


def delete_config(db: Session, config_id: str) -> bool:
    config = db.get(BaselineConfig, config_id)
    if config is None:
        return False
    db.delete(config)
    db.commit()
    return True


def get_all_active_for_mapping(db: Session) -> list[BaselineConfig]:
    return (
        db.query(BaselineConfig)
        .filter(BaselineConfig.is_enabled == True)
        .order_by(BaselineConfig.sort_order)
        .all()
    )


def seed_default_configs(db: Session) -> int:
    existing = db.query(BaselineConfig).count()
    if existing > 0:
        return 0

    count = 0
    for idx, (category, patterns, threshold) in enumerate(ZABBIX_TEMPLATE_MAPPING):
        config = BaselineConfig(
            id=uuid.uuid4().hex,
            metric_category=category,
            item_key_patterns="\n".join(patterns),
            baseline_threshold=threshold,
            is_enabled=True,
            sort_order=idx,
        )
        db.add(config)
        count += 1

    db.commit()
    return count


def reset_to_defaults(db: Session) -> dict[str, int]:
    deleted = db.query(BaselineConfig).delete()
    db.flush()

    count = 0
    for idx, (category, patterns, threshold) in enumerate(ZABBIX_TEMPLATE_MAPPING):
        config = BaselineConfig(
            id=uuid.uuid4().hex,
            metric_category=category,
            item_key_patterns="\n".join(patterns),
            baseline_threshold=threshold,
            is_enabled=True,
            sort_order=idx,
        )
        db.add(config)
        count += 1

    db.commit()
    return {"seeded": count, "deleted": deleted}
