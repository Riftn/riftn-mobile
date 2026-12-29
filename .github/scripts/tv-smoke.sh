# Opens the app on a TV, walks the menu and plays a game with the remote.
set -u
mkdir -p shots
P=com.riftn.tv
key() { for k in "$@"; do adb shell input keyevent "$k"; sleep 0.6; done; }
shot() { adb exec-out screencap -p > "shots/$1.png"; }
adb install -r riftn-tv-amazon.apk || exit 1
adb logcat -c
adb shell monkey -p $P -c android.intent.category.LEANBACK_LAUNCHER 1
sleep 30; shot 01-home
key 21 21; sleep 2; shot 02-menu
for n in videos shorts live stages tv music games; do
  key 20; key 23; sleep 8; shot "03-$n"
  [ $n = games ] || { key 21 21; sleep 1; }
done
for g in 1 2 3 4 5 6; do
  key 23; sleep 30; shot "04-game$g-open"
  key 23; sleep 5; key 22 22 20; sleep 2; shot "05-game$g-play"
  key 4; sleep 3; shot "06-game$g-back"
  key 20 22; key 4 4 ; sleep 4; shot "07-game$g-after"
  adb shell am force-stop $P; adb shell monkey -p $P -c android.intent.category.LEANBACK_LAUNCHER 1; sleep 15
  key 21 21; key 20 20 20 20 20 20 20; key 23; sleep 8
  for s in $(seq 1 $g); do key 22; done
done
adb logcat -d > shots/logcat.txt
adb shell dumpsys package com.google.android.webview | grep -m2 versionName > shots/webview.txt
adb shell pidof $P || { echo "app not running"; exit 1; }
grep -A15 "FATAL EXCEPTION" shots/logcat.txt | head -40
! grep -A3 "FATAL EXCEPTION" shots/logcat.txt | grep -q "$P"
