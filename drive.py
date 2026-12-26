import json,sys,time,urllib.request
B='http://127.0.0.1:5555'
def c(m,p,b=None):
    r=urllib.request.Request(B+p,method=m,data=json.dumps(b).encode() if b is not None else None,headers={'Content-Type':'application/json'}); return json.loads(urllib.request.urlopen(r,timeout=60).read())['value']
s=c('POST','/session',{'capabilities':{'alwaysMatch':{'browserName':'safari'}}}); print(s['capabilities'].get('browserVersion')); S='/session/'+s['sessionId']
u='https://live.dehub.io/%s-aac/index.m3u8'%open('stream.txt').read().strip()
for n in range(2):
    for m in ('native','hls'):
        c('POST',S+'/url',{'url':'http://localhost:8000/page.html?m=%s&u=%s'%(m,u)}); time.sleep(28)
        r=c('POST',S+'/execute/sync',{'script':'return JSON.stringify(R)','args':[]}); r=json.loads(r)
        if r['first']>=0 and r['t']-r['last']>0.5: r['frozen']+=r['t']-r['last']; r['longest']=max(r['longest'],r['t']-r['last']); r['freezes']+=1
        print('RESULT',m,{k:(round(x,2) if isinstance(x,float) else x) for k,x in r.items() if k!='errs'},r['errs'][:6],flush=True)
c('DELETE',S)
