from datetime import datetime, timezone
from typing import Annotated
from zoneinfo import ZoneInfo

from pydantic import PlainSerializer

_CST = ZoneInfo("Asia/Shanghai")


def _to_cst_iso(value: object) -> str:
    if not isinstance(value, datetime):
        return str(value)
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(_CST).isoformat()


DatetimeCST = Annotated[datetime, PlainSerializer(_to_cst_iso)]
