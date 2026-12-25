#!/usr/bin/env bash
# run.sh <theme>: installs the released app, waits for its update, opens each page.
set -u
THEME=$1
PKG=io.dehub.mobile
A="adb shell -n"
mkdir -p shots
adb root >/dev/null; sleep 3; adb wait-for-device
$A wm density 320 >/dev/null
$A settings put system screen_off_timeout 1800000
$A svc power stayon true
$A getprop ro.product.cpu.abilist

shot() { $A screencap -p /data/local/tmp/s.png && adb pull /data/local/tmp/s.png "shots/$1.png" >/dev/null; }
open() { $A am start -W -a android.intent.action.VIEW -d "$1" $PKG 2>&1 | grep -E "TotalTime|Error" ; }
restart() { $A am force-stop $PKG; sleep 1; open dehub://app; }

adb install -g -r app.apk | tail -1
restart; sleep 60; shot 00-first
DB=/data/data/$PKG/databases/RKStorage
$A am force-stop $PKG; sleep 1
if [ "$THEME" != winter ]; then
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

if [ "${MODE:-pages}" = wall ]; then
  # Runs a not-yet-published copy of the app code in place of the update.
  xz -dk check/try.xz -c > try.hbc
  F=$($A "ls -S /data/data/$PKG/files/.expo-internal | head -1" | tr -d '\r'); echo "file $F"
  $A "ls -laS /data/data/$PKG/files/.expo-internal | head -3"
  $A am force-stop $PKG
  adb push try.hbc /data/local/tmp/try.hbc | tail -1
  $A "cat /data/local/tmp/try.hbc > /data/data/$PKG/files/.expo-internal/$F"
  say() { $A "logcat -d -s ReactNativeJS:E AndroidRuntime:E" | cut -c1-3500 | grep -v "	at \|429" | tail -${1:-20}; }
  for i in 1 2; do
    $A am force-stop $PKG; sleep 1; $A logcat -c
    $A am start -W -n $PKG/.MainActivity | grep -E "State|Total"; sleep 18; shot "ours-$i"
    echo "== ours $i"; say 30
  done
  V="am start -W -a android.intent.action.VIEW -p $PKG -d"
  $A am force-stop $PKG; sleep 1; $A logcat -c; $A $V https://riftn.com/app/leaderboard >/dev/null; sleep 15; shot q0; echo "== q0"; say
  k=0
  for L in https://riftn.com/app/communities https://riftn.com/app/post/1 https://riftn.com/app/governance dehub://app/leaderboard; do
    k=$((k+1)); $A logcat -c; $A $V $L | grep -E "Warn|State|Activity"; sleep 8; shot "q$k"; echo "== q$k $L"; say
  done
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
while read -r -u 3 NAME LINK; do
  [ -z "$NAME" ] && continue
  n=$((n+1)); [ $((n % PARTS)) -eq "$PART" ] || continue
  $A am force-stop $PKG; open "$LINK" >/dev/null; sleep "${WAIT:-7}"
  shot "$NAME"
  $A input swipe 360 1250 360 250 300; sleep 2; shot "$NAME-b"
  $A pidof $PKG >/dev/null || { echo "!! the app closed on $NAME"; $A "logcat -d -s AndroidRuntime:E ReactNativeJS:E" | tail -8; restart; sleep 20; }
done 3< check/pages.txt
echo "done: $(ls shots | wc -l) pictures"
true
