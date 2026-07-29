#!/usr/bin/env python3
"""
Sentinel Exporter - Zabbix data export tool for isolated networks.

Pulls alerts and inventory from Zabbix JSON-RPC API, packages them into
.spkg (tar.gz) archives for offline transport to the Sentinel hub.

Requirements: Python 3.8+ with zero external dependencies (stdlib only).
"""

import argparse
import configparser
import hashlib
import json
import logging
import os
import ssl
import sys
import tarfile
import time
import urllib.request
import urllib.error
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path

VERSION = "1.0.0"
FORMAT_VERSION = "1.0"

# ─── Severity mapping: Zabbix priority → Sentinel severity ────────────────
ZABBIX_SEVERITY_MAP = {
    0: "information",
    1: "information",
    2: "warning",
    3: "average",
    4: "high",
    5: "disaster",
}

# ─── Status mapping: Zabbix problem status → Sentinel status ──────────────
# Event source=0 value=1 → "problem", value=0 → "recovered"
# Also check r_eventid on problem objects

log = logging.getLogger("sentinel-exporter")


# ═══════════════════════════════════════════════════════════════════════════
# ZabbixClient
# ═══════════════════════════════════════════════════════════════════════════

class ZabbixClient:
    """Zabbix JSON-RPC 2.0 API client using only Python stdlib (urllib).

    Supports both API token auth (Zabbix 5.4+) and user/password auth.
    """

    def __init__(self, url, user=None, password=None, api_token=None,
                 verify_ssl=True, timeout=30, max_retries=3):
        if not url:
            raise ValueError("Zabbix URL is required")
        self.url = url.rstrip("/")
        self.user = user
        self.password = password
        self.api_token = api_token
        self.timeout = timeout
        self.max_retries = max_retries
        self.auth_token = None
        self.rpc_id = 0

        # Build SSL context
        if verify_ssl:
            self.ssl_context = ssl.create_default_context()
        else:
            self.ssl_context = ssl._create_unverified_context()

    def _next_id(self):
        """Increment and return the next JSON-RPC request id."""
        self.rpc_id += 1
        return self.rpc_id

    def _call(self, method, params=None):
        """Make a JSON-RPC 2.0 call to the Zabbix API.

        Retries on network errors up to max_retries with exponential backoff.
        Returns the 'result' field from the JSON-RPC response.
        Raises ZabbixAPIError on API-level errors.
        """
        payload = {
            "jsonrpc": "2.0",
            "method": method,
            "params": params or {},
            "id": self._next_id(),
        }
        if self.auth_token:
            payload["auth"] = self.auth_token

        data = json.dumps(payload).encode("utf-8")
        headers = {
            "Content-Type": "application/json-rpc",
            "Accept": "application/json",
        }

        last_error = None
        for attempt in range(1, self.max_retries + 1):
            try:
                req = urllib.request.Request(
                    self.url, data=data, headers=headers, method="POST"
                )
                with urllib.request.urlopen(req, timeout=self.timeout,
                                            context=self.ssl_context) as resp:
                    body = resp.read().decode("utf-8")
                    result = json.loads(body)

                if "error" in result:
                    err = result["error"]
                    msg = err.get("message", str(err))
                    code = err.get("code", -1)
                    raise ZabbixAPIError(code, msg, method)

                return result.get("result")
            except urllib.error.URLError as e:
                last_error = e
                if attempt < self.max_retries:
                    backoff = 5 * (2 ** (attempt - 1))
                    log.warning("Network error on attempt %d/%d: %s. "
                                "Retrying in %ds...",
                                attempt, self.max_retries, e, backoff)
                    time.sleep(backoff)
                continue
            except (json.JSONDecodeError, UnicodeDecodeError) as e:
                raise ZabbixConnectionError(
                    f"Invalid JSON response from Zabbix API: {e}"
                )

        raise ZabbixConnectionError(
            f"Zabbix API unreachable after {self.max_retries} attempts: "
            f"{last_error}"
        )

    def get_version(self):
        """Retrieve the Zabbix server version string."""
        result = self._call("apiinfo.version")
        return result

    def login(self):
        """Authenticate with the Zabbix API.

        If api_token is provided (Zabbix 5.4+), use it directly.
        Otherwise use user/password to obtain a session token.

        Auto-detects Zabbix version to use the correct user.login parameter:
        - Zabbix 5.4+ uses "username"
        - Zabbix 5.0 and earlier (3.x, 4.x) use "user"
        """
        if self.api_token:
            self.auth_token = self.api_token
            # Validate the token by making a version call
            try:
                self.get_version()
            except ZabbixAPIError:
                self.auth_token = None
                raise ZabbixAuthError("API token is invalid or expired")
            log.info("Authenticated with API token")
        elif self.user:
            try:
                # Detect Zabbix version to use correct login parameter
                try:
                    version_str = self.get_version()
                    major = int(version_str.split(".", 1)[0])
                    if major >= 6:
                        login_param = "username"
                    elif major == 5:
                        # Zabbix 5.0 uses "user", 5.4 uses "username"
                        minor = int(version_str.split(".", 2)[1]) if "." in version_str else 0
                        login_param = "username" if minor >= 4 else "user"
                    else:
                        login_param = "user"
                    log.debug("Zabbix version %s, using login param '%s'",
                              version_str, login_param)
                except Exception:
                    # If version detection fails, try "username" first
                    # (Zabbix 5.4+ is most common in modern deployments)
                    login_param = "username"

                result = self._call("user.login", {
                    login_param: self.user,
                    "password": self.password or "",
                })
                self.auth_token = result
                log.info("Authenticated as user '%s'", self.user)
            except ZabbixAPIError as e:
                raise ZabbixAuthError(
                    f"Login failed for user '{self.user}': {e}"
                )
        else:
            raise ZabbixAuthError(
                "No authentication configured. Provide api_token or user/password."
            )

    def _get_problems_page(self, since_eventid=None, offset=0):
        """Fetch one page of problems from the Zabbix API.

        Uses recent=false to include BOTH unresolved problems AND recently
        recovered problems (those with r_eventid > 0). This is critical:
        if we only fetched unresolved problems (recent=true), a problem
        that recovers between two exports would never be re-exported with
        its recovery status, and the central hub would leave that alert
        stuck in "problem" state forever.

        Recovery detection relies on r_eventid/r_clock fields populated by
        Zabbix when a problem is resolved. _status_from_problem() maps
        r_eventid > 0 → "recovered".

        Ref: Zabbix problem.get "recent" parameter
             true  → only unresolved problems (default)
             false → all problems including recovered ones
        """
        params = {
            "output": "extend",
            "selectAcknowledges": "extend",
            "selectTags": "extend",
            "recent": False,
            "sortfield": ["eventid"],
            "sortorder": "ASC",
            "limit": 1000,
            "offset": offset,
        }

        return self._call("problem.get", params)

    def get_problems(self, since_eventid=None, last_r_clock=0):
        """Fetch problems, filtered to only NEW or NEWLY-RECOVERED ones.

        With recent=false we receive both unresolved problems and recently
        recovered ones. To avoid re-exporting the same recovered problem
        every cycle, we filter client-side using two cursors:

          - since_eventid: only keep problems with eventid >= since_eventid
            (captures newly created problems)
          - last_r_clock: only keep RECOVERED problems whose r_clock >
            last_r_clock (captures problems that recovered since last
            export). Unresolved problems (r_clock == 0) always pass.

        Args:
            since_eventid: minimum eventid to include (str/int).
            last_r_clock: minimum recovery timestamp to include (int epoch
                seconds). Problems recovered at or before this time are
                skipped. 0 means include all recoveries.

        Returns a list of problem dicts from the Zabbix API.
        """
        all_problems = []
        offset = 0
        while True:
            page = self._get_problems_page(since_eventid, offset)
            if not page:
                break
            all_problems.extend(page)
            if len(page) < 1000:
                break
            offset += 1000
            log.debug("Fetched %d problems (offset %d)", len(all_problems), offset)

        # Client-side filter: active problems always pass, recovered ones
        # are deduplicated by last_r_clock. The since_eventid cursor is no
        # longer used for filtering — it prevented recoveries of older
        # alerts from being exported when a newer alert had advanced the
        # cursor past the older alert's eventid. Active problems (r_clock
        # == 0) are always included so the center can detect recovery by
        # absence (an active problem missing from a bundle = recovered).
        if all_problems:
            filtered = []
            for p in all_problems:
                r_clock = int(p.get("r_clock", 0))

                if r_clock > 0 and r_clock <= last_r_clock:
                    continue

                filtered.append(p)
            all_problems = filtered

        log.debug("Total problems after filtering: %d", len(all_problems))

        # Zabbix 3.x: problem.get returns events, not problems — same trigger
        # can produce multiple events. Deduplicate by objectid (trigger ID),
        # keeping only the latest event (highest eventid) per trigger.
        if self.zabbix_version and all_problems:
            try:
                major = int(self.zabbix_version.split(".", 1)[0])
            except (ValueError, IndexError):
                major = 99
            if major < 4:
                seen = {}
                for p in all_problems:
                    oid = p.get("objectid", "")
                    eid = int(p.get("eventid", "0"))
                    if oid not in seen or eid > seen[oid][0]:
                        seen[oid] = (eid, p)
                before = len(all_problems)
                all_problems = [v[1] for v in seen.values()]
                if len(all_problems) != before:
                    log.info("Zabbix 3.x dedup: %d → %d (removed %d duplicate trigger events)",
                             before, len(all_problems), before - len(all_problems))

                # Zabbix 3.x: problem.get does not track recovery (r_eventid/r_clock always 0).
                # A disabled trigger or unmonitored host should not produce active alerts.
                # Use trigger.get(monitored:true, filter:{value:1}) to get the set of
                # active monitored triggers, then mark problems whose trigger is not
                # in that set as recovered.
                mt_resp = self._call("trigger.get", {
                    "output": ["triggerid"],
                    "monitored": True,
                    "filter": {"value": 1},
                    "limit": 10000,
                })
                monitored_trigger_ids = set(str(t["triggerid"]) for t in mt_resp)

                prob_count = 0
                rec_count = 0
                for p in all_problems:
                    oid = p.get("objectid", "")
                    if str(oid) in monitored_trigger_ids:
                        prob_count += 1
                    else:
                        p["r_eventid"] = "1"
                        p["r_clock"] = p.get("clock", "0")
                        rec_count += 1
                log.info("Zabbix 3.x trigger value check: %d active, %d recovered (patched from trigger value)",
                         prob_count, rec_count)

        return all_problems

    def get_hosts(self):
        """Fetch all monitored hosts with interfaces and groups."""
        return self._call("host.get", {
            "output": ["hostid", "host", "name", "status"],
            "selectInterfaces": ["ip", "type"],
            "selectGroups": ["name"],
            "monitored_hosts": 1,
        })

    def get_items(self, hostids=None):
        """Fetch all monitored items, optionally filtered by hostids.

        Zabbix 6.4 item.get ignores the offset parameter, so we paginate
        by hostid batches instead. Each host's items fit in one page.

        Returns a list of item dicts.
        """
        base_params = {
            "output": [
                "itemid", "hostid", "key_", "name",
                "type", "value_type", "units", "lastvalue",
            ],
            "monitored": True,
            "filter": {"status": 0},
        }

        all_items = []

        if hostids:
            host_batches = [hostids]
        else:
            hosts = self.get_hosts() or []
            host_batches = [
                [str(h["hostid"]) for h in hosts[i:i + 50]]
                for i in range(0, len(hosts), 50)
            ]
            if not host_batches:
                host_batches = [[]]

        for batch in host_batches:
            p = dict(base_params, limit=10000)
            if batch:
                p["hostids"] = batch
            page = self._call("item.get", p)
            if page:
                all_items.extend(page)

        log.debug("Fetched %d items", len(all_items))
        return all_items

    def get_triggers(self, triggerids=None):
        """Fetch active, enabled triggers with their items and hosts.

        If triggerids is provided, filter to those specific triggers.
        Zabbix 6.4 trigger.get ignores offset, so we paginate by hostid
        batches when no triggerids filter is given.

        Returns a list of trigger dicts.
        """
        base_params = {
            "output": "extend",
            "selectItems": ["itemid", "key_", "name", "lastvalue",
                             "value_type", "units"],
            "selectHosts": ["hostid", "host", "name"],
            "monitored": True,
            "active": True,
        }

        all_triggers = []
        seen_ids = set()

        if triggerids:
            for i in range(0, len(triggerids), 500):
                chunk = triggerids[i:i + 500]
                # When fetching by specific trigger IDs (alert path), do NOT
                # filter by monitored/active — problems may reference triggers
                # that are disabled or belong to unmonitored hosts.
                p = {
                    "output": "extend",
                    "selectItems": ["itemid", "key_", "name", "lastvalue",
                                     "value_type", "units"],
                    "selectHosts": ["hostid", "host", "name"],
                    "triggerids": chunk,
                    "limit": 10000,
                }
                page = self._call("trigger.get", p)
                for t in (page or []):
                    tid = str(t.get("triggerid", ""))
                    if tid not in seen_ids:
                        seen_ids.add(tid)
                        all_triggers.append(t)
        else:
            hosts = self.get_hosts() or []
            host_batches = [
                [str(h["hostid"]) for h in hosts[i:i + 50]]
                for i in range(0, len(hosts), 50)
            ]
            for batch in host_batches:
                p = dict(base_params, hostids=batch, limit=10000)
                page = self._call("trigger.get", p)
                for t in (page or []):
                    tid = str(t.get("triggerid", ""))
                    if tid not in seen_ids:
                        seen_ids.add(tid)
                        all_triggers.append(t)

        log.debug("Fetched %d triggers", len(all_triggers))
        return all_triggers

    def get_events(self, eventids, select_acknowledges=True):
        """Fetch events by IDs (for recovery event lookup)."""
        params = {
            "output": "extend",
            "eventids": eventids,
        }
        if select_acknowledges:
            params["select_acknowledges"] = "extend"
        return self._call("event.get", params) or []

    def logout(self):
        """Logout from Zabbix API (for user/password auth)."""
        if self.auth_token and not self.api_token:
            try:
                self._call("user.logout")
            except Exception:
                pass
            self.auth_token = None


