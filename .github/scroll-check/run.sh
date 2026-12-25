#!/usr/bin/env bash
# run.sh <theme>: installs each app build in out/, scrolls Home, prints frame times.
set -u
THEME=${1:-winter}
MODE=${2:-feed}
PKG=io.dehub.mobile
HERE=.github/scroll-check
mkdir -p shots
A="adb shell"
adb root >/dev/null; sleep 3; adb wait-for-device
$A wm size; $A wm density 160 >/dev/null
$A settings put global window_animation_scale 1
$A settings put system screen_off_timeout 1800000
$A svc power stayon true
read -r W H < <($A wm size | tail -1 | grep -oE '[0-9]+x[0-9]+' | tr x ' ')
X=$((W/2)); LO=$((H*72/100)); HI=$((H*28/100))

shot() {
  $A screencap -p /data/local/tmp/s.png && adb pull /data/local/tmp/s.png "shots/$1.png" | tail -1
}
alive() {
  adb get-state >/dev/null 2>&1 && return 0
  echo "!! the phone is gone at: $1 ($(date +%T))"
  free -m | head -2; df -h / | tail -1
  pgrep -a qemu | cut -c1-120 || echo "emulator process has ended"
  sudo dmesg | tail -8
  exit 0
}
fling() { $A input swipe $X $LO $X $HI "$1"; }

open_app() {
  $A am force-stop $PKG; sleep 1
  $A am start -W -a android.intent.action.VIEW -d dehub://app $PKG | grep TotalTime
}

prepare() {
  adb uninstall $PKG >/dev/null 2>&1
  adb install -g -r "out/$1.apk" | tail -1
  open_app; sleep 25; shot "$1-first"
  $A am force-stop $PKG; sleep 1
  DB=/data/data/$PKG/databases/RKStorage
  for KV in "dehub.theme=$THEME" "dehub.winterNotice=1" "riftn.xmasIntroSeen=2026"; do
    $A "sqlite3 $DB \"INSERT OR REPLACE INTO catalystLocalStorage(key,value) VALUES('${KV%%=*}','${KV#*=}');\""
  done
  # No newer version of the app may land halfway.
  $A "iptables -A OUTPUT -d u.expo.dev -j DROP" 2>/dev/null
  open_app; sleep 25; shot "$1-home"
}

trace_start() {
  $A rm -f /data/misc/perfetto-traces/s.pb
  adb push $HERE/trace.cfg /data/local/tmp/trace.cfg >/dev/null
  $A "cat /data/local/tmp/trace.cfg | perfetto --txt -c - -o /data/misc/perfetto-traces/s.pb --background" >/dev/null; sleep 1.2
}
trace_stop() {
  $A "pkill -INT perfetto" ; sleep 2.5
  $A chmod 644 /data/misc/perfetto-traces/s.pb; adb pull /data/misc/perfetto-traces/s.pb "shots/$1.pb" | tail -1
}

measure() { # <build> <round>
  local n
  for n in long fast; do
    # Home again, so whatever the last swipes opened is undone.
    $A am start -W -a android.intent.action.VIEW -d dehub://app $PKG >/dev/null; sleep 1.5
    trace_start
    case $n in
      long) for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do fling 90; sleep 1.5; done;;
      fast) for _ in 1 2 3 4 5 6; do fling 90; sleep 0.35; done; sleep 1.5;;
      slow) for _ in 1 2 3; do fling 1500; sleep 0.3; done;;
      stop) for _ in 1 2 3 4; do fling 90; sleep 0.25; $A input swipe $X $((H/2)) $X $((H/2)) 60; sleep 0.5; done;;
      natural) for _ in 1 2 3; do fling 90; sleep 3; done;;
    esac
    trace_stop "$1-$2-$n"
    alive "$1 $2 $n"
    [ "$2" = 1 ] && shot "$1-$n"
  done
}

# How often a list runs out of posts under a flick (variants log SCROLLEND lines).
measure_ends() { # <build> <round>
  local n L
  for n in strong hard; do
    # Opened from nothing, so the list has only its first posts.
    $A am force-stop $PKG; sleep 1
    $A am start -W -a android.intent.action.VIEW -d dehub://usd $PKG >/dev/null; sleep 12
    $A logcat -c
    case $n in
      strong) for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do fling 90; sleep 0.8; done;;
      hard) for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do fling 55; sleep 0.6; done;;
    esac
    sleep 2.5
    $A logcat -d -s ReactNativeJS:W | grep -o 'SCROLLEND.*' > "shots/$1-$2-$n.txt"
    echo "$1 $2 $n: end hit $(grep -c hit "shots/$1-$2-$n.txt") times, went $(grep pos "shots/$1-$2-$n.txt" | awk '{if($3>m)m=$3}END{print m}')"
    echo "   $1 $2 $n: $(grep -c stall "shots/$1-$2-$n.txt") stalls, $(grep pos "shots/$1-$2-$n.txt" | tail -1)"
    [ "$2" = 1 ] && shot "$1-$n-ends"
    alive "$1 $2 $n"
  done
}

# The pretend live chat (variants/chat*.patch): a new line lands every half second.
drag() { $A input swipe $X "$1" $X "$2" "$3"; }
measure_chat() { # <build> <round>
  local n UP=$((H*58/100)) DOWN=$((H*84/100))
  for n in follow slowback flingback reading return; do
    trace_start
    case $n in
      follow) sleep 4;;
      slowback) for _ in 1 2 3; do drag $UP $DOWN 1200; sleep 0.4; done;;
      flingback) for _ in 1 2 3; do drag $UP $DOWN 90; sleep 1.6; done;;
      reading) shot "$1-$2-read-a"; sleep 3; shot "$1-$2-read-b";;
      return) for _ in 1 2 3 4 5 6 7 8; do drag $DOWN $UP 90; sleep 0.5; done; sleep 2; shot "$1-$2-back";;
    esac
    trace_stop "$1-$2-$n"
    alive "$1 $2 $n"
  done
}

if [ "$MODE" = frost ]; then
  adb install -g -r out/frost.apk | tail -1
  $A am start -W -n $PKG/.MainActivity | grep TotalTime; sleep 12; shot start
  $A screenrecord --bit-rate 12000000 --time-limit 60 /data/local/tmp/f.mp4; adb pull /data/local/tmp/f.mp4 shots/f.mp4 | tail -1
  $A logcat -d -s ReactNativeJS:W AndroidRuntime:E | tail -5; exit 0
fi

BUILDS=$(cd out && ls *.apk | sed 's/\.apk//' | sort)
for R in 1 2 3; do
  for B in $BUILDS; do
    echo "== $B round $R"
    [ "$R" = 1 ] || true
    prepare "$B"
    if [ "$MODE" = ends ]; then measure_ends "$B" "$R"; continue; fi
    if [ "$MODE" = chat ]; then measure_chat "$B" "$R"; continue; fi
    # Once down and back, so both builds measure pictures that are already here.
    alive "opened $B"
    for I in 1 2 3 4 5 6 7 8; do fling 110; sleep 1.2; [ -n "${EACH:-}" ] && shot "$B-warm-$I"; done
    alive "warmed up $B"
    $A logcat -d -s ReactNativeJS:W AndroidRuntime:E | tail -5
    measure "$B" "$R"
  done
done
python3 $HERE/read.py shots
rm -f shots/*-2-*.pb
true
