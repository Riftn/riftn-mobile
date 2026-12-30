# Plays games on a TV with little memory and reads what the app uses.
# GAMES holds name:row:column in the list the site has today.
set -u
exec </dev/null
mkdir -p shots
P=com.riftn.tv
sh_() { timeout 40 adb shell "$@"; }
key() { for k in "$@"; do sh_ input keyevent "$k"; sleep 0.8; done; }
shot() { timeout 30 adb exec-out screencap -p > "shots/$1.png"; }
sh_ cat /proc/meminfo | grep -E "MemTotal|MemAvailable"
timeout 180 adb install -r riftn-tv-amazon.apk || exit 1
adb logcat -c
for g in $GAMES; do
  IFS=: read -r n r c <<< "$g"
  sh_ am force-stop $P; sh_ monkey -p $P -c android.intent.category.LEANBACK_LAUNCHER 1 >/dev/null; sleep 25
  key 21 21 20 20 20 20 20 20 23; sleep 8
  for i in $(seq 1 "$r"); do key 20; done
  for i in $(seq 1 "$c"); do key 22; done
  shot "$n-1list"; key 23
  echo "opened $n at $(date +%T)"; t1=$SECONDS
  timeout 200 adb logcat -v time > "shots/$n-live.txt" 2>/dev/null &
  while [ $((SECONDS - t1)) -lt 120 ]; do
    sleep 5
    if ! timeout 10 adb get-state >/dev/null 2>&1; then
      echo "TEST TV DIED $((SECONDS - t1)) s after opening $n"; free -m | head -2; dmesg 2>/dev/null | tail -5
      echo "last lines:"; grep -iE "chromium|gles|egl|gralloc|emugl|goldfish|riftn|lowmem|ANR|fatal|webgl" "shots/$n-live.txt" | tail -40 | cut -c1-200
      exit 1
    fi
    [ $(( (SECONDS - t1) / 5 % 4 )) = 0 ] && { shot "$n-2s$((SECONDS - t1))"; echo "$((SECONDS - t1)) s: $(sh_ cat /proc/meminfo | grep MemAvailable), app $(sh_ pidof $P || echo GONE)"; }
  done
  key 23; sleep 4; key 23; sleep 4; key 23; sleep 20; shot "$n-3play"
  echo "== $n: web views $(sh_ dumpsys activity top | grep -c 'WebView{'), app $(sh_ pidof $P || echo GONE)"
  sh_ dumpsys -t 30 meminfo | grep -E "K: .*(riftn|webview|sandboxed)" | sort -u | head -4
  sh_ cat /proc/meminfo | grep MemAvailable
done
timeout 60 adb logcat -d > shots/logcat.txt
echo "closed for memory:"; grep -iE "lowmemorykiller|lmkd.*kill|Killing .*(riftn|webview)|rendering process|ANR in com.riftn|FATAL EXCEPTION" shots/logcat.txt | cut -c1-150 | tail -14
exit 0
