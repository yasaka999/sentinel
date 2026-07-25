"""Helper to build test .spkg packages for ingest testing."""

import hashlib
import io
import json
import tarfile
from datetime import datetime, timezone


def build_spkg(
    site_id: str,
    site_token: str,
    bundle_seq: int,
    alerts: list[dict],
    inventory: list[dict] | None = None,
    last_eventid: str = "0",
    corrupt_sha: bool = False,
    wrong_token: bool = False,
    omit_manifest: bool = False,
    corrupt_tar: bool = False,
) -> io.BytesIO:
    """Build a .spkg package (tar.gz) for testing ingest pipeline.

    Args:
        site_id: The site's UUID-like id
        site_token: The site's 32-char hex token
        bundle_seq: Bundle sequence number
        alerts: List of alert dicts for alerts.jsonl
        inventory: Optional list of inventory dicts for inventory.jsonl
        last_eventid: Last event ID used in cursor_range
        corrupt_sha: If True, put wrong SHA256 in manifest (all zeros)
        wrong_token: If True, put wrong token in manifest
        omit_manifest: If True, don't include manifest.json at all
        corrupt_tar: If True, return garbage bytes instead of valid tar.gz

    Returns:
        BytesIO containing the tar.gz package
    """
    if corrupt_tar:
        buf = io.BytesIO(b"This is not a valid tar.gz file!")
        buf.seek(0)
        return buf

    # Build alerts.jsonl content
    alerts_jsonl = "\n".join(json.dumps(a) for a in alerts) if alerts else ""
    alerts_sha = hashlib.sha256(alerts_jsonl.encode()).hexdigest()

    # Build inventory.jsonl content
    inventory_jsonl = ""
    inventory_sha = None
    if inventory:
        inventory_jsonl = "\n".join(json.dumps(i) for i in inventory)
        inventory_sha = hashlib.sha256(inventory_jsonl.encode()).hexdigest()

    # Build manifest
    manifest = {
        "format_version": "1.0.0",
        "package_type": "alerts",
        "site_id": site_id,
        "site_token": "x" * 32 if wrong_token else site_token,
        "bundle_seq": bundle_seq,
        "cursor_range": {
            "last_eventid": str(last_eventid),
            "first_eventid": "0",
        },
        "alerts_count": len(alerts),
        "alerts_sha256": "0" * 64 if corrupt_sha else alerts_sha,
        "inventory_sha256": inventory_sha,
        "inventory_count": len(inventory) if inventory else 0,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "exporter_version": "1.0.0",
    }

    # Build meta.json
    meta = {
        "site_id": site_id,
        "zabbix_version": "6.0.15",
        "host_count": len(set(a.get("host", "") for a in alerts)),
        "exported_at": datetime.now(timezone.utc).isoformat(),
    }

    # Pack into tar.gz
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        if not omit_manifest:
            data = json.dumps(manifest, indent=2).encode("utf-8")
            info = tarfile.TarInfo(name="manifest.json")
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))

        for name, content in [
            ("alerts.jsonl", alerts_jsonl),
            ("meta.json", json.dumps(meta, indent=2)),
        ]:
            data = content.encode("utf-8")
            info = tarfile.TarInfo(name=name)
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))

        if inventory:
            data = inventory_jsonl.encode("utf-8")
            info = tarfile.TarInfo(name="inventory.jsonl")
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))

    buf.seek(0)
    return buf
