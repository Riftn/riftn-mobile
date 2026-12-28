#!/usr/bin/env bash
# run.sh <theme>: installs the released app, waits for its update, opens each page.
set -u
THEME=$1
PKG=io.dehub.mobile
A="adb shell -n"
mkdir -p shots
adb root >/dev/null; sleep 3; adb wait-for-device
$A wm density 320 >/dev/null
# Lets web pages inside apps draw 3D here, as they do on a real phone (the themes' scenery).
$A "echo '_ --ignore-gpu-blocklist --enable-unsafe-swiftshader --use-gl=angle --use-angle=swiftshader' > /data/local/tmp/webview-command-line"
$A chmod 644 /data/local/tmp/webview-command-line
echo "webview: $($A dumpsys webviewupdate | grep -i 'Current WebView' | tr -d '\r') build $($A getprop ro.build.type)"
$A settings put system screen_off_timeout 1800000
$A settings put global hide_error_dialogs 1
$A svc power stayon true
$A getprop ro.product.cpu.abilist

# The system buttons, as on a real phone: gestural or threebutton. Off by default on this skin.
if [ -n "${NAV:-}" ]; then
  $A setprop qemu.hw.mainkeys 0
  $A setprop sys.boot_completed 0
  $A stop; sleep 3; $A start
  for i in $(seq 60); do [ "$($A getprop sys.boot_completed | tr -d '\r')" = 1 ] && break; sleep 2; done
  sleep 8
  $A cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.$NAV
  sleep 4; echo "nav: $NAV $($A cmd overlay list 2>/dev/null | grep -E '\[x\].*navbar' | tr -d '\r' | head -3)"
fi

