#!/usr/bin/env bash
# Sentinel Exporter — pure bash version
# Zero dependencies beyond: bash, curl, jq, tar, sha256sum, date, mktemp
# Compatible with Zabbix 3.2 through 6.x, jq 1.6+
set -euo pipefail

SCRIPT_NAME="$(basename "$0")"
VERSION="1.0.0"
FORMAT_VERSION="1.0"

# ─── Stderr logging ────────────────────────────────────────────────────

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] [$1] $SCRIPT_NAME: $2" >&2; }
info()  { log "INFO" "$1"; }
debug() { [[ "${VERBOSE:-0}" -eq 1 ]] && log "DEBUG" "$1" || true; }
warn()  { log "WARN" "$1"; }
err()   { log "ERROR" "$1"; }

# ─── Exit codes (match Python exporter) ─────────────────────────────────

EXIT_OK=0
EXIT_CONFIG=1
EXIT_API=2
EXIT_AUTH=3
EXIT_FILE=4

die() { err "$1"; exit "${2:-$EXIT_CONFIG}"; }

# ─── Usage ──────────────────────────────────────────────────────────────

usage() {
    cat <<EOF
Usage: $SCRIPT_NAME -c CONFIG [--verbose]

  -c CONFIG        Path to INI config file (required)
  --verbose        Enable debug logging
  -h, --help       Show this help

Config format (INI-style):
  [zabbix]
  url = http://zabbix-server/api_jsonrpc.php
  api_token = ...           # or user + password
  user = Admin
  password = zabbix
  verify_ssl = false

  [sentinel]
  site_id = xxx
  site_token = xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
  output_dir = ./output
  cursor_file = ./cursor.json

  [export]
  mode = once
  types = both
  inventory_interval = 6

EOF
    exit 0
}

# ─── Config parsing ─────────────────────────────────────────────────────

CONFIG_FILE=""
VERBOSE=0

while [[ $# -gt 0 ]]; do
    case "$1" in
        -c) CONFIG_FILE="$2"; shift 2 ;;
        --verbose) VERBOSE=1; shift ;;
        -h|--help) usage ;;
        *) die "Unknown option: $1" $EXIT_CONFIG ;;
    esac
done

[[ -n "$CONFIG_FILE" ]] || die "-c CONFIG is required. Use -h for help." $EXIT_CONFIG
[[ -f "$CONFIG_FILE" ]] || die "Config file not found: $CONFIG_FILE" $EXIT_CONFIG

