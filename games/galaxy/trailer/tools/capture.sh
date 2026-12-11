#!/usr/bin/env bash
# One capture scene at low priority, one heavy job at a time across every shell (the render lock shared with the
# Remotion scripts), then encoded to public/footage/<name>.mp4.
#   tools/capture.sh <arena|ui> <scene> [frames-folder-to-encode...]
# Settings go in the environment: VITE_FRAMES, VITE_EPOCH, CAPTURE_PORTRAIT=1, CAPTURE_SCALE=1.5…
# Example: VITE_FRAMES=60 tools/capture.sh arena s3-frost
set -euo pipefail
cd "$(dirname "$0")/.."
kind="$1"; scene="$2"; shift 2
mkdir -p out
source tools/lock.sh
take_lock
echo "capture: $kind/$scene"
export VITE_SCENE="$scene"
(cd .. && MSYS_NO_PATHCONV=1 cmd /c start "" /low /b /wait cmd /c pnpm -s exec vitest run --config trailer/capture/vitest.config.ts "trailer/capture/$kind.capture.tsx" < /dev/null)
for name in "${@:-$scene}"; do bash tools/encode.sh "$name"; done