shot() { $A screencap -p /data/local/tmp/s.png && adb pull /data/local/tmp/s.png "shots/$1.png" >/dev/null; }
open() { $A am start -W -a android.intent.action.VIEW -d "$1" $PKG 2>&1 | grep -E "TotalTime|Error" ; }
restart() { $A am force-stop $PKG; sleep 1; open dehub://app; }

# The emulator's arm translation gets random numbers wrong; see check/fixchip.py.
python3 check/fixchip.py app.apk fixed.apk
BT=$(ls -d $ANDROID_HOME/build-tools/* | sort -V | tail -1)
$BT/zipalign -f -p 4 fixed.apk aligned.apk
keytool -genkeypair -keystore k.jks -storepass android -keypass android -alias k -keyalg RSA -keysize 2048 -validity 100 -dname CN=check 2>/dev/null
$BT/apksigner sign --ks k.jks --ks-pass pass:android --out ready.apk aligned.apk
adb install -g -r ready.apk | tail -1
restart; sleep 60; shot 00-first
DB=/data/data/$PKG/databases/RKStorage
$A am force-stop $PKG; sleep 1
if [ "$THEME" != system ]; then
  $A "sqlite3 $DB \"INSERT OR REPLACE INTO catalystLocalStorage(key,value) VALUES('dehub.theme','$THEME');\""
fi
for KV in dehub.winterNotice=1 riftn.xmasIntroSeen=2026; do
  $A "sqlite3 $DB \"INSERT OR REPLACE INTO catalystLocalStorage(key,value) VALUES('${KV%%=*}','${KV#*=}');\""
done
# The update downloads on one start and runs on the next.
open dehub://app; sleep 60; restart; sleep 40; shot 01-home
echo "== updates on the phone"
UDB=$($A "find /data/data/$PKG -name '*.db' | grep -i -E 'expo|update'" | tr -d '\r' | head -1)
echo "$UDB"
$A "sqlite3 $UDB 'select hex(id), commit_time, status, last_accessed, successful_launch_count from updates order by commit_time desc;'" 2>&1 | head -5
$A "logcat -d -s ReactNativeJS:E AndroidRuntime:E" | tail -5

# Film our own build instead of the published update: same app, newer code.
if [ -f check/try.xz ] && [ "${OURS:-1}" = 1 ]; then
  xz -dk check/try.xz -c > try.hbc
  D=/data/data/$PKG/files/.expo-internal
  $A am force-stop $PKG
  adb push try.hbc /data/local/tmp/try.hbc | tail -1
  # Every app-code file (the only ones this big): the biggest is not always the one that runs.
  for F in $($A "find $D -type f -size +20000k" | tr -d '\r'); do echo "file $F"; $A "cat /data/local/tmp/try.hbc > $F"; done
  $A svc wifi enable; open dehub://app; sleep 25; shot 02-ours
  $A "logcat -d -s ReactNativeJS:E AndroidRuntime:E" | cut -c1-400 | tail -5
fi

if [ "${MODE:-pages}" = film ]; then
  $A am force-stop $PKG
  [ -n "${SEEN:-}" ] && $A "sqlite3 $DB \"INSERT OR REPLACE INTO catalystLocalStorage(key,value) VALUES('has_seen_onboarding','true');\""
  $A logcat -G 16M; $A logcat -c
  python3 check/film.py "$PLAN" 2>&1
  echo "== did the app stop by itself"
  $A "logcat -d -b events" | grep -aE "am_(proc_died|kill|crash|anr|low_memory|proc_start)" | grep -aE "$PKG|webview|am_low_memory" | cut -c1-240 | tail -30
  $A "logcat -d -b crash" | cut -c1-260 | tail -40
  $A "logcat -d -v time -s ReactNativeJS:V AndroidRuntime:E" | grep -v "translation.service" | cut -c1-600 > shots/app.log
  $A "logcat -d -v time" | grep -aE "MediaCodec|CCodec|Codec2|C2 *Soft|ExoPlayer|ReactNativeJS|SurfaceView|BufferQueue|skia|lowmem|Choreographer" | cut -c1-260 | tail -9000 > shots/media.log
  echo "== what the scenery said"; $A "logcat -d" | grep -aiE "chromium|webgl|cr_" | cut -c1-260 | sort -u -k6 | tail -40
  echo "== what the app said"; $A "logcat -d -s ReactNativeJS:V AndroidRuntime:E" | grep -v "translation.service" | cut -c1-420 | tail -260
  exit 0
fi

if [ "${MODE:-pages}" = links ]; then
  n=0
  try() { n=$((n+1)); echo "== $n $*"; $A logcat -c; "$@" 2>&1 | tail -8; sleep 14; shot "l$n"; $A "logcat -d -s ReactNativeJS ActivityTaskManager ReactNative" | cut -c1-220 | tail -12; }
  V="am start -W -a android.intent.action.VIEW -p $PKG -d"
  logs() { $A "logcat -d -s ReactNativeJS:V AndroidRuntime:E" | cut -c1-900 | grep -v "429\|Throttler" | tail -${1:-40}; }
  for WAY in "-a android.intent.action.MAIN -c android.intent.category.LAUNCHER" "" "-a android.intent.action.MAIN -c android.intent.category.LAUNCHER"; do
    n=$((n+1)); echo "== $n plain start [$WAY]"
    $A am force-stop $PKG; sleep 1; $A logcat -c
    $A am start -W $WAY -n $PKG/.MainActivity | grep -E "State|Total"; sleep 25; shot "p$n"; logs 60
    $A logcat -c; $A $V https://riftn.com/app/leaderboard >/dev/null; sleep 10; shot "p$n-link"; logs 20
    $A logcat -c; $A $V https://riftn.com/@maldoteth >/dev/null; sleep 10; shot "p$n-profile"; logs 20
  done
  echo "== opened by a link, then another"
  $A am force-stop $PKG; sleep 1; $A $V https://riftn.com/app/leaderboard >/dev/null; sleep 20; shot q0
  $A logcat -c; $A $V https://riftn.com/app/communities >/dev/null; sleep 10; shot q1; logs 20
  $A logcat -c; $A $V https://riftn.com/app/post/1 >/dev/null; sleep 10; shot q2; logs 20
  exit 0
fi

PART=${PART:-0}; PARTS=${PARTS:-1}; n=0
$A logcat -G 8M; $A logcat -c
while read -r -u 3 NAME LINK; do
  [ -z "$NAME" ] && continue
  n=$((n+1)); [ $((n % PARTS)) -eq "$PART" ] || continue
  $A log -t ReactNativeJS "== $NAME"
  $A am force-stop $PKG; open "$LINK" >/dev/null; sleep "${WAIT:-28}"
  shot "$NAME"
  $A input swipe 360 1250 360 250 300; sleep 2; shot "$NAME-b"
  $A pidof $PKG >/dev/null || { echo "!! the app closed on $NAME"; $A "logcat -d -s AndroidRuntime:E ReactNativeJS:E" | tail -8; restart; sleep 20; }
done 3< ${LIST:-check/pages.txt}
$A "logcat -d -v time -s ReactNativeJS:V AndroidRuntime:E" | grep -v "translation.service" | cut -c1-3000 > shots/app.log
grep -a "== \|film error\|FATAL" shots/app.log | grep -a -B1 "film error\|FATAL" | cut -c1-900 | tail -60
echo "done: $(ls shots | wc -l) pictures"
true
