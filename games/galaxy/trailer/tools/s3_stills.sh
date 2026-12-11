#!/usr/bin/env bash
# Many stills from one bundle in one browser, behind the shared render lock (much faster than tools/still.sh each).
#   tools/s3_stills.sh <scale> <Comp>:<prefix>:<f,f,...> [...]     -> out/s3/<prefix>-<frame>.png
# Contact sheet: python -I tools/s3_sheet.py <out.png> <cols> <thumb-width> out/s3/<prefix>-*.png
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p out/s3
source tools/lock.sh
take_lock
MSYS_NO_PATHCONV=1 cmd /c start "" /low /b /wait cmd /c npx remotion bundle src/index.ts --out-dir=out/s3/bundle --log=error < /dev/null
MSYS_NO_PATHCONV=1 cmd /c start "" /low /b /wait cmd /c node tools/s3_stills.cjs out/s3/bundle out/s3 "$@" < /dev/null
