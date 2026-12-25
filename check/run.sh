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

if [ "${MODE:-pages}" = links ]; then
  n=0
  try() { n=$((n+1)); echo "== $n $*"; $A logcat -c; "$@" 2>&1 | tail -8; sleep 14; shot "l$n"; $A "logcat -d -s ReactNativeJS ActivityTaskManager ReactNative" | cut -c1-220 | tail -12; }
  V="am start -W -a android.intent.action.VIEW -p $PKG -d"
  try $A $V dehub://launch-early/on
  try $A $V dehub://app/leaderboard
  $A input keyevent HOME; sleep 3
  try $A $V dehub://launch-early/off
  $A input keyevent HOME; sleep 3
  try $A $V https://riftn.com/app/leaderboard
  $A am force-stop $PKG; sleep 1
  $A am start -W -n $PKG/.MainActivity >/dev/null; sleep 25
  try $A $V dehub://launch-early/on
  try $A $V https://riftn.com/app/leaderboard
  try $A $V https://riftn.com/@maldoteth
  $A dumpsys activity activities | grep -E "Hist|intent=|mResumed|topResumed" | head -20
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