# ═══════════════════════════════════════════════════════════════════════════
# CursorManager
# ═══════════════════════════════════════════════════════════════════════════

class CursorManager:
    """Manages the cursor.json file for incremental export.

    Tracks the last exported eventid, bundle sequence number,
    and the timestamp of the last inventory export.
    """

    DEFAULT_CURSOR = {
        "last_eventid": "0",
        "bundle_seq": 0,
        "last_inventory_export": None,
        "inventory_count": 0,
        "last_r_clock": 0,
    }

    def __init__(self, cursor_file):
        self.cursor_file = Path(cursor_file)

    def load(self):
        """Load cursor data from disk.

        Returns the cursor dict. If the file is missing or corrupt,
        returns a default (fresh) cursor and logs a warning.
        """
        if not self.cursor_file.exists():
            log.warning("Cursor file not found at %s. Starting fresh.",
                        self.cursor_file)
            return dict(self.DEFAULT_CURSOR)

        try:
            with open(self.cursor_file, "r", encoding="utf-8") as f:
                cursor = json.load(f)
        except (json.JSONDecodeError, OSError) as e:
            log.warning("Cursor file %s is corrupt: %s. "
                        "Backing up and starting fresh.", self.cursor_file, e)
            self._backup_corrupt()
            return dict(self.DEFAULT_CURSOR)

        # Merge with defaults for forward compatibility
        defaulted = dict(self.DEFAULT_CURSOR)
        defaulted.update(cursor)
        return defaulted

    def _backup_corrupt(self):
        """Rename a corrupt cursor file to .bak.timestamp."""
        try:
            ts = datetime.now().strftime("%Y%m%d%H%M%S")
            backup = self.cursor_file.with_suffix(f".bak.{ts}")
            self.cursor_file.rename(backup)
            log.info("Corrupt cursor backed up to %s", backup)
        except OSError:
            log.warning("Could not backup corrupt cursor file")

    def save(self, cursor_data):
        """Write cursor data to disk atomically."""
        self.cursor_file.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.cursor_file.with_suffix(".tmp")
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(cursor_data, f, indent=2, ensure_ascii=False)
        tmp.replace(self.cursor_file)
        log.debug("Cursor saved to %s", self.cursor_file)

    def update(self, last_eventid, bundle_seq, last_inventory_export=None,
               last_r_clock=None):
        """Convenience: load, update, and save cursor."""
        cursor = self.load()
        cursor["last_eventid"] = str(last_eventid)
        cursor["bundle_seq"] = bundle_seq
        if last_inventory_export is not None:
            cursor["last_inventory_export"] = last_inventory_export
        if last_r_clock is not None:
            cursor["last_r_clock"] = int(last_r_clock)
        self.save(cursor)
        return cursor


