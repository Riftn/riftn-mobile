# Opens Games straight away and plays, keeping the device log on this machine.
set -u
mkdir -p shots
P=com.riftn.tv
alive() { timeout 5 adb shell echo ok >/dev/null 2>&1 && echo "$(date +%T) $1 alive" || { echo "$(date +%T) $1 DEVICE GONE"; pgrep -af qemu; free -m; dmesg 2>/dev/null | tail -5; exit 1; }; }
key() { for k in "$@"; do adb shell input keyevent "$k"; sleep 0.6; done; }
shot() { timeout 20 adb exec-out screencap -p > "shots/$1.png"; alive "$1"; }
adb install -r riftn-tv-test.apk || exit 1
adb logcat -c; adb logcat > shots/logcat.txt & 
adb shell dumpsys package com.google.android.webview | grep -m2 versionName | tee shots/webview.txt
adb shell monkey -p $P -c android.intent.category.LEANBACK_LAUNCHER 1 >/dev/null 2>&1
sleep 25; shot 01-home
if [ "$1" = idle ]; then for i in 1 2 3 4 5 6 7 8 9 10; do sleep 30; alive "idle$i"; done; exit 0; fi
key 21 21; key 20 20 20 20 20 20 20; key 23; sleep 3; alive open; sleep 6; shot 02-games
adb shell dumpsys meminfo $P | grep -E "TOTAL|Graphics" | head -4
# Faultline: second row, third card.
key 20 22 22; sleep 1; shot 03-faultline-card
key 23; sleep 5; alive opening; sleep 25; shot 04-faultline
key 23; sleep 4; key 21 21 20; sleep 2; shot 05-faultline-play
key 4; sleep 4; shot 06-back
key 21; sleep 1; key 23; sleep 30; shot 07-next-game
key 23; sleep 8; shot 08-next-play
adb shell pidof $P || { echo "app not running"; exit 1; }
! grep -A3 "FATAL EXCEPTION" shots/logcat.txt | grep "$P"
