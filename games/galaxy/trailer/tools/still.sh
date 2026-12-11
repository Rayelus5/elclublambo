#!/usr/bin/env bash
# One still of any composition at low priority, behind the shared render lock.
#   tools/still.sh <Composition> <out.png> [frame] [props.json]
# Example: tools/still.sh Temporada3 out/s3/t-0960.png 960
set -euo pipefail
cd "$(dirname "$0")/.."
comp="$1"; out="$2"; frame="${3:-0}"; props="${4:-}"
mkdir -p "$(dirname "$out")"
source tools/lock.sh
take_lock
args=(remotion still src/index.ts "$comp" "$out" --frame="$frame" --concurrency=1 --log=error)
[ -n "$props" ] && args+=(--props="$props")
MSYS_NO_PATHCONV=1 cmd /c start "" /low /b /wait cmd /c npx "${args[@]}" < /dev/null
[ -f "$out" ] || { echo "still: no output at $out" >&2; exit 1; }
echo "still: $out"
