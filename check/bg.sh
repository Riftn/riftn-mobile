#!/usr/bin/env bash
# bg.sh <theme>: what each thread costs while the app is in the background, by the page it was left on.
set -u
THEME=$1; PKG=io.dehub.mobile; A="adb shell -n"
mkdir -p shots; adb root >/dev/null; sleep 3; adb wait-for-device
$A wm density 320 >/dev/null
$A settings put system screen_off_timeout 1800000; $A settings put global hide_error_dialogs 1; $A svc power stayon true
$A settings put global cached_apps_freezer disabled
adb install -g -r ready.apk | tail -1
$A am start -n $PKG/.MainActivity >/dev/null; sleep 35; $A am force-stop $PKG; sleep 1
DB=/data/data/$PKG/databases/RKStorage
for KV in dehub.theme=$THEME dehub.winterNotice=1 riftn.xmasIntroSeen=2026 has_seen_onboarding=true; do
  $A "sqlite3 $DB \"INSERT OR REPLACE INTO catalystLocalStorage(key,value) VALUES('${KV%%=*}','${KV#*=}');\""
done
adb logcat -G 8M; adb logcat -v time > shots/log.txt &
snap() { P=$($A pidof $PKG | tr -d '\r'); $A "cat /proc/$P/task/*/stat 2>/dev/null" > $1; echo "$P" >> $1.pid; }
cat > diff.py <<'P'
import re,sys
def rd(f):
    o={}
    for l in open(f):
        m=re.match(r'(\d+) \((.*)\) (.*)',l)
        if m:
            p=m[3].split(); o[m[1]]=(m[2],int(p[11])+int(p[12]))
    return o
a,b=rd(sys.argv[1]),rd(sys.argv[2]); s=float(sys.argv[3])
r=sorted(((b[t][1]-a.get(t,(0,0))[1],b[t][0]) for t in b),reverse=True)
print(sys.argv[4],'total %.1f%% of a core'%(sum(x for x,_ in r)/s), ', '.join('%s %.1f'%(n,x/s) for x,n in r[:9] if x))
P
while IFS='|' read -r NAME URL; do
  $A am force-stop $PKG; sleep 1; $A am start -n $PKG/.MainActivity >/dev/null; sleep 22
  [ -n "$($A pidof $PKG)" ] || { adb logcat -d -b crash,main | grep -E "AndroidRuntime|ReactNativeJS|FATAL" | tail -60 | tee shots/crash.txt; exit 1; }
  [ -n "$URL" ] && { $A "am start -a android.intent.action.VIEW -d '$URL' $PKG" >/dev/null; sleep 16; }
  $A screencap -p /data/local/tmp/s.png; adb pull /data/local/tmp/s.png shots/$NAME.png >/dev/null
  snap a; sleep 10; snap b; python3 diff.py a b 10 "$NAME front" | tee -a shots/cpu.txt
  $A input keyevent 3; sleep 50
  snap a; sleep 45; snap b; python3 diff.py a b 45 "$NAME BACK " | tee -a shots/cpu.txt
  $A "dumpsys activity $PKG/.MainActivity" | grep -E "ExpoImage" > shots/$NAME-views.txt
  $A "dumpsys activity processes $PKG | grep -m3 -E 'curProcState|oom adj|mCurRawAdj'" >> shots/state.txt
  $A am start -n $PKG/.MainActivity >/dev/null; sleep 6; snap a; sleep 10; snap b; python3 diff.py a b 10 "$NAME again" | tee -a shots/cpu.txt
  $A screencap -p /data/local/tmp/s.png; adb pull /data/local/tmp/s.png shots/$NAME-again.png >/dev/null
  $A input swipe 360 1200 360 300 200; sleep 3; $A screencap -p /data/local/tmp/s.png; adb pull /data/local/tmp/s.png shots/$NAME-swiped.png >/dev/null
  $A input keyevent 4; sleep 3; $A screencap -p /data/local/tmp/s.png; adb pull /data/local/tmp/s.png shots/$NAME-back.png >/dev/null
done < check/plans/bg.txt
