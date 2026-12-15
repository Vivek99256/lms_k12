#!/bin/sh
out=$1; shift
npx remotion ffmpeg -y -loglevel error -i "$1" -i "$2" -i "$3" -i "$4" -filter_complex "[0]scale=960:540,pad=1920:1080:0:0[a];[1]scale=960:540[b];[2]scale=960:540[c];[3]scale=960:540[d];[a][b]overlay=960:0[t];[t][c]overlay=0:540[u];[u][d]overlay=960:540" "$out"
