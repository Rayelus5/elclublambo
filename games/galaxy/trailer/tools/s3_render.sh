#!/usr/bin/env bash
# The Season 3 trailer end to end, one format: PNG frames at low priority, the audio rendered on its own and brought
# to -14 LUFS / -1 dBTP (two-pass loudnorm), then H.264 + AAC. Holds the shared render lock throughout.
#   tools/s3_render.sh <Temporada3|Temporada3V> <out.mp4> [concurrency=3]
# AUDIO_ONLY=1 keeps <out.mp4>'s picture and only redoes the sound (a new mix of sfx.json), in a minute or two.
set -euo pipefail
cd "$(dirname "$0")/.."
comp="$1"; video="$2"; conc="${3:-3}"
work="out/s3/render-$comp"
mkdir -p "$(dirname "$video")" out/s3
source tools/lock.sh
take_lock
audio_only="${AUDIO_ONLY:-0}"
if [ "$audio_only" = "1" ]; then [ -f "$video" ] || { echo "s3_render: AUDIO_ONLY needs $video" >&2; exit 1; }; fi
rm -rf "$work"; mkdir -p "$work/frames"
want=$(node -e "console.log(29*120)")
if [ "$audio_only" != "1" ]; then
echo "s3_render: $comp frames (concurrency $conc, low priority)"
MSYS_NO_PATHCONV=1 cmd /c start "" /low /b /wait cmd /c npx remotion render src/index.ts "$comp" "$work/frames" --sequence --image-format=png --image-sequence-pattern="f-[frame].[ext]" --concurrency="$conc" --log=error < /dev/null
n=$(ls "$work/frames" | wc -l)
[ "$n" -eq "$want" ] || { echo "s3_render: expected $want frames, got $n" >&2; exit 1; }
first=$(ls "$work/frames" | head -1)
pad=$(( ${#first} - 6 ))   # f-0000.png
fi
echo "s3_render: $comp audio"
MSYS_NO_PATHCONV=1 cmd /c start "" /low /b /wait cmd /c npx remotion render src/index.ts "$comp" "$work/mix.wav" --codec=wav --log=error < /dev/null
# Loudness: -14 LUFS with true peaks under -1 dBTP. Gain into a gentle limiter at -1.9 dBFS (AAC adds a few tenths) (a static loudnorm would
# push the peaks over), measured and corrected up to three times.
measure() { ffmpeg -hide_banner -nostats -i "$1" -af loudnorm=I=-14:TP=-1:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p'; }
field() { echo "$1" | sed -n "s/.*\"$2\" : \"\([^\"]*\)\".*/\1/p"; }
raw=$(measure "$work/mix.wav")
gain=$(python -c "print(round(-14 - float('$(field "$raw" input_i)') + 0.6, 2))")
for pass in 1 2 3; do
  ffmpeg -v error -y -i "$work/mix.wav" -af "volume=${gain}dB,alimiter=limit=0.80:attack=1:release=60:level=false:asc=1,aresample=48000:resampler=soxr" -c:a pcm_s24le "$work/mix-norm.wav"
  got=$(measure "$work/mix-norm.wav")
  i=$(field "$got" input_i); tp=$(field "$got" input_tp)
  echo "s3_render: loudness pass $pass gain ${gain} dB -> I=$i LUFS TP=$tp dBTP (mix was $(field "$raw" input_i) LUFS)"
  python -c "import sys; sys.exit(0 if abs(float('$i') + 14) <= 0.3 else 1)" && break
  gain=$(python -c "print(round($gain + (-14 - float('$i')) * 1.3, 2))")
done
if [ "$audio_only" = "1" ]; then
  echo "s3_render: new sound on the old picture"
  ffmpeg -y -hide_banner -loglevel error -i "$video" -i "$work/mix-norm.wav" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 320k -ar 48000 -shortest -movflags +faststart "$work/remux.mp4"
  mv -f "$work/remux.mp4" "$video"
else
echo "s3_render: encoding ($n frames)"
MSYS_NO_PATHCONV=1 cmd /c start "" /low /b /wait cmd /c ffmpeg -y -hide_banner -loglevel error -framerate 60 -i "$work/frames/f-%0${pad}d.png" -i "$work/mix-norm.wav" \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -c:v libx264 -profile:v high -preset slow -tune animation -crf 14 -maxrate 30M -bufsize 60M \
  -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -g 120 \
  -c:a aac -b:a 320k -ar 48000 -shortest -movflags +faststart -threads 4 "$video" < /dev/null
fi
ffmpeg -hide_banner -nostats -i "$video" -af loudnorm=I=-14:TP=-1:print_format=summary -f null - 2>&1 | grep -E "Input Integrated|Input True Peak" || true
ffprobe -v error -show_entries stream=codec_name,profile,pix_fmt,width,height,r_frame_rate,sample_rate,bit_rate -show_entries format=duration,size -of default=nw=1 "$video"
[ "${KEEP_FRAMES:-0}" = "1" ] || rm -rf "$work/frames"
echo "s3_render: $video"
