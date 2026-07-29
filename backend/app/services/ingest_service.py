"""Ingest service — .spkg package parsing, validation, and import pipeline."""

import datetime
import hashlib
import io
import json
import tarfile
import tempfile
from pathlib import Path
from datetime import datetime as dt, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import desc, func
from sqlalchemy.orm import Session

from app.models.alert import Alert, AlertStatusHistory
from app.models.import_log import ImportLog
from app.models.inventory import InventoryItem
from app.models.site import Site
from app.schemas.ingest import (
    AlertImportRow,
    ImportLogListResponse,
    ImportLogResponse,
    IngestPreviewResponse,
    IngestResultResponse,
    InventoryImportRow,
    ManifestSchema,
)
from app.services.zabbix_mapping import map_item_key_to_category


# ── Parsing ───────────────────────────────────────────────────────────


def parse_spkg(
    file_bytes: bytes,
) -> tuple[ManifestSchema, list[AlertImportRow], list[InventoryImportRow]]:
    """Extract tar.gz from bytes, parse manifest, alerts.jsonl, and inventory.jsonl.

    Raises:
        ValueError: if manifest.json is missing or malformed.
        json.JSONDecodeError: if JSONL lines are invalid.
    """
    with tarfile.open(fileobj=io.BytesIO(file_bytes), mode="r:gz") as tar:
        # Extract manifest.json
        manifest_bytes: bytes | None = None
        alerts_bytes: bytes | None = None
        inventory_bytes: bytes | None = None

        for member in tar.getmembers():
            if member.name == "manifest.json":
                manifest_bytes = tar.extractfile(member).read()  # type: ignore[union-attr]
            elif member.name == "alerts.jsonl":
                alerts_bytes = tar.extractfile(member).read()  # type: ignore[union-attr]
            elif member.name == "inventory.jsonl":
                inventory_bytes = tar.extractfile(member).read()  # type: ignore[union-attr]

        if manifest_bytes is None:
            raise ValueError("manifest.json not found in package")

        manifest = ManifestSchema.model_validate(json.loads(manifest_bytes))

        # Parse alerts.jsonl
        alerts: list[AlertImportRow] = []
        if alerts_bytes:
            for line in alerts_bytes.decode("utf-8").strip().splitlines():
                if line.strip():
                    alerts.append(AlertImportRow.model_validate(json.loads(line)))

        # Parse inventory.jsonl
        inventory: list[InventoryImportRow] = []
        if inventory_bytes:
            for line in inventory_bytes.decode("utf-8").strip().splitlines():
                if line.strip():
                    inventory.append(InventoryImportRow.model_validate(json.loads(line)))

        return manifest, alerts, inventory


def _extract_file_bytes(file_bytes: bytes, filename: str) -> bytes | None:
    """Extract a single file's raw bytes from a tar.gz archive."""
    with tarfile.open(fileobj=io.BytesIO(file_bytes), mode="r:gz") as tar:
        for member in tar.getmembers():
            if member.name == filename:
                return tar.extractfile(member).read()  # type: ignore[union-attr]
    return None


# ── Validation ────────────────────────────────────────────────────────


def validate_package(
    db: Session, manifest: ManifestSchema
) -> tuple[bool, list[str], Site | None]:
    """Validate the package manifest against the database.

    Returns (is_valid, errors, site).
    """
    errors: list[str] = []

    site = db.get(Site, manifest.site_id)
    if site is None:
        errors.append(f"站点不存在: {manifest.site_id}")
        return False, errors, None

    if site.site_token != manifest.site_token:
        errors.append("Token 验证失败")

    if site.status != "active":
        errors.append(f"站点状态不是 active: {site.status}")

    return len(errors) == 0, errors, site


# ── SHA256 verification ───────────────────────────────────────────────


