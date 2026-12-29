# An app from before the web view takes the newest update and still opens.
set -u
mkdir -p shots
P=com.riftn.tv
start() { adb shell monkey -p $P -c android.intent.category.LEANBACK_LAUNCHER 1 >/dev/null 2>&1; }
shot() { timeout 20 adb exec-out screencap -p > "shots/$1.png"; }
adb install -r "$(ls *.apk | head -1)" || exit 1
adb logcat -c; adb logcat > shots/logcat.txt &
start; sleep 75; shot 01-as-installed
adb shell am force-stop $P; sleep 2; start; sleep 35; shot 02-updated
adb shell am force-stop $P; sleep 2; start; sleep 35; shot 03-again
adb shell input keyevent 21; sleep 1; adb shell input keyevent 21; sleep 2; shot 04-menu
adb shell run-as $P ls files/.expo-internal 2>&1 | head
grep -iE "expo-?updates|dev.expo.updates" shots/logcat.txt | cut -c1-220 | tail -30
grep -iE "RNCWebView|ReactNativeJS" shots/logcat.txt | cut -c1-220 | tail -15
adb shell pidof $P || { echo "app not running"; exit 1; }
! grep -A3 "FATAL EXCEPTION" shots/logcat.txt | grep "$P"
