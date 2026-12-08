#!/usr/bin/env bash
# Launch or inspect/close a dedicated Studio 404 QA browser on an unused Hyprland desktop
# at a fixed floating size (default 1280x720) without stealing cursor focus or splitting tiles.
set -euo pipefail

URL="http://127.0.0.1:5317/"
WORKSPACE="auto"
SIZE="1280x720"
CDP_PORT="9333"
PROFILE_DIR="/tmp/studio404-qa-chrome"
ACTION="open"

while (( $# > 0 )); do
  case "$1" in
    --url) URL="${2:?missing url}"; shift 2 ;;
    --workspace) WORKSPACE="${2:?missing workspace id}"; shift 2 ;;
    --size) SIZE="${2:?missing WxH}"; shift 2 ;;
    --cdp-port) CDP_PORT="${2:?missing port}"; shift 2 ;;
    --close) ACTION="close"; shift ;;
    -h|--help)
      cat <<'EOF'
Usage: scripts/qa-browser.sh [options]
  --url <url>             URL to open (default: http://127.0.0.1:5317/)
  --workspace <id|auto>   Unused Hyprland workspace ID, or "auto" (default: auto, prefers DP-1 Desk 9 / ws 19)
  --size <WxH>            Fixed floating window size in px (default: 1280x720)
  --cdp-port <port>       Remote debugging port for agent-browser --cdp (default: 9333)
  --close                 Close the running QA browser instance
EOF
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 2
      ;;
  esac
done

if [[ "$ACTION" == "close" ]]; then
  pkill -f "remote-debugging-port=${CDP_PORT}.*studio404-qa" || pkill -f "user-data-dir=${PROFILE_DIR}" || true
  echo "Closed Studio 404 QA browser (profile ${PROFILE_DIR})."
  exit 0
fi

if [[ ! "$SIZE" =~ ^[0-9]+x[0-9]+$ ]]; then
  echo "Invalid --size '$SIZE' (expected WxH like 1280x720)" >&2
  exit 2
fi
WIN_W="${SIZE%x*}"
WIN_H="${SIZE#*x}"

find_chrome_bin() {
  local c
  c=$(find "$HOME/.agent-browser/browsers" -maxdepth 3 -name chrome -type f 2>/dev/null | head -n 1 || true)
  if [[ -n "$c" && -x "$c" ]]; then
    echo "$c"
    return
  fi
  command -v google-chrome-stable || command -v google-chrome || command -v chromium
}

CHROME_BIN="$(find_chrome_bin)"
if [[ -z "$CHROME_BIN" ]]; then
  echo "No Chrome/Chromium binary found." >&2
  exit 1
fi

# Close previous QA window on same profile cleanly so only one dedicated QA window exists
pkill -f "user-data-dir=${PROFILE_DIR}" 2>/dev/null || true
sleep 0.25

if [[ "$WORKSPACE" == "auto" ]]; then
  # Pick an unused workspace, preferring DP-1 (2560x1440) Desk 9 (19), then DP-1 18..12, then HDMI-A-1 9..2
  WORKSPACE=$(python3 - <<'PY'
import json, subprocess

ws_raw = subprocess.check_output(["hyprctl", "workspaces", "-j"], text=True)
mons_raw = subprocess.check_output(["hyprctl", "monitors", "-j"], text=True)
used = {int(w["id"]): int(w.get("windows", 0)) for w in json.loads(ws_raw) if int(w["id"]) > 0}
mons = json.loads(mons_raw)

# Prefer workspace blocks belonging to monitors that can fit >= 1280x720 comfortably (DP-1 block 11..20 -> prefer 19..12)
candidates = [19, 18, 17, 16, 15, 14, 13, 12, 9, 8, 7, 6, 5, 4, 3, 2, 39, 38, 37, 36]
for cid in candidates:
    if used.get(cid, 0) == 0:
        print(cid)
        break
else:
    print(19)
PY
)
fi

DESK_NUM=$(( ((WORKSPACE - 1) % 10) + 1 ))
if (( WORKSPACE >= 11 && WORKSPACE <= 20 )); then
  MON_NAME="DP-1 (2560x1440 center monitor)"
elif (( WORKSPACE >= 31 && WORKSPACE <= 40 )); then
  MON_NAME="DP-2 (1920x1080 left monitor)"
else
  MON_NAME="HDMI-A-1 (1920x1080 monitor)"
fi

mkdir -p "$PROFILE_DIR"

# Pass --class=studio404-qa + Omarchy Hyprland hl.dsp.exec_cmd rules so workspace, floating state,
# no focus stealing, and exact size are 100% deterministic regardless of where the cursor is.
CMD="\"$CHROME_BIN\" --class=studio404-qa --user-data-dir=\"$PROFILE_DIR\" --remote-debugging-port=${CDP_PORT} --window-size=${WIN_W},${WIN_H} --no-first-run --no-default-browser-check --new-window \"$URL\""
DISPATCH_CMD="hl.dsp.exec_cmd($(jq -Rn --arg c "$CMD" '$c'), { workspace = \"${WORKSPACE} silent\", float = true, no_initial_focus = true, size = { ${WIN_W}, ${WIN_H} } })"
hyprctl dispatch "$DISPATCH_CMD" >/dev/null

# Wait briefly for Chrome window registration and verify placement
sleep 1.2
python3 - "$WORKSPACE" "$WIN_W" "$WIN_H" "$MON_NAME" "$DESK_NUM" "$CDP_PORT" <<'PY'
import json, subprocess, sys
ws_id, w, h, mon_name, desk_num, port = sys.argv[1:]
clients_raw = subprocess.check_output(["hyprctl", "clients", "-j"], text=True)
clients = json.loads(clients_raw)
qa = [c for c in clients if "studio404-qa" in (c.get("class") or "") or int(c.get("workspace", {}).get("id", -1)) == int(ws_id)]
if qa:
    c = qa[-1]
    print(f"QA Browser ready -> {mon_name} · Desk {desk_num} (Hyprland workspace {ws_id}, class={c.get('class')}, floating={c.get('floating')}, size={c.get('size')}, cdp=127.0.0.1:{port})")
    print(f"Where to find it: click Desk {desk_num} on {mon_name.split()[0]}'s top bar (or focus {mon_name.split()[0]} and press Super+{desk_num}).")
else:
    print(f"QA Browser launched on {mon_name} · Desk {desk_num} (workspace {ws_id}, size {w}x{h}, cdp=127.0.0.1:{port}).")
PY
