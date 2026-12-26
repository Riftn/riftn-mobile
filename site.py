# Opens the real site in real Safari and writes down what the player does.
import json,sys,time,urllib.request,subprocess
subprocess.run(['sudo','safaridriver','--enable'])
d=subprocess.Popen(['safaridriver','-p','4444']); time.sleep(3)
def rq(m,p,b=None):
    r=urllib.request.Request('http://127.0.0.1:4444'+p,None if b is None else json.dumps(b).encode(),{'Content-Type':'application/json'},method=m)
    return json.load(urllib.request.urlopen(r,timeout=60))['value']
s=rq('POST','/session',{'capabilities':{'alwaysMatch':{'browserName':'safari'}}})['sessionId']
J='''const v=[...document.querySelectorAll('video')].sort((a,b)=>b.clientWidth-a.clientWidth)[0];if(!v)return ['novideo',document.body.innerText.slice(0,80)];
const k=v.seekable,b=v.buffered;return [v.srcObject?'rtc':(v.currentSrc||'').split('/').slice(-2).join('/'),'t',+v.currentTime.toFixed(2),'p',v.paused,'rs',v.readyState,'f',v.getVideoPlaybackQuality().totalVideoFrames,'sk',k.length?[+k.start(0).toFixed(1),+k.end(k.length-1).toFixed(1)]:0,'bf',b.length?[...Array(b.length).keys()].map(i=>[+b.start(i).toFixed(1),+b.end(i).toFixed(1)]):0,'m',v.muted,'e',v.error&&v.error.code]'''
for run in range(2):
    t0=time.time(); rq('POST',f'/session/{s}/url',{'url':'https://riftn.com/app/post/6b30122c3f6ac3994db092cf'})
    while time.time()-t0<42:
        try: print('RESULT',run,round(time.time()-t0,1),json.dumps(rq('POST',f'/session/{s}/execute/sync',{'script':J,'args':[]})),flush=True)
        except Exception as e: print('RESULT err',str(e)[:80])
        time.sleep(1.4)
rq('DELETE',f'/session/{s}'); d.kill()
