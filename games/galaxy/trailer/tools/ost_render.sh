#!/usr/bin/env bash
# The OST loop end to end (from games/galaxy/trailer): 1800 PNG frames at low priority, the MP4 and a copy with the
# loop played three times to check the joins. Holds the same render lock as tools/ost_still.sh.
#   tools/ost_render.sh [concurrency=3]
set -euo pipefail
cd "$(dirname "$0")/.."
conc="${1:-3}"
frames=out/ost/frames
video=out/ost/galaxy-survivor-ost-club-1080.mp4
mkdir -p out/ost
lock=out/ost/.render-lock
until mkdir "$lock" 2>/dev/null; do sleep 3; done
trap 'rmdir "$lock" 2>/dev/null || true' EXIT
rm -rf "$frames"
mkdir -p "$frames"
echo "ost_render: frames (concurrency $conc, low priority)"
MSYS_NO_PATHCONV=1 cmd /c start "" /low /b /wait cmd /c npx remotion render src/index.ts OstLoop "$frames" --sequence --image-format=png --image-sequence-pattern="f-[frame].[ext]" --concurrency="$conc" --log=error < /dev/null
n=$(ls "$frames" | wc -l)
[ "$n" -eq 1800 ] || { echo "ost_render: expected 1800 frames, got $n" >&2; exit 1; }
first=$(ls "$frames" | head -1)
pad=$(( ${#first} - 6 ))   # f-0000.png
echo "ost_render: encoding ($n frames)"
MSYS_NO_PATHCONV=1 cmd /c start "" /low /b /wait cmd /c ffmpeg -y -hide_banner -loglevel error -framerate 60 -i "$frames/f-%0${pad}d.png" \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -c:v libx264 -preset slow -tune animation -crf 12 -maxrate 20M -bufsize 40M \
  -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -g 120 -an -movflags +faststart -threads 4 "$video" < /dev/null
ffmpeg -y -hide_banner -loglevel error -stream_loop 2 -i "$video" -c copy out/ost/loop-x3.mp4 < /dev/null
ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=codec_name,profile,pix_fmt,width,height,r_frame_rate,nb_read_frames,color_space -show_entries format=duration,size,bit_rate -of default=nw=1 "$video"
echo "ost_render: $video"
