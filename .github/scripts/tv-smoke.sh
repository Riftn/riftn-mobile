# Opens the Amazon app on a TV, plays games with the remote and tries email sign-in.
# This version has no Live TV row: Home, Videos, Shorts, Live, Stages, Music, Games, Search, Themes, Sign in.
set -u
mkdir -p shots
P=com.riftn.tv
key() { for k in "$@"; do adb shell input keyevent "$k"; sleep 0.8; done; }
shot() { adb exec-out screencap -p > "shots/$1.png"; }
start() { adb shell am force-stop $P; adb shell monkey -p $P -c android.intent.category.LEANBACK_LAUNCHER 1 >/dev/null; sleep 20; }
down() { for i in $(seq 1 "$1"); do key 20; done; }
bad=0
adb install -r riftn-tv-amazon.apk || exit 1
adb logcat -c
start; shot 01-home
key 21 21; shot 02-menu
for g in 0 1 2 3; do
  [ $g = 0 ] || { start; key 21 21; }
  down 6; key 23; sleep 8
  for s in $(seq 1 $g); do key 22; done
  shot "1$g-a-list"
  key 23; sleep 75; shot "1$g-b-open"
  n=$(adb shell dumpsys activity top | grep -c "WebView{")
  echo "game $g web views: $n"; [ "$n" -gt 0 ] || bad=1
  key 23; sleep 10; key 22 22 20 23; sleep 3; shot "1$g-c-play"
  key 4; sleep 3; shot "1$g-d-back"
done
for g in 5 6; do
  start; key 21 21; down 6; key 23; sleep 8; key 20
  for s in $(seq 1 $((g - 4))); do key 22; done
  key 23; sleep 40; shot "1$g-b-open"; key 23; sleep 8; shot "1$g-c-play"
done
start; key 21 21; down 9; key 23; sleep 6; shot 20-signin
key 20 23; sleep 5; shot 21-email
adb shell input text "nobody-tv-check@example.com"; sleep 2; shot 22-typed
key 66; sleep 8; shot 23-answer
key 4; sleep 3; shot 24-back
adb logcat -d > shots/logcat.txt
adb shell dumpsys webviewupdate | grep -i "current webview" | tee shots/webview.txt
adb shell pidof $P || { echo "app not running"; bad=1; }
grep -A2 "FATAL EXCEPTION" shots/logcat.txt | grep "Process: $P" && bad=1
echo "freezes:"; grep "ANR in" shots/logcat.txt | cut -c1-120
exit $bad