def verify_checksum(file_bytes: bytes, manifest: ManifestSchema) -> tuple[bool, str]:
    """Verify SHA256 checksum of alerts.jsonl against manifest.

    Returns (is_valid, error_message).
    """
    if manifest.alerts_sha256 is None:
        return True, ""  # No checksum to verify

    alerts_bytes = _extract_file_bytes(file_bytes, "alerts.jsonl")
    if alerts_bytes is None:
        return False, "alerts.jsonl not found in package"

    computed = hashlib.sha256(alerts_bytes).hexdigest()
    if computed != manifest.alerts_sha256:
        return False, f"SHA256 mismatch: expected {manifest.alerts_sha256[:8]}..., got {computed[:8]}..."

    return True, ""


# ── Sequence check ────────────────────────────────────────────────────


def check_sequence(db: Session, site: Site, bundle_seq: int) -> tuple[str, str | None]:
    """Check bundle sequence number.

    Returns (status, gap_description).
    status: "normal" | "duplicate" | "gap"
    """
    last_seq = site.last_bundle_seq

    if bundle_seq <= last_seq:
        return "duplicate", None

    if bundle_seq > last_seq + 1:
        expected = last_seq + 1
        gap_desc = f"断号: 期望 #{expected}, 实际 #{bundle_seq}"
        return "gap", gap_desc

    return "normal", None


# ── State merge for alerts (Design D5) ────────────────────────────────


def import_alerts(
    db: Session,
    site: Site,
    alerts: list[AlertImportRow],
    now: datetime.datetime,
) -> tuple[int, int, set[str]]:
    """Idempotent alert upsert with state-merge logic per Design D5.

    - alert_id format: f"{site_id}#zabbix#{source_eventid}"
    - NEVER overwrite center_acked_at, center_ack_user, center_note
    - Record every status transition in AlertStatusHistory

    Returns (imported_count, updated_count, seen_source_eventids).
    """
    imported = 0
    updated = 0
    site_id = site.id
    seen_eventids: set[str] = set()

    for row in alerts:
        alert_id = f"{site_id}#zabbix#{row.source_eventid}"
        seen_eventids.add(row.source_eventid)
        existing = db.get(Alert, alert_id)

        if existing is None:
            # New alert — insert
            alert = Alert(
                alert_id=alert_id,
                site_id=site_id,
                source_system="zabbix",
                source_eventid=row.source_eventid,
                host=row.host,
                host_ip=row.host_ip,
                item_key=row.item_key,
                severity=row.severity,
                status=row.status,
                message=row.message,
                first_seen_at=row.first_seen_at,
                last_seen_at=row.last_seen_at,
                recovered_at=row.recovered_at,
            )
            db.add(alert)

            # Record initial status in history
            db.add(
                AlertStatusHistory(
                    alert_id=alert_id,
                    old_status=None,
                    new_status=row.status,
                    changed_at=now,
                    source="site_import",
                )
            )
            imported += 1
        else:
            # Existing alert — state merge per D5
            new_status = row.status
            current_status = existing.status

            status_changed = False
            old_status = current_status
            target_status = current_status

            if new_status == current_status:
                # No status change
                pass
            elif new_status == "ok":
                # Site reports recovery
                target_status = "recovered"
                status_changed = True
            elif new_status == "ack":
                # Site acknowledged in Zabbix — accept the ack
                target_status = "ack"
                status_changed = True
            elif new_status == "problem" and current_status == "ack":
                # Don't downgrade from ack — keep center status
                target_status = current_status  # stays "ack"
                status_changed = False
            elif new_status == "problem" and current_status == "recovered":
                # Alert re-occurred after recovery
                target_status = "problem"
                status_changed = True
            else:
                # Other transition (e.g., status sent by site is something else)
                target_status = new_status
                status_changed = True

            if status_changed:
                existing.status = target_status
                if target_status == "recovered":
                    existing.recovered_at = now

                db.add(
                    AlertStatusHistory(
                        alert_id=alert_id,
                        old_status=old_status,
                        new_status=target_status,
                        changed_at=now,
                        source="site_import",
                    )
                )

            # Always update metadata (never overwrite center fields)
            existing.last_seen_at = row.last_seen_at
            existing.severity = row.severity
            existing.host = row.host
            existing.host_ip = row.host_ip
            existing.item_key = row.item_key
            if row.message is not None:
                existing.message = row.message
            # center_acked_at, center_ack_user, center_note are NEVER touched
            updated += 1

    db.flush()
    return imported, updated, seen_eventids


