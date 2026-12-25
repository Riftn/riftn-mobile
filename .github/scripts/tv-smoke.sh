# Runs the Amazon APK on a TV with every Google app switched off.
set -u
mkdir -p shots
P=com.riftn.tv
key() { for k in "$@"; do adb shell input keyevent "$k"; sleep 0.6; done; }
shot() { adb exec-out screencap -p > "shots/$1.png"; }
for g in com.google.android.gms com.google.android.gsf com.android.vending; do
  adb shell pm disable-user --user 0 $g || true
done
adb shell pm list packages -d | tee shots/disabled.txt
adb install -r riftn-tv-amazon.apk || exit 1
adb logcat -c
adb shell monkey -p $P -c android.intent.category.LEANBACK_LAUNCHER 1
sleep 25; shot 01-home
key 20 20; sleep 2; shot 02-rows
key 20 20 20; sleep 3; shot 03-more-rows
key 4; sleep 2; shot 04-back
adb shell am force-stop $P; adb shell monkey -p $P -c android.intent.category.LEANBACK_LAUNCHER 1; sleep 18
key 23; sleep 12; shot 05-player
key 23; sleep 1; shot 06-player-controls
key 85; sleep 2; key 85; sleep 2; shot 07-play-pause
key 22 22 22 22 22 22 22 22; sleep 1; shot 08-along-controls
key 4; sleep 3; shot 09-back-home
key 21 21; sleep 2; shot 10-menu
for n in videos shorts live stages music search themes account; do
  key 20; key 23; sleep 7; shot "11-$n"; key 21 21; sleep 1
done
key 3; sleep 3; shot 12-home-button
adb shell monkey -p $P -c android.intent.category.LEANBACK_LAUNCHER 1; sleep 4; shot 13-returned
adb logcat -d > shots/logcat.txt
adb shell dumpsys meminfo $P | head -40 > shots/memory.txt
adb shell pidof $P || { echo "app not running"; exit 1; }
if grep -E "FATAL EXCEPTION|Fatal signal" shots/logcat.txt | head; then grep -A15 "FATAL EXCEPTION" shots/logcat.txt | head -40; fi
! grep -A3 "FATAL EXCEPTION" shots/logcat.txt | grep -q "$P"
