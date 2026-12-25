#!/usr/bin/env bash
# run.sh <theme>: opens feed videos in each build in out/ and films every opening and closing.
set -u
THEME=${1:-winter}
PKG=io.dehub.mobile
mkdir -p shots
A="adb shell"
adb root >/dev/null; sleep 3; adb wait-for-device
$A wm density 160 >/dev/null
$A settings put system screen_off_timeout 1800000
$A svc power stayon true
read -r W H < <($A wm size | tail -1 | grep -oE '[0-9]+x[0-9]+' | tr x ' ')
X=$((W/2))
shot() { $A screencap -p /data/local/tmp/s.png && adb pull /data/local/tmp/s.png "shots/$1.png" >/dev/null; }
open_app() { $A am force-stop $PKG; sleep 1; $A am start -W -a android.intent.action.VIEW -d dehub://app $PKG | grep TotalTime; }
box() { $A logcat -d -s ReactNativeJS:W | grep -o 'VIDEOBOX.*' | tail -1; }
film() { # <name> <x> <y>
  $A logcat -c; $A "screenrecord --bit-rate 12000000 --time-limit 9 /data/local/tmp/$1.mp4" & R=$!
  sleep 1.5; $A input tap "$2" "$3"; sleep 3.5; $A input keyevent 4; wait $R; sleep 0.5; $A "logcat -d -s ReactNativeJS:W | grep VPSTATE" > "shots/$1.txt"
  adb pull "/data/local/tmp/$1.mp4" "shots/$1.mp4" >/dev/null
}
for B in $(cd out && ls *.apk | sed 's/\.apk//' | sort); do
  adb uninstall $PKG >/dev/null 2>&1; adb install -g -r "out/$B.apk" | tail -1
  open_app; sleep 25; shot "$B-first"
  $A am force-stop $PKG; sleep 1
  DB=/data/data/$PKG/databases/RKStorage
  for KV in "dehub.theme=$THEME" "dehub.winterNotice=1" "riftn.xmasIntroSeen=2026"; do
    $A "sqlite3 $DB \"INSERT OR REPLACE INTO catalystLocalStorage(key,value) VALUES('${KV%%=*}','${KV#*=}');\""
  done
  $A "iptables -A OUTPUT -d u.expo.dev -j DROP" 2>/dev/null
  open_app; sleep 25; shot "$B-home"
  $A logcat -c; $A "screenrecord --bit-rate 12000000 --time-limit 9 /data/local/tmp/i.mp4" & R=$!
  sleep 1.5; $A am start -a android.intent.action.VIEW -d dehub://app/post/11372/info $PKG >/dev/null; sleep 3.5; $A input keyevent 4; wait $R; adb pull /data/local/tmp/i.mp4 "shots/$B-info.mp4" >/dev/null; sleep 2; shot "$B-afterinfo"
  N=0; LAST=
  for I in $(seq 1 60); do
    $A logcat -c; sleep 2.2
    BH=; ID=; Y=0; LEN=0
    read -r _ ID Y BH LEN _ < <(box) || true
    # The app measures below the status bar, 24 px down at this density.
    if [ -n "${BH:-}" ] && [ "$ID" != "$LAST" ] && [ "$(echo "${LEN:-0}" | tr -dc 0-9)" -gt 40 ] && [ "$Y" -gt 60 ] && [ $((Y + BH)) -lt $((H-50)) ]; then
      N=$((N+1)); LAST=$ID; echo "$B $N: $ID y=$Y h=$BH"; shot "$B-$N-before"
      film "$B-$N-text" 28 $((Y+BH+43)); sleep 6; film "$B-$N-text2" 28 $((Y+BH+43)); sleep 6; film "$B-$N-text3" 28 $((Y+BH+43)); sleep 1
      [ $N -ge 1 ] && break
    fi
    $A input swipe 14 $((H*60/100)) 14 $((H*47/100)) 500
  done
  $A logcat -d -s ReactNativeJS:E AndroidRuntime:E | tail -8
done
true