def auto_recover_absent_alerts(
    db: Session,
    site: Site,
    seen_eventids: set[str],
    now: datetime.datetime,
) -> int:
    """Mark problem alerts absent from this bundle as recovered.

    With the exporter always including active problems in every bundle,
    absence reliably indicates the Zabbix side no longer has the problem.
    Self-correcting: a false recovery (e.g. exporter downtime) is restored
    to 'problem' on the next successful import that re-sends the alert.
    """
    query = db.query(Alert).filter(
        Alert.site_id == site.id,
        Alert.status == "problem",
    )
    if seen_eventids:
        query = query.filter(~Alert.source_eventid.in_(seen_eventids))

    absent = query.all()
    for alert in absent:
        alert.status = "recovered"
        alert.recovered_at = now
        db.add(AlertStatusHistory(
            alert_id=alert.alert_id,
            old_status="problem",
            new_status="recovered",
            changed_at=now,
            source="auto_recover",
        ))
    return len(absent)


# ── Inventory import ──────────────────────────────────────────────────


def import_inventory(
    db: Session,
    site: Site,
    items: list[InventoryImportRow],
    now: datetime.datetime,
) -> int:
    """Upsert inventory items, computing change_type by comparing with existing.

    Lookup key: (site_id, host, item_key).

    After upsert, reconciles removed items: any existing non-removed record
    that does NOT appear in this snapshot is marked as change_type="removed".

    Returns count of items processed.
    """
    site_id = site.id
    count = 0

    # Collect all (host, item_key) pairs from this snapshot for reconciliation
    snapshot_keys: set[tuple[str, str]] = set()
    for row in items:
        snapshot_keys.add((row.host, row.item_key))

    for row in items:
        existing = (
            db.query(InventoryItem)
            .filter(
                InventoryItem.site_id == site_id,
                InventoryItem.host == row.host,
                InventoryItem.item_key == row.item_key,
            )
            .first()
        )

        # Determine item_type: mapping string types to int for the DB model
        item_type_int: int | None = None
        if row.item_type is not None:
            type_map: dict[str, int] = {
                "float": 0,
                "character": 1,
                "log": 2,
                "integer": 3,
                "text": 4,
            }
            item_type_int = type_map.get(row.item_type.lower(), 4)  # default: text→4

        thresholds_json = (
            json.dumps(row.thresholds, ensure_ascii=False)
            if row.thresholds
            else None
        )

        if existing is None:
            change_type = "new"
            metric_category = map_item_key_to_category(row.item_key, db)
            db.add(
                InventoryItem(
                    site_id=site_id,
                    host=row.host,
                    host_ip=row.host_ip,
                    item_key=row.item_key,
                    item_name=row.item_name,
                    item_type=item_type_int,
                    units=row.units,
                    last_value=row.last_value,
                    thresholds=thresholds_json,
                    metric_category=metric_category,
                    snapshot_at=now,
                    change_type=change_type,
                )
            )
        else:
            # Determine change type
            value_changed = existing.last_value != row.last_value
            status_changed = (
                existing.item_name != row.item_name
                or existing.units != row.units
                or existing.thresholds != thresholds_json
            )
            if value_changed and status_changed:
                change_type = "changed"
            elif value_changed:
                change_type = "value_changed"
            elif status_changed:
                change_type = "status_changed"
            else:
                change_type = "unchanged"

            existing.item_name = row.item_name
            existing.units = row.units
            existing.item_type = item_type_int
            existing.last_value = row.last_value
            existing.host_ip = row.host_ip
            existing.thresholds = thresholds_json
            existing.metric_category = map_item_key_to_category(row.item_key, db)
            existing.snapshot_at = now
            existing.change_type = change_type

        count += 1

    # Reconcile: mark records absent from this snapshot as "removed".
    # Only reconcile when this package actually carries an inventory snapshot
    # (items is non-empty). Packages without inventory (interval-based skip)
    # must NOT trigger reconciliation — an empty snapshot does not mean all
    # items were deleted, it means no snapshot was taken.
    if items:
        existing_non_removed = (
            db.query(InventoryItem)
            .filter(
                InventoryItem.site_id == site_id,
                InventoryItem.change_type != "removed",
            )
            .all()
        )

        for item in existing_non_removed:
            if (item.host, item.item_key) not in snapshot_keys:
                item.change_type = "removed"
                item.snapshot_at = now

    db.flush()
    return count