# Parse INI file — extract key=value pairs per section
declare -A cfg
current_section=""
while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%%#*}"
    line="${line#"${line%%[![:space:]]*}"}"
    line="${line%"${line##*[![:space:]]}"}"
    [[ -z "$line" ]] && continue
    if [[ "$line" =~ ^[[:space:]]*\[(.+)\][[:space:]]*$ ]]; then
        current_section="${BASH_REMATCH[1]}"
        continue
    fi
    if [[ "$line" =~ ^[[:space:]]*([^=[:space:]]+)[[:space:]]*=[[:space:]]*(.*)$ ]]; then
        key="${BASH_REMATCH[1]}"
        val="${BASH_REMATCH[2]}"
        val="${val%"${val##*[![:space:]]}"}"
        cfg["${current_section}.${key}"]="$val"
    fi
done < "$CONFIG_FILE"

# Extract config values
ZBX_URL="${cfg[zabbix.url]:-}"
ZBX_API_TOKEN="${cfg[zabbix.api_token]:-}"
ZBX_USER="${cfg[zabbix.user]:-}"
ZBX_PASS="${cfg[zabbix.password]:-}"
ZBX_VERIFY_SSL="${cfg[zabbix.verify_ssl]:-true}"
SITE_ID="${cfg[sentinel.site_id]:-}"
SITE_TOKEN="${cfg[sentinel.site_token]:-}"
OUTPUT_DIR="${cfg[sentinel.output_dir]:-./output}"
CURSOR_FILE="${cfg[sentinel.cursor_file]:-./cursor.json}"
EXPORT_MODE="${cfg[export.mode]:-once}"
EXPORT_TYPES="${cfg[export.types]:-both}"
INVENTORY_INTERVAL="${cfg[export.inventory_interval]:-6}"
INVENTORY_TRIGGER_ONLY="${cfg[export.inventory_trigger_only]:-true}"

# Validate required
[[ -n "$ZBX_URL" ]]   || die "Missing [zabbix] url" $EXIT_CONFIG
[[ -n "$SITE_ID" ]]   || die "Missing [sentinel] site_id" $EXIT_CONFIG
[[ -n "$SITE_TOKEN" ]] || die "Missing [sentinel] site_token" $EXIT_CONFIG
[[ ${#SITE_TOKEN} -eq 32 ]] || die "site_token must be exactly 32 characters" $EXIT_CONFIG

if [[ -z "$ZBX_API_TOKEN" ]] && [[ -z "$ZBX_USER" ]]; then
    die "Either [zabbix] api_token or user+password is required" $EXIT_CONFIG
fi

ZBX_VERIFY_SSL="${ZBX_VERIFY_SSL,,}"
if [[ "$ZBX_VERIFY_SSL" == "false" ]] || [[ "$ZBX_VERIFY_SSL" == "0" ]]; then
    CURL_SSL="-k"
else
    CURL_SSL=""
fi

info "Config loaded: url=$ZBX_URL site=$SITE_ID types=$EXPORT_TYPES"

# ─── Temporary workspace ────────────────────────────────────────────────

WORKDIR="$(mktemp -d)"
trap "rm -rf '$WORKDIR'" EXIT
mkdir -p "$OUTPUT_DIR"

# ─── ISO 8601 timestamp helpers ─────────────────────────────────────────

iso_now()   { date -u +"%Y-%m-%dT%H:%M:%SZ"; }

# epoch seconds → ISO 8601
from_epoch() {
    local epoch="$1"
    if [[ "$(uname)" == "Darwin" ]]; then
        date -u -r "$epoch" +"%Y-%m-%dT%H:%M:%SZ" 2>/dev/null || echo ""
    else
        date -u -d "@$epoch" +"%Y-%m-%dT%H:%M:%SZ" 2>/dev/null || echo ""
    fi
}

# ─── Zabbix JSON-RPC call ───────────────────────────────────────────────

RPC_ID=0
next_rpc_id() { RPC_ID=$((RPC_ID + 1)); echo "$RPC_ID"; }

zabbix_call() {
    local method="$1" auth_token="${2:-}" params_json="$3" max_retries="${4:-3}"
    local rpc_id
    rpc_id=$(next_rpc_id)

    local body
    if [[ -n "$auth_token" ]]; then
        body="{\"jsonrpc\":\"2.0\",\"method\":\"$method\",\"params\":$params_json,\"auth\":\"$auth_token\",\"id\":$rpc_id}"
    else
        body="{\"jsonrpc\":\"2.0\",\"method\":\"$method\",\"params\":$params_json,\"id\":$rpc_id}"
    fi

    local attempt=0 delay=5
    while [[ $attempt -lt $max_retries ]]; do
        attempt=$((attempt + 1))
        local resp
        resp=$(curl $CURL_SSL -sS --max-time 60 \
            -X POST "$ZBX_URL" \
            -H "Content-Type: application/json-rpc" \
            -H "Accept: application/json" \
            -d "$body" 2>/dev/null) || true

        if [[ -z "$resp" ]]; then
            warn "Empty response from Zabbix (attempt $attempt/$max_retries)"
            if [[ $attempt -lt $max_retries ]]; then sleep "$delay"; delay=$((delay * 2)); fi
            continue
        fi

        local rpc_err
        rpc_err=$(echo "$resp" | jq -r '.error // empty' 2>/dev/null) || true
        if [[ -n "$rpc_err" ]]; then
            local err_msg err_code
            err_msg=$(echo "$rpc_err" | jq -r '.data // .message // "unknown"' 2>/dev/null)
            err_code=$(echo "$rpc_err" | jq -r '.code // "unknown"' 2>/dev/null)
            if [[ "$err_code" == "-32602" && "$attempt" -lt $max_retries ]]; then
                warn "Zabbix API error $err_code: $err_msg (retrying $attempt/$max_retries)"
                sleep "$delay"; delay=$((delay * 2))
                continue
            fi
            echo "ERROR:$err_code:$err_msg"
            return 1
        fi

        if ! echo "$resp" | jq '.id' >/dev/null 2>&1; then
            # Show first 500 chars of response for diagnosis (likely HTML error page
            # or wrong port — e.g., hitting Zabbix web UI instead of api_jsonrpc.php)
            local raw_preview="${resp:0:500}"
            warn "Invalid JSON response (attempt $attempt/$max_retries): ${raw_preview}"
            [[ "$(echo "$raw_preview" | head -1)" =~ ^[[:space:]]*\< ]] && \
                warn "Response looks like HTML — check the Zabbix URL (should be /api_jsonrpc.php, not the web UI)"
            if [[ $attempt -lt $max_retries ]]; then sleep "$delay"; delay=$((delay * 2)); fi
            continue
        fi

        echo "$resp"
        return 0
    done

    echo "ERROR:max_retries:API call failed after $max_retries attempts"
    return 1
}

# ─── Version detection ──────────────────────────────────────────────────

ZBX_VERSION=""
ZBX_MAJOR=0
ZBX_MINOR=0

detect_version() {
    local resp
    resp=$(zabbix_call "apiinfo.version" "" "{}") || {
        warn "Version detection failed: $resp"
        return 1
    }
    ZBX_VERSION=$(echo "$resp" | jq -r '.result // ""')
    if [[ -z "$ZBX_VERSION" ]]; then
        warn "Could not parse Zabbix version"
        return 1
    fi
    ZBX_MAJOR=$(echo "$ZBX_VERSION" | cut -d. -f1)
    ZBX_MINOR=$(echo "$ZBX_VERSION" | cut -d. -f2)
    info "Zabbix version: $ZBX_VERSION (major=$ZBX_MAJOR minor=$ZBX_MINOR)"
    return 0
}

# ─── Authentication ─────────────────────────────────────────────────────

AUTH_TOKEN=""

login() {
    if [[ -n "$ZBX_API_TOKEN" ]]; then
        AUTH_TOKEN="$ZBX_API_TOKEN"
        info "Using API token auth"
        detect_version || die "Cannot verify API token — version check failed" $EXIT_AUTH
        return 0
    fi

    detect_version
    local login_param="username"
    if [[ "$ZBX_MAJOR" -lt 5 ]]; then
        login_param="user"
    elif [[ "$ZBX_MAJOR" -eq 5 && "$ZBX_MINOR" -lt 4 ]]; then
        login_param="user"
    fi

    info "Login with param '$login_param' (Zabbix $ZBX_VERSION)"
    local params
    params=$(jq -n --arg u "$ZBX_USER" --arg p "$ZBX_PASS" --arg lp "$login_param" \
        '{($lp): $u, password: $p}')
    local resp
    resp=$(zabbix_call "user.login" "" "$params") || {
        err "Login failed: $resp"
        exit $EXIT_AUTH
    }
    AUTH_TOKEN=$(echo "$resp" | jq -r '.result // ""')
    if [[ -z "$AUTH_TOKEN" ]]; then
        die "Login returned empty token" $EXIT_AUTH
    fi
    info "Login successful"
}

logout() {
    if [[ -n "$ZBX_API_TOKEN" ]]; then
        return
    fi
    if [[ -n "$AUTH_TOKEN" ]]; then
        zabbix_call "user.logout" "$AUTH_TOKEN" "[]" 1 >/dev/null 2>&1 || true
        info "Logged out"
    fi
}

# ─── Cursor management ──────────────────────────────────────────────────

CURSOR_LAST_EVENTID="0"
CURSOR_BUNDLE_SEQ=0
CURSOR_LAST_R_CLOCK=0
CURSOR_LAST_INVENTORY_EXPORT=""
CURSOR_INVENTORY_COUNT=0

load_cursor() {
    if [[ ! -f "$CURSOR_FILE" ]]; then
        warn "Cursor file not found: $CURSOR_FILE — starting fresh"
        return 0
    fi
    local raw
    raw=$(cat "$CURSOR_FILE" 2>/dev/null) || {
        warn "Cannot read cursor file — starting fresh"
        local bak="${CURSOR_FILE}.bak.$(date +%Y%m%d%H%M%S)"
        cp "$CURSOR_FILE" "$bak" 2>/dev/null || true
        return 0
    }
    CURSOR_LAST_EVENTID=$(echo "$raw" | jq -r '.last_eventid // "0"')
    CURSOR_BUNDLE_SEQ=$(echo "$raw" | jq -r '.bundle_seq // 0')
    CURSOR_LAST_R_CLOCK=$(echo "$raw" | jq -r '.last_r_clock // 0')
    CURSOR_LAST_INVENTORY_EXPORT=$(echo "$raw" | jq -r '.last_inventory_export // ""')
    CURSOR_INVENTORY_COUNT=$(echo "$raw" | jq -r '.inventory_count // 0')
    debug "Cursor: bundle_seq=$CURSOR_BUNDLE_SEQ last_eventid=$CURSOR_LAST_EVENTID last_r_clock=$CURSOR_LAST_R_CLOCK"
}

save_cursor() {
    local new_eventid="$1" new_bundle="$2" new_rclock="$3" new_inv_export="$4"
    local tmp="${CURSOR_FILE}.tmp"
    jq -n \
        --arg le "$new_eventid" \
        --argjson bs "$new_bundle" \
        --argjson rc "$new_rclock" \
        --arg lie "$new_inv_export" \
        --argjson ic "$CURSOR_INVENTORY_COUNT" \
        '{
            last_eventid: $le,
            bundle_seq: $bs,
            last_r_clock: $rc,
            last_inventory_export: (if $lie == "" then null else $lie end),
            inventory_count: $ic
        }' > "$tmp" || die "Failed to write cursor tmp file" $EXIT_FILE
    mv "$tmp" "$CURSOR_FILE" || die "Failed to move cursor file" $EXIT_FILE
    debug "Cursor saved: bundle_seq=$new_bundle last_eventid=$new_eventid"
}

# ─── Item type map ──────────────────────────────────────────────────────

item_type_name() {
    case "$1" in
        0)  echo "zabbix_agent" ;;
        2)  echo "zabbix_trapper" ;;
        3)  echo "simple_check" ;;
        5)  echo "zabbix_internal" ;;
        7)  echo "zabbix_agent_active" ;;
        9)  echo "web_item" ;;
        10) echo "external_check" ;;
        11) echo "database_monitor" ;;
        12) echo "ipmi_agent" ;;
        13) echo "ssh_agent" ;;
        14) echo "telnet_agent" ;;
        15) echo "calculated" ;;
        16) echo "jmx_agent" ;;
        17) echo "snmp_trap" ;;
        18) echo "dependent_item" ;;
        19) echo "http_agent" ;;
        20) echo "snmp_agent" ;;
        21) echo "script" ;;
        *)  echo "unknown" ;;
    esac
}

