#!/bin/sh
# Sequential timed runs with a 1 Hz CPU / memory sampler (system-wide CPU %, working set of node/chrome/ffmpeg processes).
cd "$(dirname "$0")/.."
run_one() {
  name=$1; shift
  powershell -NoProfile -File scripts/sample.ps1 "out/bench/$name.csv" "out/bench/$name.stop" &
  sampler=$!
  sleep 8
  start=$(date +%s)
  "$@" > "out/bench/$name.log" 2>&1
  code=$?
  end=$(date +%s)
  : > "out/bench/$name.stop"
  wait $sampler
  echo "$name exit=$code wall=$((end-start))s" >> out/bench/summary.txt
}
run_one baseline node ../video-engine/scripts/render.mjs --manifest data/baseline.manifest.json --public public --out out/baseline.mp4
run_one poc_full node scripts/render.mjs --out out/poc.mp4 --gl angle
run_one poc_angle_sample node scripts/render.mjs --out out/poc_angle_sample.mp4 --gl angle --frames 300-389
run_one poc_swangle_sample node scripts/render.mjs --out out/poc_swangle_sample.mp4 --gl swangle --frames 300-389
echo ALLDONE >> out/bench/summary.txt