# ── Full ingest pipeline ──────────────────────────────────────────────


def process_ingest(
    db: Session, file_bytes: bytes, original_filename: str
) -> IngestResultResponse:
    """Full ingest pipeline: parse → validate → verify_checksum → check_sequence
    → import_alerts → import_inventory → update site → create import_log.

    Returns IngestResultResponse.
    """
    now = dt.now(timezone.utc)

    try:
        # 1. Parse
        manifest, alerts, inventory = parse_spkg(file_bytes)

        # 2. Validate
        is_valid, errors, site = validate_package(db, manifest)
        if not is_valid:
            _create_log(
                db, manifest.site_id, manifest.bundle_seq, manifest.package_type,
                len(alerts), "failed", "; ".join(errors), None, original_filename, now,
            )
            return IngestResultResponse(
                site_id=manifest.site_id,
                bundle_seq=manifest.bundle_seq,
                status="failed",
                imported_at=now,
            )

        assert site is not None

        # 3. SHA256 checksum
        checksum_ok, checksum_error = verify_checksum(file_bytes, manifest)
        if not checksum_ok:
            _create_log(
                db, site.id, manifest.bundle_seq, manifest.package_type,
                len(alerts), "failed", checksum_error, None, original_filename, now,
            )
            return IngestResultResponse(
                site_id=site.id,
                bundle_seq=manifest.bundle_seq,
                status="failed",
                imported_at=now,
            )

        # 4. Sequence check
        seq_status, gap_desc = check_sequence(db, site, manifest.bundle_seq)
        if seq_status == "duplicate":
            _create_log(
                db, site.id, manifest.bundle_seq, manifest.package_type,
                len(alerts), "duplicate", f"重复包: bundle_seq={manifest.bundle_seq} <= last={site.last_bundle_seq}",
                None, original_filename, now,
            )
            return IngestResultResponse(
                site_id=site.id,
                bundle_seq=manifest.bundle_seq,
                status="duplicate",
                imported_at=now,
            )

        # 5. Import alerts
        alerts_imported, alerts_updated, seen_eventids = import_alerts(
            db, site, alerts, now
        )

        # 5b. Auto-recover problem alerts absent from this bundle
        auto_recovered = auto_recover_absent_alerts(
            db, site, seen_eventids, now
        )

        # 6. Import inventory (if present)
        inventory_count = import_inventory(db, site, inventory, now)

        # 7. Update site
        site.last_bundle_seq = manifest.bundle_seq
        site.last_import_at = now

        # 8. Create success import_log
        _create_log(
            db, site.id, manifest.bundle_seq, manifest.package_type,
            len(alerts), "success", None, gap_desc, original_filename, now,
        )

        db.commit()

        return IngestResultResponse(
            site_id=site.id,
            bundle_seq=manifest.bundle_seq,
            status="success",
            alerts_imported=alerts_imported,
            alerts_updated=alerts_updated,
            alerts_auto_recovered=auto_recovered,
            inventory_imported=inventory_count,
            sequence_gap=gap_desc,
            imported_at=now,
        )

    except Exception as exc:
        db.rollback()
        site_id = ""
        bundle_seq = 0
        pkg_type = "alerts"
        alerts_count = 0
        try:
            manifest_raw = json.loads(
                _extract_file_bytes(file_bytes, "manifest.json") or b"{}"
            )
            site_id = manifest_raw.get("site_id", "")
            bundle_seq = manifest_raw.get("bundle_seq", 0)
            pkg_type = manifest_raw.get("package_type", "alerts")
            alerts_count = manifest_raw.get("alerts_count", 0)
        except Exception:
            pass

        _create_log(
            db, site_id, bundle_seq, pkg_type,
            alerts_count, "failed", str(exc), None, original_filename, now,
        )
        db.commit()

        return IngestResultResponse(
            site_id=site_id,
            bundle_seq=bundle_seq,
            status="failed",
            imported_at=now,
        )