# ─── Host fetching ──────────────────────────────────────────────────────

fetch_hosts() {
    info "Fetching hosts..."
    local params='{"output":["hostid","host","name","status"],"selectInterfaces":["ip","type"],"selectGroups":["name"],"monitored_hosts":1}'
    local resp
    resp=$(zabbix_call "host.get" "$AUTH_TOKEN" "$params") || die "host.get failed" $EXIT_API
    local count
    count=$(echo "$resp" | jq '.result | length')
    info "Fetched $count hosts"
    echo "$resp" | jq -c '.result'
}

# ─── Problem (alert) fetching ───────────────────────────────────────────

fetch_all_problems() {
    info "Fetching all problems (recent=false)..."
    local all_problems="[]"
    local offset=0
    while true; do
        local params
        params=$(jq -n --argjson off "$offset" \
            '{"output":"extend","selectAcknowledges":"extend","selectTags":"extend","recent":false,"sortfield":["eventid"],"sortorder":"ASC","limit":1000,"offset":$off}')
        local resp
        resp=$(zabbix_call "problem.get" "$AUTH_TOKEN" "$params") || die "problem.get failed" $EXIT_API
        local page
        page=$(echo "$resp" | jq -c '.result')
        local count
        count=$(echo "$page" | jq 'length')
        debug "Problems page offset=$offset count=$count"
        all_problems=$(echo "$all_problems" "$page" | jq -s 'add')
        if [[ "$count" -lt 1000 ]]; then
            break
        fi
        offset=$((offset + 1000))
    done
    local total
    total=$(echo "$all_problems" | jq 'length')
    info "Fetched $total total problems from Zabbix"

    # Client-side filter: active (r_clock==0) + new recoveries (r_clock > last_r_clock)
    local filtered
    filtered=$(echo "$all_problems" | jq -c --argjson lrc "$CURSOR_LAST_R_CLOCK" \
        '[.[] | select((.r_clock | tonumber) == 0 or ((.r_clock | tonumber) > $lrc))]')
    local fcount
    fcount=$(echo "$filtered" | jq 'length')
    info "After client-side filter: $fcount problems (active + new recoveries)"

    # Zabbix 3.x: problem.get returns events, not problems — same trigger can have
    # multiple events. Deduplicate by objectid (trigger ID), keeping only the latest
    # event (highest eventid) per trigger to avoid counting the same alert multiple times.
    if [[ "$ZBX_MAJOR" -lt 4 ]]; then
        local deduped
        deduped=$(echo "$filtered" | jq -c '
            group_by(.objectid) | map(sort_by(.eventid | tonumber) | last)
        ')
        local dcount
        dcount=$(echo "$deduped" | jq 'length')
        if [[ "$dcount" -ne "$fcount" ]]; then
            info "Zabbix 3.x dedup: $fcount → $dcount (removed $((fcount - dcount)) duplicate trigger events)"
        fi
        filtered="$deduped"

        # Zabbix 3.x: problem.get does not track recovery (r_eventid/r_clock always 0).
        # A trigger with value=0 has recovered but its problem event still shows r_eventid=0.
        # A disabled trigger or unmonitored host should not produce active alerts.
        # Use trigger.get(monitored:true) to get the set of active monitored triggers,
        # then patch problems whose trigger is not in that set as recovered.
        local monitored_tids
        local mt_params
        mt_params=$(jq -n '{output:["triggerid"],"monitored":true,"filter":{"value":1},"limit":10000}')
        local mt_resp
        mt_resp=$(zabbix_call "trigger.get" "$AUTH_TOKEN" "$mt_params") || die "trigger.get (monitored check) failed" $EXIT_API
        monitored_tids=$(echo "$mt_resp" | jq -c '[.result[].triggerid | tostring]')

        local patched
        patched=$(echo "$filtered" | jq -c --argjson mtids "$monitored_tids" '
            map(
                . as $p |
                if ($p.objectid | tostring) as $oid | $mtids | index($oid) then
                    .
                else
                    .r_eventid = "1" |
                    .r_clock = .clock
                end
            )
        ')
        local prob_count rec_count
        prob_count=$(echo "$patched" | jq 'length')
        rec_count=$(echo "$patched" | jq '[ .[] | select(.r_eventid != "0") ] | length')
        prob_count=$((prob_count - rec_count))
        info "Zabbix 3.x trigger value check: $prob_count active, $rec_count recovered (patched from trigger value)"
        filtered="$patched"
    fi

    echo "$filtered"
}

# ─── Trigger fetching by IDs (chunked by 500) ───────────────────────────

fetch_triggers_by_ids() {
    local trigger_ids_json="$1"
    local all="[]"
    local ids_array
    ids_array=$(echo "$trigger_ids_json" | jq -rc '.')

    local total_chunks
    total_chunks=$(echo "$ids_array" | jq 'length' | awk '{print int(($1+499)/500)}')

    for ((chunk=0; chunk<total_chunks; chunk++)); do
        local chunk_ids
        chunk_ids=$(echo "$ids_array" | jq -c --argjson s $((chunk * 500)) '.[$s:($s+500)]')
        local params
        params=$(jq -n --argjson ids "$chunk_ids" \
            '{output:"extend","selectItems":["itemid","key_","name","lastvalue","value_type","units"],"selectHosts":["hostid","host","name"],"triggerids":$ids,"limit":10000}')
        local resp
        resp=$(zabbix_call "trigger.get" "$AUTH_TOKEN" "$params") || die "trigger.get by IDs failed" $EXIT_API
        local page
        page=$(echo "$resp" | jq -c '.result')
        all=$(echo "$all" "$page" | jq -s 'add')
    done

    echo "$all" | jq -c 'unique_by(.triggerid)'
}

# ─── Trigger fetching by host batches (for inventory) ───────────────────

fetch_triggers_by_hosts() {
    local hostids_json="$1"
    local all="[]"
    local hostids_array
    hostids_array=$(echo "$hostids_json" | jq -rc '.')

    local total batch_size=50
    total=$(echo "$hostids_array" | jq 'length')
    local num_batches=$(( (total + batch_size - 1) / batch_size ))

    for ((b=0; b<num_batches; b++)); do
        local batch
        batch=$(echo "$hostids_array" | jq -c --argjson s $((b * batch_size)) '.[$s:($s+'$batch_size')]')
        local params
        params=$(jq -n --argjson hids "$batch" --argjson exp "$([[ $ZBX_MAJOR -ge 4 ]] && echo true || echo false)" \
            '{output:"extend","selectItems":["itemid","key_","name","lastvalue","value_type","units"],"selectHosts":["hostid","host","name"],"monitored":true,"active":true,"hostids":$hids,"limit":10000} + if $exp then {"expandExpression":true} else {} end')
        local resp
        resp=$(zabbix_call "trigger.get" "$AUTH_TOKEN" "$params") || die "trigger.get by hosts failed" $EXIT_API
        local page
        page=$(echo "$resp" | jq -c '.result')
        all=$(echo "$all" "$page" | jq -s 'add')
        debug "Triggers batch $((b+1))/$num_batches: $(echo "$page" | jq 'length') triggers"
    done

    echo "$all" | jq -c 'unique_by(.triggerid)'
}

# ─── Item fetching by host batches ──────────────────────────────────────

fetch_items_by_hosts() {
    local hostids_json="$1"
    local all="[]"
    local hostids_array
    hostids_array=$(echo "$hostids_json" | jq -rc '.')

    local total batch_size=50
    total=$(echo "$hostids_array" | jq 'length')
    local num_batches=$(( (total + batch_size - 1) / batch_size ))

    for ((b=0; b<num_batches; b++)); do
        local batch
        batch=$(echo "$hostids_array" | jq -c --argjson s $((b * batch_size)) '.[$s:($s+'$batch_size')]')
        local params
        params=$(jq -n --argjson hids "$batch" \
            '{output:["itemid","hostid","key_","name","type","value_type","units","lastvalue"],"monitored":true,"filter":{"status":0},"hostids":$hids,"limit":10000}')
        local resp
        resp=$(zabbix_call "item.get" "$AUTH_TOKEN" "$params") || die "item.get failed" $EXIT_API
        local page
        page=$(echo "$resp" | jq -c '.result')
        all=$(echo "$all" "$page" | jq -s 'add')
        debug "Items batch $((b+1))/$num_batches: $(echo "$page" | jq 'length') items"
    done

    echo "$all"
}

# ─── Build alerts.jsonl ─────────────────────────────────────────────────
#
# jq 1.6 compatible — no strftime. We pre-compute ISO strings in bash
# and pass them to jq via a JSON key-value map.

build_alerts() {
    local problems_json="$1" hosts_json="$2" triggers_json="$3" now_iso="$4"

    # Build host lookup: hostid → {name, ip}
    local host_map
    host_map=$(echo "$hosts_json" | jq -c '[.[] | {key: (.hostid|tostring), value: {name: (.name // .host), ip: ((.interfaces // [{}])[0].ip // "")}}] | from_entries')

    # Build trigger lookup: triggerid → trigger
    local trig_map
    trig_map=$(echo "$triggers_json" | jq -c '[.[] | {key: (.triggerid|tostring), value: .}] | from_entries')

    # Pre-compute clock/r_clock → ISO maps from problems
    # Build: { "eventid": { "clock_iso": "...", "rclock_iso": "..." | null } }
    local clock_map_json
    clock_map_json=$(echo "$problems_json" | jq -r '.[] | "\(.eventid)\t\(.clock)\t\(.r_clock)"' | \
        while IFS=$'\t' read -r eid clock rclock; do
            local c_iso r_iso="null"
            c_iso=$(from_epoch "$clock")
            if [[ "$rclock" != "0" && "$rclock" != "" ]]; then
                r_iso=$(from_epoch "$rclock")
                r_iso="\"$r_iso\""
            fi
            echo "{\"key\":\"$eid\",\"value\":{\"clock_iso\":\"$c_iso\",\"rclock_iso\":$r_iso}}"
        done | jq -s 'from_entries')

    # Build alert JSON lines
    # Write large JSON maps to temp files to avoid ARG_MAX limit
    local hm_file="$WORKDIR/hm.json" tm_file="$WORKDIR/tm.json" cm_file="$WORKDIR/cm.json"
    echo "$host_map" >"$hm_file"
    echo "$trig_map" >"$tm_file"
    echo "$clock_map_json" >"$cm_file"

    local alerts_json
    alerts_json=$(echo "$problems_json" | jq -c --arg sid "$SITE_ID" \
        --arg now "$now_iso" \
        --slurpfile hm "$hm_file" \
        --slurpfile tm "$tm_file" \
        --slurpfile cm "$cm_file" \
        '.[] |
            . as $p |
            ($tm[0][.objectid | tostring] // {}) as $t |
            ($t.hosts // [{}])[0] as $th |
            ($t.items // [{}])[0] as $ti |
            ($cm[0][.eventid | tostring] // {clock_iso: $now, rclock_iso: null}) as $ciso |
            {
                alert_id: ($sid + "#zbx#" + ($p.eventid | tostring)),
                source_system: "zbx",
                source_eventid: ($p.eventid | tostring),
                host: ($th.name // $th.host // "unknown"),
                host_ip: (($hm[0][$th.hostid | tostring] // {}).ip // ""),
                item_key: ($ti.key_ // "unknown"),
                item_name: ($ti.name // "unknown"),
                severity: (($t.priority // $p.severity // 0) | tonumber),
                status: (if ($p.r_eventid | tonumber) > 0 then "recovered" else "problem" end),
                message: ($t.description // $ti.name // "unknown"),
                first_seen_at: $ciso.clock_iso,
                last_seen_at: $ciso.clock_iso,
                recovered_at: $ciso.rclock_iso,
                event_time: $ciso.clock_iso,
                recv_time: $now,
                last_value: ($ti.lastvalue // ""),
                threshold: "",
                duration: (if ($p.r_eventid | tonumber) > 0 then (($p.r_clock | tonumber) - ($p.clock | tonumber)) else 0 end)
            }'
    )

    echo "$alerts_json" | sed 's/$/\n/'
}

# ─── Build inventory.jsonl ──────────────────────────────────────────────
#
# Extracts threshold from trigger expression using jq 1.6 match().

build_inventory() {
    local hosts_json="$1" items_json="$2" triggers_json="$3"

    # Host index: hostid → {name, ip}
    local hn
    hn=$(echo "$hosts_json" | jq -c '[.[] | {key: (.hostid|tostring), value: {name: (.name // .host), ip: ((.interfaces // [{}])[0].ip // "")}}] | from_entries')

    # Build trigger threshold lookup: (hostid, item_key) → thresholds dict
    # For each trigger, extract (hostid, item_key, severity, threshold_value)
    local tt
    tt=$(echo "$triggers_json" | jq -c '
        [.[] |
            . as $t |
            ($t.hosts[0].hostid // "") as $hid |
            ($t.items[] // {key_: "unknown"}) as $item |
            {
                hostid: $hid,
                key_: $item.key_,
                priority: (($t.priority // 0) | tonumber),
                expr: ($t.expression // ""),
                sev_label: (["information","information","warning","average","high","disaster"][($t.priority // 0) | tonumber])
            }
        ]')

    # Write large JSON blobs to temp files to avoid ARG_MAX limit.
    # --argjson puts data on the command line; --slurpfile reads from files.
    local hn_file="$WORKDIR/hn.json" tt_file="$WORKDIR/tt.json"
    echo "$hn" >"$hn_file"
    echo "$tt" >"$tt_file"

    # For each item, build the inventory line
    echo "$items_json" | jq -c --slurpfile hn "$hn_file" --slurpfile tt "$tt_file" '
        [.[] |
            . as $item |
            ($hn[0][.hostid | tostring] // {}) as $hostinfo |
            ($item.type // "0" | tostring) as $itype |
            # Find matching triggers for this (hostid, item_key)
            ([$tt[0][] | select(.hostid == $item.hostid and .key_ == $item.key_)] | sort_by(.priority) | reverse) as $matches |
            # Extract threshold value from expression
            # NOTE: [><=]? NOT <[>=]? - jq 1.6 Oniguruma engine misinterprets
            # `<(` as a named capture group start. Reordering avoids this.
            # `\)*` handles compound expressions with trailing `)`, e.g. `(({A}>5) and ({B}>10))`
            ([$matches[].expr |
                (match("[><=]?[ ]*(?<val>[0-9.]+)[ ]*\\)*[ ]*$"; "m") // {}).captures // [] |
                .[0].string // ""
            ] | .[0] // "") as $main_threshold |
            # Build thresholds dict: severity_label → threshold_value
            (reduce $matches[] as $m ({};
                .[$m.sev_label] = (
                    ($m.expr |
                        (match("[><=]?[ ]*(?<val>[0-9.]+)[ ]*\\)*[ ]*$"; "m") // {}).captures // [] |
                        .[0].string // ""
                    )
                )
            )) as $thresholds |
            {
                host: ($hostinfo.name // "unknown"),
                host_ip: ($hostinfo.ip // ""),
                item_key: $item.key_,
                item_name: ($item.name // $item.key_),
                item_type: $itype,
                units: ($item.units // ""),
                last_value: ($item.lastvalue // ""),
                thresholds: $thresholds
            }
        ]' | jq -c '.[]' | sed 's/$/\n/'
}

# ─── SHA256 ─────────────────────────────────────────────────────────────

sha256_hex() {
    local data="$1"
    if [[ -z "$data" ]]; then
        echo "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    else
        echo -n "$data" | sha256sum | cut -d' ' -f1
    fi
}

# ─── .spkg builder ──────────────────────────────────────────────────────

build_spkg() {
    local alerts_jsonl="$1" inventory_jsonl="$2" include_inventory="$3"
    local now_iso="$4" first_eventid="$5" last_eventid="$6"
    local alert_count="$7" inventory_count="$8"
    local new_bundle_seq="$9"

    local pkg_dir="$WORKDIR/pkg"
    rm -rf "$pkg_dir"
    mkdir -p "$pkg_dir"

    # alerts.jsonl
    printf '%s' "$alerts_jsonl" > "$pkg_dir/alerts.jsonl"

    # inventory.jsonl
    if [[ "$include_inventory" -eq 1 ]]; then
        printf '%s' "$inventory_jsonl" > "$pkg_dir/inventory.jsonl"
    fi

    # SHA256
    local alerts_sha inv_sha=""
    alerts_sha=$(sha256_hex "$alerts_jsonl")
    if [[ "$include_inventory" -eq 1 ]]; then
        inv_sha=$(sha256_hex "$inventory_jsonl")
    fi

    # manifest.json
    local pkg_type="alerts"
    [[ "$include_inventory" -eq 1 ]] && pkg_type="both"

    if [[ "$include_inventory" -eq 1 ]]; then
        jq -n \
            --arg fv "$FORMAT_VERSION" \
            --arg pt "$pkg_type" \
            --arg sid "$SITE_ID" \
            --arg st "$SITE_TOKEN" \
            --argjson bs "$new_bundle_seq" \
            --arg fe "$first_eventid" \
            --arg le "$last_eventid" \
            --argjson ac "$alert_count" \
            --arg ash "$alerts_sha" \
            --argjson ic "$inventory_count" \
            --arg ish "$inv_sha" \
            --arg ga "$now_iso" \
            --arg ev "$VERSION" \
            '{
                format_version: $fv, package_type: $pt, site_id: $sid,
                site_token: $st, bundle_seq: $bs,
                cursor_range: {first_eventid: $fe, last_eventid: $le},
                alert_count: $ac, alerts_sha256: $ash,
                inventory_count: $ic, inventory_sha256: $ish,
                generated_at: $ga, exporter_version: $ev
            }' > "$pkg_dir/manifest.json"
    else
        jq -n \
            --arg fv "$FORMAT_VERSION" \
            --arg pt "$pkg_type" \
            --arg sid "$SITE_ID" \
            --arg st "$SITE_TOKEN" \
            --argjson bs "$new_bundle_seq" \
            --arg fe "$first_eventid" \
            --arg le "$last_eventid" \
            --argjson ac "$alert_count" \
            --arg ash "$alerts_sha" \
            --argjson ic "$inventory_count" \
            --arg ga "$now_iso" \
            --arg ev "$VERSION" \
            '{
                format_version: $fv, package_type: $pt, site_id: $sid,
                site_token: $st, bundle_seq: $bs,
                cursor_range: {first_eventid: $fe, last_eventid: $le},
                alert_count: $ac, alerts_sha256: $ash,
                inventory_count: $ic,
                generated_at: $ga, exporter_version: $ev
            }' > "$pkg_dir/manifest.json"
    fi

    # meta.json
    local host_count
    host_count=$(echo "$ALL_HOSTS" | jq 'length')
    jq -n \
        --arg sid "$SITE_ID" \
        --arg zv "$ZBX_VERSION" \
        --argjson hc "$host_count" \
        --arg ea "$now_iso" \
        '{site_id: $sid, zabbix_version: $zv, host_count: $hc, exported_at: $ea}' \
        > "$pkg_dir/meta.json"

    # Package name
    local ts
    ts=$(date +"%Y%m%d_%H%M%S")
    local pkg_name
    pkg_name=$(printf "%s_%06d_%s.spkg" "$SITE_ID" "$new_bundle_seq" "$ts")
    local pkg_path="$OUTPUT_DIR/$pkg_name"

    # Build tar.gz
    if [[ "$include_inventory" -eq 1 ]]; then
        tar czf "$pkg_path" -C "$pkg_dir" manifest.json meta.json alerts.jsonl inventory.jsonl
    else
        tar czf "$pkg_path" -C "$pkg_dir" manifest.json meta.json alerts.jsonl
    fi

    echo "$pkg_path"
}

# ═══════════════════════════════════════════════════════════════════════════
# MAIN
# ═══════════════════════════════════════════════════════════════════════════

main() {
    info "Sentinel Exporter v$VERSION (bash) — starting"

    # 1. Auth
    login

    # 2. Load cursor
    load_cursor
    local new_bundle_seq=$((CURSOR_BUNDLE_SEQ + 1))

    # 3. Fetch hosts
    ALL_HOSTS=$(fetch_hosts)

    # 4. Fetch problems
    local problems_json
    problems_json=$(fetch_all_problems)
    local alert_count
    alert_count=$(echo "$problems_json" | jq 'length')
    info "Alerts to export: $alert_count"

    # Collect trigger IDs from problems
    local trigger_ids_json
    trigger_ids_json=$(echo "$problems_json" | jq -c '[.[].objectid | tostring] | unique')
    local triggers_for_alerts="[]"
    if [[ "$(echo "$trigger_ids_json" | jq 'length')" -gt 0 ]]; then
        triggers_for_alerts=$(fetch_triggers_by_ids "$trigger_ids_json")
    fi

    # Determine first/last eventid and max r_clock
    local first_eventid="$CURSOR_LAST_EVENTID"
    local last_eventid="$CURSOR_LAST_EVENTID"
    local max_r_clock="$CURSOR_LAST_R_CLOCK"
    if [[ "$alert_count" -gt 0 ]]; then
        last_eventid=$(echo "$problems_json" | jq -r 'map(.eventid | tostring) | max_by(tonumber)')
        local max_rc
        max_rc=$(echo "$problems_json" | jq -r '[.[].r_clock | tonumber] | max')
        if [[ -n "$max_rc" ]] && [[ "$max_rc" != "null" ]] && [[ "$max_rc" -gt "$max_r_clock" ]]; then
            max_r_clock="$max_rc"
        fi
    fi

    # 5. Build alerts.jsonl
    local now_iso
    now_iso=$(iso_now)
    local alerts_jsonl=""
    if [[ "$alert_count" -gt 0 ]]; then
        alerts_jsonl=$(build_alerts "$problems_json" "$ALL_HOSTS" "$triggers_for_alerts" "$now_iso")
    fi

    # 6. Inventory (if interval triggered)
    local include_inventory=0
    local inventory_jsonl=""
    local inventory_count=0
    local new_inv_export="$CURSOR_LAST_INVENTORY_EXPORT"

    if [[ "$EXPORT_TYPES" == "inventory" ]] || [[ "$EXPORT_TYPES" == "both" ]]; then
        local export_now=0
        if [[ -z "$CURSOR_LAST_INVENTORY_EXPORT" ]] || [[ "$CURSOR_LAST_INVENTORY_EXPORT" == "null" ]]; then
            export_now=1
        elif [[ "$INVENTORY_INTERVAL" -gt 0 ]]; then
            if (( new_bundle_seq % INVENTORY_INTERVAL == 0 )); then
                export_now=1
            fi
        fi

        if [[ "$export_now" -eq 1 ]]; then
            info "Inventory interval triggered (bundle_seq=$new_bundle_seq, interval=$INVENTORY_INTERVAL)"

            local hostids_json
            hostids_json=$(echo "$ALL_HOSTS" | jq -c '[.[].hostid]')

            local items_json
            items_json=$(fetch_items_by_hosts "$hostids_json")

            local all_triggers
            all_triggers=$(fetch_triggers_by_hosts "$hostids_json")

            # Filter items: only keep those with associated triggers
            INVENTORY_TRIGGER_ONLY="${INVENTORY_TRIGGER_ONLY,,}"
            if [[ "$INVENTORY_TRIGGER_ONLY" == "true" ]] || [[ "$INVENTORY_TRIGGER_ONLY" == "1" ]]; then
                local trigger_item_ids
                trigger_item_ids=$(echo "$all_triggers" | jq -c '[.[].items[].itemid | tostring] | unique')
                local before_count
                before_count=$(echo "$items_json" | jq 'length')
                items_json=$(echo "$items_json" | jq -c --slurpfile tiids <(echo "$trigger_item_ids") '[.[] | select(.itemid | tostring | IN($tiids[0][]))]')
                local after_count
                after_count=$(echo "$items_json" | jq 'length')
                info "Inventory trigger filter: $before_count → $after_count items ($((before_count - after_count)) without triggers excluded)"
            fi

            inventory_jsonl=$(build_inventory "$ALL_HOSTS" "$items_json" "$all_triggers")
            inventory_count=$(echo "$items_json" | jq 'length')
            include_inventory=1
            new_inv_export=$(iso_now)
            info "Inventory: $inventory_count items"
        else
            info "Inventory: N/A (bundle_seq=$new_bundle_seq, interval=$INVENTORY_INTERVAL)"
        fi
    fi

    # 7. Build .spkg
    local pkg_path
    pkg_path=$(build_spkg "$alerts_jsonl" "$inventory_jsonl" "$include_inventory" \
        "$now_iso" "$first_eventid" "$last_eventid" "$alert_count" "$inventory_count" "$new_bundle_seq")

    # 8. Save cursor
    save_cursor "$last_eventid" "$new_bundle_seq" "$max_r_clock" "$new_inv_export"

    # 9. Logout
    logout

    # 10. Summary
    echo ""
    info "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    info "  Export complete"
    info "  Package:    $pkg_path"
    info "  Bundle seq: #$new_bundle_seq"
    info "  Alerts:     $alert_count"
    if [[ "$include_inventory" -eq 1 ]]; then
        info "  Inventory:  $inventory_count items"
    else
        info "  Inventory:  N/A"
    fi
    info "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

    echo "$pkg_path"
}

main "$@"
