#!/usr/bin/env bash
set -euo pipefail
UDID="$1"
APP="$2"
OUT="$3"
BUNDLE="$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$APP/Info.plist")"
mkdir -p "$OUT/shots"
: > "$OUT/results.txt"
printf 'step\tlabel\tready_s\tsaved_s\n' > "$OUT/timings.tsv"
DOCS="$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data)/Documents"
mkdir -p "$DOCS"
: > "$DOCS/next.txt"
movie=""
stop_movie() {
  if [[ -n "$movie" ]]; then
    kill -INT "$movie" || true
    wait "$movie" || true
    movie=""
  fi
}
trap stop_movie EXIT
xcrun simctl launch "$UDID" "$BUNDLE"
last=""
for ((step=0; step<=384; step++)); do
  for ((attempt=0; attempt<1200; attempt++)); do
    label="$(cat "$DOCS/ready.txt" 2>/dev/null || true)"
    if [[ -n "$label" && "$label" != "$last" ]]; then break; fi
    sleep 0.1
  done
  if [[ -z "$label" || "$label" == "$last" ]]; then
    echo "Did not reach step $step" >&2
    xcrun simctl io "$UDID" screenshot "$OUT/shots/stopped.png" || true
    xcrun simctl spawn "$UDID" log show --last 1m --predicate "process == 'DeHub' AND messageType == error" | tail -25
    exit 1
  fi
  if [[ "$label" == done ]]; then
    test "$step" = 384
    test "$(sort -u "$OUT/results.txt" | wc -l | tr -d ' ')" = 384
    exit 0
  fi
  [[ "$label" =~ ^[a-z0-9_-]+$ ]]
  ready_s=$SECONDS
  if [[ "$label" == *_tv_entry ]]; then
    stop_movie
    xcrun simctl io "$UDID" recordVideo --codec=h264 "$OUT/$label.mov" &
    movie=$!
  fi
  xcrun simctl io "$UDID" screenshot --type=jpeg "$OUT/shots/$label.jpg"
  test -s "$OUT/shots/$label.jpg"
  echo "$label" >> "$OUT/results.txt"
  printf '%s\t%s\t%s\t%s\n' "$step" "$label" "$ready_s" "$SECONDS" >> "$OUT/timings.tsv"
  last="$label"
  printf '%s' "$label" > "$DOCS/next.tmp"
  mv "$DOCS/next.tmp" "$DOCS/next.txt"
done
exit 1
