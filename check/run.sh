#!/usr/bin/env bash
# run.sh <theme> <plan>: installs the profiled app, walks the plan, brings the recordings back.
set -u
THEME=$1; PLAN=$2; PKG=io.dehub.mobile; A="adb shell -n"
mkdir -p shots prof
adb root >/dev/null; sleep 3; adb wait-for-device
$A wm density 320 >/dev/null
$A settings put system screen_off_timeout 1800000; $A settings put global hide_error_dialogs 1; $A svc power stayon true
adb install -g -r ready.apk | tail -1
$A am start -n $PKG/.MainActivity >/dev/null; sleep 40; $A screencap -p /data/local/tmp/s.png; adb pull /data/local/tmp/s.png shots/00-first.png >/dev/null
$A am force-stop $PKG; sleep 1
DB=/data/data/$PKG/databases/RKStorage
for KV in dehub.theme=$THEME dehub.winterNotice=1 riftn.xmasIntroSeen=2026 has_seen_onboarding=true; do
  $A "sqlite3 $DB \"INSERT OR REPLACE INTO catalystLocalStorage(key,value) VALUES('${KV%%=*}','${KV#*=}');\""
done
$A am start -n $PKG/.MainActivity >/dev/null; sleep 45; $A am force-stop $PKG; sleep 1
$A "rm -rf /data/data/$PKG/cache/*.cpuprofile /data/data/$PKG/cache/*.txt; ls /data/data/$PKG/cache | head -30"
$A logcat -G 16M; $A logcat -c
$A am start -n $PKG/.MainActivity >/dev/null
python3 check/film.py "$PLAN" 2>&1
sleep 12
$A screencap -p /data/local/tmp/s.png; adb pull /data/local/tmp/s.png shots/zz-end.png >/dev/null
$A "logcat -d -v time -s ReactNativeJS:V AndroidRuntime:E" | cut -c1-700 > shots/app.log
for F in $(grep -aoE '\[prof\] slice [0-9]+ [^ ]+' shots/app.log | awk '{print $4}'); do adb pull "$F" prof/ >/dev/null 2>&1; done
ls -la prof | head -60; tail -5 shots/app.log; tar cJf shots/prof.tar.xz prof
true
