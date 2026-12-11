#!/usr/bin/env bash
# The Season 3 trailer's music (public/s3/music.wav, never committed): the owner's track «7.boss&nova» cut on its
# grid (src/s3/beats.ts). 8–44 s then 92–114 s (each starts half a bar before a track bar, so the track's half-bar
# pickups, where the kick comes in, land on the trailer's downbeats), joined by a 20 ms crossfade that ends on the
# beat, a 0.25 s fade-in and a 2 s fade-out over the last bar. 48 kHz, 24-bit.
#   tools/s3_music.sh [source.wav]
set -euo pipefail
cd "$(dirname "$0")/.."
src="${1:-C:/Users/rayel/Desktop/galaxysurvivor_ost/7.boss&nova.wav}"
mkdir -p public/s3
ffmpeg -v error -y -i "$src" -filter_complex \
  "[0:a]atrim=start=8.000:end=44.000,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.25[a];[0:a]atrim=start=91.980:end=114.000,asetpts=PTS-STARTPTS[b];[a][b]acrossfade=d=0.020:c1=qsin:c2=qsin,afade=t=out:st=56.0:d=2.0,aresample=48000:resampler=soxr:precision=28[out]" \
  -map "[out]" -c:a pcm_s24le public/s3/music.wav
echo "s3_music: public/s3/music.wav $(ffprobe -v error -show_entries format=duration -of csv=p=0 public/s3/music.wav) s"
