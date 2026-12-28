import subprocess as sp, sys, time, re, os, xml.etree.ElementTree as ET
os.makedirs('out', exist_ok=True)
P='io.dehub.mobile'
_run=sp.run
def _r(*a,**k):
    k.setdefault('timeout',150)
    try: return _run(*a,**k)
    except sp.TimeoutExpired:
        print('TIMEOUT',a[0][:4],flush=True); return sp.CompletedProcess(a[0],1,b'' if not k.get('text') else '',b'' if not k.get('text') else '')
import pathlib; LOG=pathlib.Path('/tmp/logcat.txt'); sp.Popen('adb logcat -b main,crash -v time | grep --line-buffered -E "AndroidRuntime|ReactNativeJS|SharedInbox|ShareTargets|lowmemory|ANR in" > /tmp/logcat.txt',shell=True)
def sh(c, t=60):
    try: return _run(['adb','shell',c],capture_output=True,text=True,timeout=t).stdout
    except sp.TimeoutExpired: return ''
def dump():
    open('out/log.txt','w').write(log())
def log(): return LOG.read_text(errors='replace') if LOG.exists() else ''
def shot(n):
    d=sp.run(['adb','exec-out','screencap','-p'],capture_output=True).stdout; open(f'out/{n}.png','wb').write(d)
def nodes():
    for _ in range(3):
        if sp.run(['adb','get-state'],capture_output=True,text=True).stdout.strip()!='device': print('EMULATOR GONE',flush=True); dump(); print('\n'.join(l for l in log().splitlines() if 'ReactNativeJS' in l or 'FATAL' in l)[-9000:],flush=True); sys.exit(1)
        sh('rm -f /sdcard/u.xml; uiautomator dump /sdcard/u.xml')
        x=sh('cat /sdcard/u.xml')
        try: return [n.attrib for n in ET.fromstring(x).iter('node')]
        except Exception: time.sleep(1)
    return []
def texts(): return [a.get('text') or a.get('content-desc') for a in nodes() if a.get('text') or a.get('content-desc')]
def find(rx):
    for a in nodes():
        if re.search(rx,(a.get('text') or '')+'|'+(a.get('content-desc') or '')):
            return [int(v) for v in re.findall(r'\d+',a['bounds'])]
def tap(rx, hold=False):
    b=find(rx)
    if not b: print('  not found:',rx, flush=True); return False
    x,y=(b[0]+b[2])//2,(b[1]+b[3])//2
    sh(f'input swipe {x} {y} {x} {y} 900' if hold else f'input tap {x} {y}'); time.sleep(2); return True
def say(n):
    shot(n); print(time.strftime('%X'), n, texts()[:40], flush=True)
sp.run('ffmpeg -loglevel error -y -f lavfi -i testsrc=s=800x600:d=1 -frames:v 1 beach.jpg; ffmpeg -loglevel error -y -f lavfi -i mandelbrot=s=800x600 -frames:v 1 pier.jpg; ffmpeg -loglevel error -y -f lavfi -i testsrc=s=480x640:d=3 -pix_fmt yuv420p clip.mp4; printf "%%PDF-1.4 test" > tickets.pdf',shell=True)
sh('settings put global hide_error_dialogs 1; settings put secure show_first_crash_dialog 0'); sh('wm density 280')
for k in range(6):
    r=sp.run(['adb','install','--no-streaming','-r','-g',sys.argv[1]],capture_output=True,text=True); print('install',k,r.returncode,(r.stdout+r.stderr)[-300:],flush=True)
    if r.returncode==0: break
    time.sleep(20)
else: sys.exit(1)
for f in ('beach.jpg','pier.jpg','clip.mp4','tickets.pdf'):
    sp.run(['adb','push',f,'/sdcard/Download/'+f]); sh(f'content call --uri content://media --method scan_file --arg /sdcard/Download/{f}')
for t in ('image/jpeg','video/mp4','application/pdf','text/plain','audio/mpeg'):
    for a in ('SEND','SEND_MULTIPLE'):
        print(a,t,'listed' if P in sh(f'cmd package query-activities --brief -a android.intent.action.{a} -t {t}') else 'MISSING',flush=True)
sh('svc wifi disable; svc data disable'); time.sleep(20)
sh(f'monkey -p {P} -c android.intent.category.LAUNCHER 1'); time.sleep(40); shot('00-home')
def files(names, n, target):
    for d in ('com.google.android.documentsui','com.android.documentsui'): sh('am force-stop '+d)
    sh('am start -a android.intent.action.VIEW_DOWNLOADS'); time.sleep(6)
    tap('^'+re.escape(names[0]),True)
    for x in names[1:]: tap('^'+re.escape(x))
    say(n+'a-files'); tap(r'\|Share|^Share'); time.sleep(8); say(n+'b-share-menu')
    ok=tap(target)
    if not ok:
        sh('input swipe 360 1300 360 400 300'); time.sleep(3); say(n+'c-more'); ok=tap(target)
    time.sleep(12); shot(n+'d-riftn'); print(n,'TAPPED' if ok else 'NOT TAPPED',flush=True)
def link(n):
    sh(f'am start -n {P}/.MainActivity -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT https://example.com/{n}'); time.sleep(7)
def series(n):
    for k in range(4): shot(f'{n}-{k}'); time.sleep(2)
    print(n, texts()[:30], flush=True)
    open(f'out/{n}-top.txt','w').write(sh(f'dumpsys activity {P} | grep -E "Screen|Fragment|ReactModal" | cut -c1-200 | head -80'))

CH='com.android.chrome'
sh('echo "chrome --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line; chmod 644 /data/local/tmp/chrome-command-line; am set-debug-app --persistent '+CH)
os.makedirs('site',exist_ok=True)
open('site/index.html','w').write('<title>Skate park opens Saturday</title><meta name=viewport content="width=device-width"><h1>Skate park opens Saturday</h1><button style="font-size:28px;padding:24px" onclick="navigator.share({title:document.title,url:location.href})">Share this page</button>')
sp.Popen([sys.executable,'-m','http.server','8000','-d','site']); time.sleep(1); sp.run(['adb','reverse','tcp:8000','tcp:8000'])
def page():
    sh('input keyevent 4'); sh(f'am start -a android.intent.action.VIEW -d http://localhost:8000/ -n {CH}/com.google.android.apps.chrome.Main'); time.sleep(10)
page(); say('G0-chrome')
for w in ('Accept','No thanks','Use without an account','Not now','Got it'): tap('^'+w)
say('G1-page'); print('tap page button',tap('Share this page')); time.sleep(5); say('G2-share-sheet')
sh('input swipe 360 1300 360 400 300'); time.sleep(3); say('G3-share-sheet-more')
print('tap riftn',tap(r'^Riftn\||^Riftn$|\|Riftn$')); time.sleep(10); say('G4-riftn')
page(); print('tap menu',tap('Customize and control|More options')); say('H1-menu'); print('tap share',tap('^Share')); time.sleep(5); say('H2-share-sheet')
print('tap more',tap('^More')); time.sleep(4); say('H3-more'); sh('input swipe 360 1300 360 400 300'); time.sleep(3); say('H4-scrolled')
dump(); os._exit(0)