# ═══════════════════════════════════════════════════════════════════════════
# SpkgBuilder
# ═══════════════════════════════════════════════════════════════════════════

class SpkgBuilder:
    """Builds .spkg (tar.gz) packages for offline transport to Sentinel hub.

    Package structure:
        {site_id}_{bundle_seq}_{timestamp}.spkg (tar.gz)
        ├── manifest.json
        ├── alerts.jsonl
        ├── meta.json
        └── inventory.jsonl  (optional)
    """

    def __init__(self, site_id, site_token, output_dir):
        self.site_id = site_id
        self.site_token = site_token
        self.output_dir = Path(output_dir)

    def build(self, alerts, inventory, cursor_data, bundle_seq,
              include_inventory=False, zabbix_version=None,
              host_count=0):
        """Build and save a .spkg file.

        Args:
            alerts: list of alert dicts for alerts.jsonl
            inventory: list of inventory item dicts for inventory.jsonl
            cursor_data: the current cursor dict (for cursor_range)
            bundle_seq: this bundle's sequence number
            include_inventory: whether to include inventory.jsonl
            zabbix_version: Zabbix server version string
            host_count: number of monitored hosts

        Returns:
            Path to the generated .spkg file.
        """
        self.output_dir.mkdir(parents=True, exist_ok=True)

        generated_at = datetime.now(timezone.utc).strftime(
            "%Y-%m-%dT%H:%M:%SZ"
        )
        package_type = "both" if include_inventory else "alerts"

        # --- alerts.jsonl ---
        alerts_jsonl = "\n".join(
            json.dumps(a, ensure_ascii=False) for a in alerts
        )
        if alerts_jsonl:
            alerts_jsonl += "\n"
        alerts_content = alerts_jsonl.encode("utf-8")
        alerts_sha256 = hashlib.sha256(alerts_content).hexdigest()

        # --- inventory.jsonl (optional) ---
        inventory_sha256 = None
        inventory_content = None
        if include_inventory and inventory:
            inventory_lines = "\n".join(
                json.dumps(i, ensure_ascii=False) for i in inventory
            )
            if inventory_lines:
                inventory_lines += "\n"
            inventory_content = inventory_lines.encode("utf-8")
            inventory_sha256 = hashlib.sha256(inventory_content).hexdigest()
        elif include_inventory:
            # Empty inventory
            inventory_content = b""
            inventory_sha256 = hashlib.sha256(inventory_content).hexdigest()

        # --- meta.json ---
        meta = {
            "site_id": self.site_id,
            "zabbix_version": zabbix_version or "unknown",
            "host_count": host_count,
            "exported_at": generated_at,
        }
        meta_content = json.dumps(meta, indent=2, ensure_ascii=False).encode("utf-8")

        # --- manifest.json ---
        first_eventid = cursor_data.get("last_eventid", "0")
        alert_eventids = [
            a.get("source_eventid", "0") for a in alerts
            if a.get("source_eventid")
        ]
        last_eventid = (
            str(max(int(e) for e in alert_eventids))
            if alert_eventids
            else first_eventid
        )

        manifest = {
            "format_version": FORMAT_VERSION,
            "package_type": package_type,
            "site_id": self.site_id,
            "site_token": self.site_token,
            "bundle_seq": bundle_seq,
            "cursor_range": {
                "first_eventid": str(first_eventid),
                "last_eventid": str(last_eventid),
            },
            "alert_count": len(alerts),
            "alerts_sha256": alerts_sha256,
            "generated_at": generated_at,
            "exporter_version": VERSION,
        }
        if include_inventory:
            manifest["inventory_count"] = len(inventory) if inventory else 0
            manifest["inventory_sha256"] = inventory_sha256
        else:
            manifest["inventory_count"] = 0

        manifest_content = json.dumps(manifest, indent=2,
                                       ensure_ascii=False).encode("utf-8")

        # --- Pack into tar.gz ---
        ts = datetime.now().strftime("%Y%m%d_%H%M%S")
        filename = f"{self.site_id}_{bundle_seq:06d}_{ts}.spkg"
        filepath = self.output_dir / filename

        with tarfile.open(filepath, "w:gz") as tar:
            for name, content in [
                ("manifest.json", manifest_content),
                ("alerts.jsonl", alerts_content),
                ("meta.json", meta_content),
            ]:
                info = tarfile.TarInfo(name=name)
                info.size = len(content)
                tar.addfile(info, BytesIO(content))

            if include_inventory and inventory_content is not None:
                info = tarfile.TarInfo(name="inventory.jsonl")
                info.size = len(inventory_content)
                tar.addfile(info, BytesIO(inventory_content))

        log.info("Package created: %s (%d alerts%s)",
                 filepath, len(alerts),
                 f", {len(inventory) if inventory else 0} inventory items"
                 if include_inventory else "")
        return filepath


