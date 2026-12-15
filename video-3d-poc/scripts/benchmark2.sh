#!/bin/sh
# v2 benchmark: cold segment renders of the sample scenes, warm re-run (cache hits), tier slices on both GL modes. 1 Hz CPU/memory sampler.
cd "$(dirname "$0")/.."
B=out/v2/bench
run_one() {
  name=$1; shift
  powershell -NoProfile -File scripts/sample.ps1 "$B/$name.csv" "$B/$name.stop" &
  sampler=$!
  sleep 6
  start=$(date +%s)
  "$@" > "$B/$name.log" 2>&1
  code=$?
  end=$(date +%s)
  : > "$B/$name.stop"
  wait $sampler
  echo "$name exit=$code wall=$((end-start))s" >> $B/summary.txt
}
S=s5,s11,s15,s18
run_one v2_cold_high_angle node scripts/render2.mjs segment --scene $S --quality high --gl angle
run_one v2_warm_cache node scripts/render2.mjs segment --scene $S --quality high --gl angle
run_one v2_slice_high_angle node scripts/render2.mjs segment --scene s11 --quality high --gl angle --frames 300-389
run_one v2_slice_low_angle node scripts/render2.mjs segment --scene s11 --quality low --gl angle --frames 300-389
run_one v2_slice_high_swangle node scripts/render2.mjs segment --scene s11 --quality high --gl swangle --frames 300-389
run_one v2_slice_medium_swangle node scripts/render2.mjs segment --scene s11 --quality medium --gl swangle --frames 300-389
run_one v2_slice_low_swangle node scripts/render2.mjs segment --scene s11 --quality low --gl swangle --frames 300-389
echo ALLDONE >> $B/summary.txt
