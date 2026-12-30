# Plays the light games on a TV with little memory and reads what the app uses.
set -u
mkdir -p shots
P=com.riftn.tv
key() { for k in "$@"; do adb shell input keyevent "$k"; sleep 0.8; done; }
shot() { adb exec-out screencap -p > "shots/$1.png"; }
adb shell grep -E "MemTotal|MemAvailable" /proc/meminfo
adb install -r riftn-tv-amazon.apk || exit 1
adb logcat -c
# Name, row, column in the list the site has today.
for g in street-slayer:0:3 crownfall:1:0 tide-crown:1:1 faultline:1:2 jungle-trail:1:3; do
  IFS=: read -r n r c <<< "$g"
  adb shell am force-stop $P; adb shell monkey -p $P -c android.intent.category.LEANBACK_LAUNCHER 1 >/dev/null; sleep 25
  key 21 21 20 20 20 20 20 20 23; sleep 8
  for i in $(seq 1 "$r"); do key 20; done
  for i in $(seq 1 "$c"); do key 22; done
  shot "$n-list"; key 23; sleep 45; shot "$n-open"; key 23; sleep 10; shot "$n-play"
  echo "== $n: web views $(adb shell dumpsys activity top | grep -c 'WebView{'), app $(adb shell pidof $P || echo GONE)"
  adb shell dumpsys meminfo | grep -E "K: (com.riftn.tv|com.google.android.webview:sandboxed|com.android.webview)" | sort -u | head -4
  adb shell grep MemAvailable /proc/meminfo
done
adb logcat -d > shots/logcat.txt
echo "closed for memory:"; grep -iE "lowmemorykiller|lmkd.*kill|Killing .*(riftn|webview)|rendering process|ANR in com.riftn" shots/logcat.txt | cut -c1-150 | tail -12
exit 0
