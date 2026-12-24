import subprocess as sp, sys, time, re, os, xml.etree.ElementTree as ET
os.makedirs('out', exist_ok=True)
P='io.dehub.mobile'
def sh(c, t=60):
    try: return sp.run(['adb','shell',c],capture_output=True,text=True,timeout=t).stdout
    except sp.TimeoutExpired: return ''
def shot(n):
    d=sp.run(['adb','exec-out','screencap','-p'],capture_output=True).stdout; open(f'out/{n}.png','wb').write(d)
def nodes():
    for _ in range(4):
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
sp.run(['adb','install','-r','-g',sys.argv[1]],check=True)
for f in ('beach.jpg','pier.jpg','clip.mp4','tickets.pdf'):
    sp.run(['adb','push',f,'/sdcard/Download/'+f]); sh(f'content call --uri content://media --method scan_file --arg /sdcard/Download/{f}')
for t in ('image/jpeg','video/mp4','application/pdf','text/plain','audio/mpeg'):
    for a in ('SEND','SEND_MULTIPLE'):
        print(a,t,'listed' if P in sh(f'cmd package query-activities --brief -a android.intent.action.{a} -t {t}') else 'MISSING',flush=True)
sh(f'monkey -p {P} -c android.intent.category.LAUNCHER 1'); time.sleep(40); say('00-home')
print(sh(f'dumpsys shortcut {P} | grep -E "ShortcutInfo|shortLabel" | cut -c1-240'),flush=True)
def text_share(n, extra=''):
    sh(f'am start -n {P}/.MainActivity -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT "https://example.com/sunset" {extra}'); time.sleep(12); say(n)
text_share('01-link-app-open')
sh('input keyevent 4'); time.sleep(2)
def files(names, n, target):
    sh('am force-stop com.google.android.documentsui; am force-stop com.android.documentsui'); sh('am start -a android.intent.action.VIEW_DOWNLOADS'); time.sleep(5)
    tap('^'+re.escape(names[0]),True)
    for x in names[1:]: tap('^'+re.escape(x))
    say(n+'a-files'); tap(r'^\|Share|^Share'); time.sleep(8); say(n+'b-share-menu')
    if not tap(target):
        w=sh('wm size'); sh('input swipe 540 1900 540 500 300'); time.sleep(3); say(n+'c-more'); tap(target)
    time.sleep(15); say(n+'d-riftn')
files(['beach.jpg','pier.jpg'],'02-photos',r'^Riftn')
tap(r'Public Chat'); time.sleep(8); say('02-photos-e-public-chat')
files(['clip.mp4'],'03-video',r'^Riftn')
sh(f'am force-stop {P}'); time.sleep(2)
files(['tickets.pdf'],'04-pdf-cold',r'^Riftn'); time.sleep(20); say('04-pdf-cold-late')
files(['beach.jpg'],'05-direct',r'Kai|Juno Park')
sh(f'am force-stop {P}'); text_share('06-link-cold'); time.sleep(20); say('06-link-cold-late')
open('out/log.txt','w').write(sp.run('adb logcat -d | grep -E "AndroidRuntime|ReactNativeJS|SharedInbox|ShareTargets" | tail -300',shell=True,capture_output=True,text=True).stdout)
print(sp.run('grep -A12 "FATAL" out/log.txt | head -40',shell=True,capture_output=True,text=True).stdout)