def _create_log(
    db: Session,
    site_id: str,
    bundle_seq: int,
    package_type: str,
    alerts_count: int,
    status: str,
    failure_reason: str | None,
    sequence_gap: str | None,
    file_path: str,
    imported_at: datetime.datetime,
) -> None:
    """Create an ImportLog record."""
    log = ImportLog(
        site_id=site_id,
        bundle_seq=bundle_seq,
        package_type=package_type,
        alerts_count=alerts_count,
        status=status,
        failure_reason=failure_reason[:100] if failure_reason else None,
        sequence_gap=sequence_gap,
        file_path=file_path[:500] if file_path else None,
        imported_at=imported_at,
    )
    db.add(log)
    db.flush()


# ── Preview (dry-run validation) ──────────────────────────────────────


def preview_package(
    db: Session, file_bytes: bytes
) -> IngestPreviewResponse:
    """Parse and validate a .spkg package without writing to the database.

    Only reads the site record for token validation.
    """
    errors: list[str] = []

    try:
        manifest, alerts, inventory = parse_spkg(file_bytes)
    except Exception as exc:
        return IngestPreviewResponse(
            site_id="",
            site_name="",
            bundle_seq=0,
            alerts_count=0,
            package_type="unknown",
            cursor_range={"first_eventid": "", "last_eventid": ""},  # type: ignore[arg-type]
            validation_status="invalid",
            validation_errors=[f"解析失败: {exc}"],
        )

    # Validate
    is_valid, validate_errors, site = validate_package(db, manifest)
    errors.extend(validate_errors)

    # SHA256
    checksum_ok, checksum_error = verify_checksum(file_bytes, manifest)
    if not checksum_ok:
        errors.append(checksum_error)

    # Sequence check
    preview_sequence_gap: str | None = None
    if site is not None:
        seq_status, gap_desc = check_sequence(db, site, manifest.bundle_seq)
        if seq_status == "duplicate":
            errors.append(f"重复包 (bundle_seq={manifest.bundle_seq} <= {site.last_bundle_seq})")
        elif seq_status == "gap":
            preview_sequence_gap = gap_desc or "序列断号"

    return IngestPreviewResponse(
        site_id=manifest.site_id,
        site_name=site.name if site else "",
        bundle_seq=manifest.bundle_seq,
        alerts_count=len(alerts) or manifest.alerts_count,
        inventory_count=len(inventory) or manifest.inventory_count,
        package_type=manifest.package_type,
        cursor_range=manifest.cursor_range,
        validation_status="valid" if len(errors) == 0 else "invalid",
        validation_errors=errors,
        sequence_gap=preview_sequence_gap,
    )


# ── Import log listing ────────────────────────────────────────────────


def list_import_logs(
    db: Session,
    site_id: str | None = None,
    status: str | None = None,
    skip: int = 0,
    limit: int = 20,
) -> tuple[list[ImportLog], int]:
    """List import logs with optional filters and pagination.

    Returns (items, total).
    """
    query = db.query(ImportLog)

    if site_id:
        query = query.filter(ImportLog.site_id == site_id)
    if status:
        query = query.filter(ImportLog.status == status)

    total = query.count()
    items = (
        query.order_by(desc(ImportLog.imported_at))
        .offset(skip)
        .limit(limit)
        .all()
    )
    return items, total


def get_import_log(db: Session, log_id: int) -> ImportLog | None:
    """Get a single import log by id."""
    return db.get(ImportLog, log_id)
