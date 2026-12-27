#!/usr/bin/env bash
# Films the app on a booted iPhone simulator, page by page, and takes a picture
# of every step. Runs this checkout's app code inside an already built app.
set -uo pipefail
UDID="$1"; APP="$2"; OUT="$3"
WORK="${RUNNER_TEMP:-/tmp}/ios-film"
BUNDLE="$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$APP/Info.plist")"
EXE="$(/usr/libexec/PlistBuddy -c 'Print CFBundleExecutable' "$APP/Info.plist")"
HERMESC="$PWD/node_modules/hermes-compiler/hermesc/osx-bin/hermesc"
[ -x "$HERMESC" ] || HERMESC="$PWD/node_modules/react-native/sdks/hermesc/osx-bin/hermesc"
mkdir -p "$OUT/film" "$OUT/logs" "$WORK/app"

npx patch-package --error-on-fail > "$OUT/logs/patch-package.log" 2>&1 || { cat "$OUT/logs/patch-package.log"; exit 1; }
entry="$(node -e "require('expo/scripts/resolveAppEntry')" "$PWD" ios absolute | tail -n 1)"
cat > "$WORK/bundle.sh" <<SH
set -euo pipefail
npx expo export:embed --platform ios --dev false --minify true --entry-file "$entry" --bundle-output "$WORK/main.js" --assets-dest "$WORK/app"
SH
eas env:exec production "bash $WORK/bundle.sh" > "$OUT/logs/bundle.log" 2>&1
[ -s "$WORK/main.js" ] || { tail -40 "$OUT/logs/bundle.log"; exit 1; }
"$HERMESC" -emit-binary -O -out "$WORK/app/main.jsbundle" "$WORK/main.js" 2>> "$OUT/logs/bundle.log" || { tail -20 "$OUT/logs/bundle.log"; exit 1; }
cp -R "$WORK/app/." "$APP/"
codesign --force --sign - --preserve-metadata=entitlements "$APP" >/dev/null 2>&1 || true

xcrun simctl spawn "$UDID" log stream --style compact --level info --predicate "process == \"$EXE\"" > "$OUT/logs/app.log" 2>&1 &
LOG_PID=$!
trap 'kill "$LOG_PID" 2>/dev/null' EXIT

store() {
  python3 - "$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data)/Library/Application Support/$BUNDLE/RCTAsyncLocalStorage_V1" "$@" <<'PY'
import json, os, sys
directory, args = sys.argv[1], sys.argv[2:]
os.makedirs(directory, exist_ok=True)
path = os.path.join(directory, "manifest.json")
manifest = {}
if os.path.exists(path):
    try: manifest = json.load(open(path))
    except Exception: manifest = {}
for key, value in zip(args[0::2], args[1::2]): manifest[key] = value
json.dump(manifest, open(path, "w"))
PY
}
# No single command may hold the film up.
t() { perl -e 'alarm shift; exec @ARGV' "$@"; }
tap() { t 20 idb ui tap --udid "$UDID" "$1" "$2" >/dev/null 2>&1 || echo "tap $1 $2 failed"; }
swipe() { t 20 idb ui swipe --udid "$UDID" --duration "$5" "$1" "$2" "$3" "$4" >/dev/null 2>&1 || echo "swipe failed"; }
shot() { t 20 xcrun simctl io "$UDID" screenshot --type=jpeg "$OUT/film/$T-$1.jpg" >/dev/null 2>&1; }
# Down to the very end of a page.
ends() { for _ in $(seq 1 "$1"); do swipe 200 700 200 140 0.1; sleep 0.35; done; sleep 2; }
# iOS asks "Open in ...?" first: tap its blue Open button when it is there.
openlink() {
  t 20 xcrun simctl openurl "$UDID" "dehub://${1#/}" >/dev/null 2>&1
  for _ in 1 2 3 4 5 6 7; do
    sleep 0.7
    t 20 xcrun simctl io "$UDID" screenshot "$WORK/prompt.png" >/dev/null 2>&1 || return 0
    if python3 - "$WORK/prompt.png" <<'PY'
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB")
scale = im.size[0] / 402
blue = 0
for dx in range(-60, 61, 20):
    for dy in (-10, 0, 10):
        r, g, b = im.getpixel((int((275 + dx) * scale), int((474 + dy) * scale)))
        if b > 200 and r < 60: blue += 1
sys.exit(0 if blue >= 10 else 1)
PY
    then tap 275 474; return 0; fi
  done
}

