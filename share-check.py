import subprocess as sp, sys, time, re, os, xml.etree.ElementTree as ET
os.makedirs('out', exist_ok=True)
P='io.dehub.mobile'
import pathlib; LOG=pathlib.Path('/tmp/logcat.txt'); sp.Popen('adb logcat -b main,crash -v time | grep --line-buffered -E "AndroidRuntime|ReactNativeJS|SharedInbox|ShareTargets|lowmemory|ANR in" > /tmp/logcat.txt',shell=True)
def sh(c, t=60):
    try: return sp.run(['adb','shell',c],capture_output=True,text=True,timeout=t).stdout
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
    shot(n); print(n, texts()[:40], flush=True)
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
time.sleep(25)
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
part=sys.argv[2]
print('welcome', tap('I already have an account')); time.sleep(6); shot('01-signin')
sh('am force-stop '+P); time.sleep(2); sh(f'monkey -p {P} -c android.intent.category.LAUNCHER 1'); time.sleep(30); say('02-home')
if part=='room':
    link('a'); say('A0-picker'); print('tap', tap('^Public Chat')); series('A-public')
    link('b'); say('C0-picker'); print('tap', tap('^New post')); series('C-post')
if part=='people':
    files(['beach.jpg'],'B-direct',r'Juno Park'); series('B-direct-after')
    files(['beach.jpg','pier.jpg'],'D-group',r'Skate crew'); series('D-group-after')
if part=='files':
    sh('am force-stop '+P); files(['tickets.pdf'],'E-pdf-cold',r'Juno Park'); time.sleep(15); series('E-pdf-cold-after')
    files(['clip.mp4'],'F-video',r'Kai'); series('F-video-after')
dump(); print('\n'.join(l for l in log().splitlines() if 'FATAL' in l or 'ANR in' in l or 'ReactNativeJS' in l)[-9000:]); os._exit(0)