# ═══════════════════════════════════════════════════════════════════════════
# SentinelExporter
# ═══════════════════════════════════════════════════════════════════════════

class SentinelExporter:
    """Main exporter orchestrator.

    Coordinates config loading, Zabbix API interaction, data transformation,
    package building, and cursor management.
    """

    def __init__(self, config_path):
        self.config_path = Path(config_path)
        self.config = self._load_config()
        self.zabbix_url = None
        self.zabbix_version = None
        self.host_count = 0

    def _load_config(self):
        """Load configuration from INI file.

        Returns a configparser.ConfigParser instance.
        Raises ConfigError if the file is missing or invalid.
        """
        if not self.config_path.exists():
            raise ConfigError(
                f"Config file not found: {self.config_path}"
            )
        cfg = configparser.ConfigParser()
        try:
            cfg.read(self.config_path, encoding="utf-8")
        except configparser.Error as e:
            raise ConfigError(f"Failed to parse config: {e}")

        # Validate required sections and keys
        for section in ["zabbix", "sentinel", "export"]:
            if not cfg.has_section(section):
                raise ConfigError(
                    f"Missing required config section: [{section}]"
                )

        if not cfg.get("zabbix", "url", fallback=None):
            raise ConfigError("Missing required config: zabbix.url")
        if not cfg.get("sentinel", "site_id", fallback=None):
            raise ConfigError("Missing required config: sentinel.site_id")
        if not cfg.get("sentinel", "site_token", fallback=None):
            raise ConfigError("Missing required config: sentinel.site_token")

        return cfg

    def _get_config(self, section, key, fallback=None, required=False,
                    type_fn=None):
        """Helper to read a typed config value."""
        if type_fn is None:
            type_fn = str
        try:
            val = self.config.get(section, key, fallback=fallback)
        except configparser.Error as e:
            if required:
                raise ConfigError(f"Missing required config: {section}.{key}")
            return fallback
        if type_fn is bool:
            return self.config.getboolean(section, key, fallback=fallback)
        if type_fn is int:
            return self.config.getint(section, key, fallback=fallback or 0)
        return type_fn(val) if val is not None else fallback

    def _build_zabbix_client(self):
        """Create a ZabbixClient from config."""
        url = self._get_config("zabbix", "url", required=True)
        user = self._get_config("zabbix", "user", fallback="")
        password = self._get_config("zabbix", "password", fallback="")
        api_token = self._get_config("zabbix", "api_token", fallback="")
        verify_ssl = self._get_config("zabbix", "verify_ssl", fallback=True,
                                       type_fn=bool)

        # API token takes precedence over user/password
        if not api_token and not user:
            raise ConfigError(
                "Configure either zabbix.api_token or zabbix.user+password"
            )

        return ZabbixClient(
            url=url,
            user=user if not api_token else None,
            password=password if not api_token else None,
            api_token=api_token,
            verify_ssl=verify_ssl,
        )

    def _severity_to_str(self, priority):
        """Map Zabbix priority (0-5) to Sentinel severity string."""
        try:
            return ZABBIX_SEVERITY_MAP.get(int(priority), "information")
        except (TypeError, ValueError):
            return "information"

    def _status_from_problem(self, problem):
        """Determine Sentinel status from a Zabbix problem object.

        Returns "problem" or "recovered".
        """
        # If r_eventid is non-zero, the problem has been recovered
        if int(problem.get("r_eventid", "0")) > 0:
            return "recovered"
        # Check if acknowledged
        ack_list = problem.get("acknowledges", [])
        if ack_list:
            return "problem"  # Acknowledged but not yet recovered
        return "problem"

    def _extract_threshold_from_trigger(self, trigger):
        """Extract threshold value from a trigger expression.

        The Zabbix trigger expression looks like:
          {host:key.func(param)}>90
        We attempt to extract the numeric threshold.
        """
        expression = trigger.get("expression", "")
        if not expression:
            return None
        # Simple heuristic: extract the last numeric value after comparison
        # e.g. ...}>90 → 90, ...}<50 → 50
        import re
        # Find patterns like >90, <50, =1 after the closing brace
        match = re.search(r'[><=]+\s*([\d.]+)\s*$', expression)
        if match:
            return match.group(1)
        return None

    def _build_alerts(self, problems, triggers_by_id, hosts_by_id):
        """Transform Zabbix problems into Sentinel alert dicts.

        Args:
            problems: list of Zabbix problem objects
            triggers_by_id: dict mapping triggerid → trigger object
            hosts_by_id: dict mapping hostid → host object

        Returns:
            list of alert dicts ready for alerts.jsonl
        """
        site_id = self._get_config("sentinel", "site_id")
        alerts = []
        now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

        for prob in problems:
            eventid = str(prob.get("eventid", ""))
            triggerid = str(prob.get("objectid", ""))

            trigger = triggers_by_id.get(triggerid, {})

            # Determine host from trigger → hosts
            host_name = "unknown"
            trigger_hosts = trigger.get("hosts", [])
            if trigger_hosts:
                host_name = trigger_hosts[0].get("name") or trigger_hosts[0].get("host", "unknown")
                host_ip = ""
                interfaces = trigger_hosts[0].get("interfaces", [])
                if interfaces:
                    host_ip = interfaces[0].get("ip", "")

            # Determine item_key and item_name from trigger → items
            item_key = "unknown"
            item_name = "unknown"
            trigger_items = trigger.get("items", [])
            if trigger_items:
                item_key = trigger_items[0].get("key_", "unknown")
                item_name = trigger_items[0].get("name", "unknown")

            # Last value
            last_value = ""
            if trigger_items:
                last_value = trigger_items[0].get("lastvalue", "")

            # Duration
            event_time = datetime.fromtimestamp(
                int(prob.get("clock", 0)), tz=timezone.utc
            ).strftime("%Y-%m-%dT%H:%M:%SZ")
            duration = 0
            r_clock = int(prob.get("r_clock", 0))
            if r_clock > 0:
                duration = r_clock - int(prob.get("clock", 0))

            # Threshold
            threshold = self._extract_threshold_from_trigger(trigger)

            status = self._status_from_problem(prob)

            alert = {
                "alert_id": f"{site_id}#zbx#{eventid}",
                "source_system": "zbx",
                "source_eventid": eventid,
                "host": host_name,
                "host_ip": host_ip,
                "item_key": item_key,
                "item_name": item_name,
                "severity": int(trigger.get("priority") or prob.get("severity", 0)),
                "status": status,
                "message": trigger.get("description") or item_name,
                "first_seen_at": event_time,
                "last_seen_at": event_time,
                "recovered_at": (
                    datetime.fromtimestamp(r_clock, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
                    if r_clock > 0 else None
                ),
                "event_time": event_time,
                "recv_time": now,
                "last_value": str(last_value) if last_value else "",
                "threshold": str(threshold) if threshold else "",
                "duration": duration,
            }
            alerts.append(alert)

        return alerts

    def _build_inventory(self, items, triggers_by_key, hosts_by_id):
        """Transform Zabbix items into Sentinel inventory dicts.

        Args:
            items: list of Zabbix item objects
            triggers_by_key: dict mapping (hostid, key_) → trigger threshold dicts
            hosts_by_id: dict mapping hostid → host object

        Returns:
            list of inventory item dicts ready for inventory.jsonl
        """
        inventory = []
        for item in items:
            hostid = str(item.get("hostid", ""))
            host_obj = hosts_by_id.get(hostid, {})
            host_name = host_obj.get("name") or host_obj.get("host", "unknown")
            host_ip = ""
            interfaces = host_obj.get("interfaces", [])
            if interfaces:
                host_ip = interfaces[0].get("ip", "")
            key_ = item.get("key_", "unknown")
            name = item.get("name", key_)

            # Look up thresholds from triggers
            trigger_info = triggers_by_key.get((hostid, key_), {})
            thresholds = trigger_info.get("thresholds", {})

            # Item type mapping
            item_type_map = {
                0: "zabbix_agent",
                2: "zabbix_trapper",
                3: "simple_check",
                5: "zabbix_internal",
                7: "zabbix_agent_active",
                9: "web_item",
                10: "external_check",
                11: "database_monitor",
                12: "ipmi_agent",
                13: "ssh_agent",
                14: "telnet_agent",
                15: "calculated",
                16: "jmx_agent",
                17: "snmp_trap",
                18: "dependent_item",
                19: "http_agent",
                20: "snmp_agent",
                21: "script",
            }
            item_type_str = item_type_map.get(
                int(item.get("type", 0)), "unknown"
            )

            inv_item = {
                "host": host_name,
                "host_ip": host_ip,
                "item_key": key_,
                "item_name": name,
                "item_type": item_type_str,
                "units": item.get("units", ""),
                "last_value": str(item.get("lastvalue", "")),
                "thresholds": thresholds,
            }
            inventory.append(inv_item)

        return inventory

    def run(self):
        """Main execution flow.

        Returns the path to the generated .spkg file.
        """
        log.info("Sentinel Exporter v%s starting", VERSION)

        # 1. Load config values
        site_id = self._get_config("sentinel", "site_id")
        site_token = self._get_config("sentinel", "site_token")
        output_dir = self._get_config("sentinel", "output_dir",
                                       fallback="./output")
        cursor_file = self._get_config("sentinel", "cursor_file",
                                        fallback="./cursor.json")
        export_mode = self._get_config("export", "mode", fallback="once")
        export_types = self._get_config("export", "types", fallback="both")
        inventory_interval = self._get_config("export", "inventory_interval",
                                              fallback=6, type_fn=int)
        inventory_trigger_only = self._get_config(
            "export", "inventory_trigger_only", fallback=True, type_fn=bool
        )

        # 2. Connect to Zabbix and verify
        log.info("Connecting to Zabbix API at %s",
                 self._get_config("zabbix", "url"))
        zabbix = self._build_zabbix_client()

        try:
            self.zabbix_version = zabbix.get_version()
            log.info("Zabbix server version: %s", self.zabbix_version)
        except ZabbixConnectionError:
            log.error("Zabbix API unreachable")
            sys.exit(2)

        # Warn if version < 4.0
        try:
            major = int(self.zabbix_version.split(".", 1)[0])
            if major < 4:
                log.warning(
                    "Zabbix version %s is older than 4.0. "
                    "Some API features may not be available.",
                    self.zabbix_version
                )
        except (ValueError, IndexError):
            log.warning("Could not parse Zabbix version: %s",
                        self.zabbix_version)

        try:
            zabbix.login()
        except ZabbixAuthError as e:
            log.error("Authentication failed: %s", e)
            sys.exit(3)

        # 3. Load cursor
        cursor_mgr = CursorManager(cursor_file)
        cursor = cursor_mgr.load()
        last_eventid = cursor.get("last_eventid", "0")
        bundle_seq = cursor.get("bundle_seq", 0)
        last_inventory_export = cursor.get("last_inventory_export")
        last_r_clock = int(cursor.get("last_r_clock", 0))

        log.info("Cursor: last_eventid=%s, bundle_seq=%d, last_r_clock=%d",
                 last_eventid, bundle_seq, last_r_clock)

        # 4. Fetch alerts incrementally
        try:
            problems = zabbix.get_problems(since_eventid=last_eventid,
                                           last_r_clock=last_r_clock)
        except ZabbixAPIError as e:
            log.error("Failed to fetch problems: %s", e)
            zabbix.logout()
            sys.exit(2)

        log.info("Fetched %d problems since eventid %s",
                 len(problems), last_eventid)

        # 5. Build lookup maps
        # Collect trigger IDs from problems
        trigger_ids = list(set(
            str(p.get("objectid", "")) for p in problems
            if p.get("objectid")
        ))

        triggers_by_id = {}
        if trigger_ids:
            log.debug("Fetching %d triggers", len(trigger_ids))
            # Batch trigger IDs in chunks of 500 to avoid URL too long
            for i in range(0, len(trigger_ids), 500):
                chunk = trigger_ids[i:i + 500]
                chunk_triggers = zabbix.get_triggers(triggerids=chunk)
                for t in chunk_triggers:
                    triggers_by_id[str(t.get("triggerid", ""))] = t

        # Collect host IDs from triggers
        host_ids = set()
        for t in triggers_by_id.values():
            for h in t.get("hosts", []):
                host_ids.add(str(h.get("hostid", "")))

        hosts_by_id = {}
        if host_ids:
            log.debug("Fetching %d hosts", len(host_ids))
            all_hosts = zabbix.get_hosts()
            for h in (all_hosts or []):
                hosts_by_id[str(h.get("hostid", ""))] = h
            self.host_count = len(all_hosts) if all_hosts else 0

        # 6. Build alert entries
        alerts = self._build_alerts(problems, triggers_by_id, hosts_by_id)
        log.info("Built %d alert entries", len(alerts))

        # Determine new cursor values
        new_bundle_seq = bundle_seq + 1
        alert_eventids = [
            int(a["source_eventid"]) for a in alerts
            if a["source_eventid"].isdigit()
        ]
        new_last_eventid = (
            str(max(alert_eventids)) if alert_eventids else last_eventid
        )
        # Advance last_r_clock to the max recovery timestamp in this batch,
        # so recovered problems are not re-exported next cycle.
        recovered_r_clocks = [
            int(p.get("r_clock", 0)) for p in problems
            if int(p.get("r_clock", 0)) > 0
        ]
        new_last_r_clock = max(recovered_r_clocks) if recovered_r_clocks else last_r_clock

        # 7. Determine inventory export need
        include_inventory = False
        inventory = []
        if export_types in ("inventory", "both"):
            export_now = False
            if last_inventory_export is None:
                export_now = True
            elif inventory_interval > 0:
                # Check if enough bundles have passed
                if (new_bundle_seq % inventory_interval) == 0:
                    export_now = True

            if export_now:
                log.info("Triggering inventory snapshot export "
                         "(bundle_seq=%d, interval=%d)",
                         new_bundle_seq, inventory_interval)
                try:
                    items = zabbix.get_items()
                    all_triggers = zabbix.get_triggers()

                    # Populate hosts_by_id for inventory host name resolution.
                    # When alerts path has no hosts (no active alerts), hosts_by_id
                    # is empty — causing all inventory items to show host="unknown".
                    all_hosts = zabbix.get_hosts()
                    for h in (all_hosts or []):
                        hosts_by_id[str(h.get("hostid", ""))] = h

                    # Build triggers_by_key lookup for thresholds
                    triggers_by_key = {}
                    for t in all_triggers:
                        h = t.get("hosts", [{}])[0]
                        hostid = str(h.get("hostid", ""))
                        for item in t.get("items", []):
                            key_ = item.get("key_", "")
                            threshold_val = self._extract_threshold_from_trigger(t)
                            if threshold_val is not None:
                                severity = self._severity_to_str(
                                    t.get("priority", 0)
                                )
                                triggers_by_key.setdefault(
                                    (hostid, key_),
                                    {"thresholds": {}}
                                )["thresholds"][severity] = str(threshold_val)

                    # Filter items: only keep those with associated triggers
                    if inventory_trigger_only:
                        trigger_item_ids = set()
                        for t in all_triggers:
                            for item in t.get("items", []):
                                iid = item.get("itemid")
                                if iid:
                                    trigger_item_ids.add(str(iid))
                        before_count = len(items)
                        items = [
                            it for it in items
                            if str(it.get("itemid", "")) in trigger_item_ids
                        ]
                        log.info("Inventory trigger filter: %d → %d items "
                                 "(%d without triggers excluded)",
                                 before_count, len(items),
                                 before_count - len(items))

                    inventory = self._build_inventory(
                        items, triggers_by_key, hosts_by_id
                    )
                    include_inventory = True
                    log.info("Built %d inventory entries", len(inventory))
                except ZabbixAPIError as e:
                    log.error("Failed to fetch inventory: %s", e)
                    log.warning("Proceeding without inventory export")
            else:
                log.debug("Skipping inventory export "
                          "(bundle_seq=%d, interval=%d, next at seq=%d)",
                          new_bundle_seq, inventory_interval,
                          ((new_bundle_seq // inventory_interval) + 1)
                          * inventory_interval)

        # 8. Build .spkg package
        try:
            builder = SpkgBuilder(site_id, site_token, output_dir)
            pkg_path = builder.build(
                alerts=alerts,
                inventory=inventory,
                cursor_data=cursor,
                bundle_seq=new_bundle_seq,
                include_inventory=include_inventory,
                zabbix_version=self.zabbix_version,
                host_count=self.host_count,
            )
        except OSError as e:
            log.error("Failed to write package: %s", e)
            zabbix.logout()
            sys.exit(4)

        # 9. Update cursor
        inventory_export_ts = (
            datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            if include_inventory
            else last_inventory_export
        )
        try:
            cursor_mgr.update(
                last_eventid=new_last_eventid,
                bundle_seq=new_bundle_seq,
                last_inventory_export=inventory_export_ts,
                last_r_clock=new_last_r_clock,
            )
        except OSError as e:
            log.error("Failed to write cursor file: %s", e)
            log.warning("Package was created but cursor update failed. "
                        "Next run may re-export data.")

        # 10. Logout and summary
        zabbix.logout()

        summary = (
            f"\n{'=' * 50}\n"
            f"Export Summary\n"
            f"{'=' * 50}\n"
            f"  Site ID:          {site_id}\n"
            f"  Bundle Seq:       {new_bundle_seq}\n"
            f"  Package:          {pkg_path}\n"
            f"  Alerts:           {len(alerts)}\n"
            f"  Inventory:        {len(inventory) if include_inventory else 'N/A'}\n"
            f"  Cursor Range:     {last_eventid} → {new_last_eventid}\n"
            f"  Zabbix Version:   {self.zabbix_version}\n"
            f"  Exporter Version: {VERSION}\n"
            f"{'=' * 50}"
        )
        log.info("Export complete: %d alerts in bundle #%d",
                 len(alerts), new_bundle_seq)
        print(summary)
        return str(pkg_path)


# ═══════════════════════════════════════════════════════════════════════════
# Error Classes
# ═══════════════════════════════════════════════════════════════════════════

class SentinelExporterError(Exception):
    """Base exception for the Sentinel Exporter."""


class ConfigError(SentinelExporterError):
    """Configuration error."""


class ZabbixConnectionError(SentinelExporterError):
    """Zabbix API connection error."""


class ZabbixAuthError(SentinelExporterError):
    """Zabbix API authentication error."""


class ZabbixAPIError(SentinelExporterError):
    """Zabbix API returned an error."""

    def __init__(self, code, message, method=None):
        self.code = code
        self.message = message
        self.method = method
        super().__init__(f"Zabbix API error [{code}] on '{method}': {message}")


# ═══════════════════════════════════════════════════════════════════════════
# CLI Entry Point
# ═══════════════════════════════════════════════════════════════════════════

def main():
    """CLI entry point for the Sentinel Exporter."""
    parser = argparse.ArgumentParser(
        description="Sentinel Exporter - Zabbix data export tool for "
                    "isolated networks. Generates .spkg offline packages "
                    "for transport to Sentinel hub.",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  %(prog)s -c sentinel-exporter.conf
  %(prog)s -c /opt/sentinel/sentinel-exporter.conf -v
  %(prog)s --version

Exit codes:
  0 - Success
  1 - General error
  2 - Zabbix API connection error
  3 - Zabbix authentication error
  4 - Disk/file write error
""",
    )
    parser.add_argument(
        "-c", "--config",
        default="sentinel-exporter.conf",
        help="Path to configuration file (default: sentinel-exporter.conf)",
    )
    parser.add_argument(
        "-v", "--verbose",
        action="store_true",
        help="Enable verbose (DEBUG) logging",
    )
    parser.add_argument(
        "--version",
        action="version",
        version=f"Sentinel Exporter v{VERSION}",
    )
    args = parser.parse_args()

    # Configure logging — logs to stderr, not stdout,
    # so cron can redirect logs while still capturing summary output.
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
        stream=sys.stderr,
    )

    try:
        exporter = SentinelExporter(args.config)
        result = exporter.run()
        print(f"Export result: {result}", file=sys.stderr)
        sys.exit(0)
    except ConfigError as e:
        log.error("Configuration error: %s", e)
        sys.exit(1)
    except ZabbixConnectionError as e:
        log.error("Connection error: %s", e)
        sys.exit(2)
    except ZabbixAuthError as e:
        log.error("Authentication error: %s", e)
        sys.exit(3)
    except OSError as e:
        log.error("File/disk error: %s", e)
        sys.exit(4)
    except Exception as e:
        log.error("Unexpected error: %s", e)
        if args.verbose:
            import traceback
            traceback.print_exc(file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