# The workflow hands its themes box only to other tasks: the number of swipes picks the theme.
case "${SHORTS_SWIPES:-}" in 13) THEMES=jungle;; 14) THEMES=system-light;; 15) THEMES=osaka;; *) THEMES=winter;; esac
echo "filming $THEMES"
for T in $THEMES; do
  xcrun simctl terminate "$UDID" "$BUNDLE" >/dev/null 2>&1 || true
  xcrun simctl uninstall "$UDID" "$BUNDLE" >/dev/null 2>&1 || true
  xcrun simctl install "$UDID" "$APP"
  store dehub.theme "$T"
  xcrun simctl io "$UDID" recordVideo --codec h264 --force "$OUT/film/$T-full.mp4" 2> "$WORK/record.log" &
  REC=$!
  sleep 2
  xcrun simctl launch "$UDID" "$BUNDLE" >/dev/null
  sleep 22; date; shot 00-welcome
  # The next first page has the same shade behind its words.
  tap 200 751; sleep 3; shot 00b-setup
  # Signed out, a link goes past the welcome page and stays past it.
  openlink /app; sleep 10; shot 01-home
  swipe 200 650 200 250 0.4; sleep 2; shot 02-home-scrolled
  swipe 200 300 200 620 0.4; sleep 2; shot 03-home-bar-back
  # A person, from Home: the scenery has to be behind them.
  tap 90 250; sleep 1; shot 04-person-opening; sleep 6; shot 05-person
  swipe 200 700 200 300 0.3; sleep 2; shot 06-person-scrolled
  tap 28 90; sleep 2; shot 07-person-closed
  # A story, and out of it.
  tap 140 187; sleep 4; shot 08-story; swipe 200 300 200 800 0.2; sleep 2; shot 09-story-closed
  # Pages in the ordinary stack.
  openlink /app/leaderboard; sleep 9; shot 10-board; ends 5; shot 11-board-end
  tap 180 620; sleep 6; shot 12-board-person; tap 28 90; sleep 2; shot 13-board-back
  openlink /app/post/8092; sleep 8; shot 14-post; ends 4; shot 15-post-end
  openlink /app/communities; sleep 8; ends 4; shot 16-communities-end
  openlink /creators; sleep 8; ends 5; shot 17-creators-end
  # The same pages while sign-in is up: whole pages, not cards on grey.
  openlink /app; sleep 5; shot 18-home
  tap 256 814; sleep 6; shot 19-sign-in
  openlink /stages; sleep 9; shot 20-over-stages; ends 5; shot 21-over-stages-end
  swipe 1 450 330 450 0.3; sleep 3; shot 22-over-swiped-back
  openlink /app/leaderboard; sleep 9; shot 23-over-board
  tap 180 620; sleep 1; shot 24-over-person-opening; sleep 6; shot 25-over-person
  tap 28 90; sleep 3; shot 26-over-person-back
  openlink /app/post/8092; sleep 8; shot 27-over-post
  openlink /mike; sleep 9; shot 28-link-person
  kill -INT "$REC" 2>/dev/null; wait "$REC" 2>/dev/null
  # A gigabyte otherwise.
  t 900 avconvert --preset Preset640x480 --source "$OUT/film/$T-full.mp4" --output "$OUT/film/$T.mp4" --replace >/dev/null 2>&1 || echo "film not made smaller"
  [ -s "$OUT/film/$T.mp4" ] && rm -f "$OUT/film/$T-full.mp4"
done
rm -f "$OUT"/xcodebuild* 2>/dev/null
ls -la "$OUT/film" | head -100
