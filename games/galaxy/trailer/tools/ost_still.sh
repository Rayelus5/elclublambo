#!/usr/bin/env bash
# Renders one still of the OST loop at low priority, one render at a time across every shell (a lock folder), so
# parallel work never runs two Chromes at once.
#   tools/ost_still.sh <OstSheet|OstLoop> <out.png> [props.json] [frame]
# Example: tools/ost_still.sh OstSheet out/ost/sheet-a.png out/ost/props-a.json
set -euo pipefail
cd "$(dirname "$0")/.."
comp="$1"; out="$2"; props="${3:-}"; frame="${4:-0}"
mkdir -p out/ost "$(dirname "$out")"
lock=out/ost/.render-lock
waited=0
until mkdir "$lock" 2>/dev/null; do
  # A lock older than 6 minutes belongs to a render that died: take it.
  if [ -n "$(find "$lock" -maxdepth 0 -mmin +6 2>/dev/null)" ]; then rmdir "$lock" 2>/dev/null || true; continue; fi
  sleep 3; waited=$((waited + 3))
  if [ "$waited" -gt 900 ]; then echo "ost_still: waited 15 min for the render lock" >&2; exit 1; fi
done
trap 'rmdir "$lock" 2>/dev/null || true' EXIT
args=(remotion still src/index.ts "$comp" "$out" --frame="$frame" --concurrency=1 --log=error)
[ -n "$props" ] && args+=(--props="$props")
MSYS_NO_PATHCONV=1 cmd /c start "" /low /b /wait cmd /c npx "${args[@]}" < /dev/null
[ -f "$out" ] || { echo "ost_still: no output at $out" >&2; exit 1; }
echo "ost_still: $out"
