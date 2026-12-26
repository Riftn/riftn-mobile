import json,subprocess,threading,time,urllib.parse
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
last={}
class H(SimpleHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    def log_message(self,*a): pass
    def do_GET(self):
        if self.path.startswith('/log'):
            q=dict(urllib.parse.parse_qsl(self.path.split('?',1)[1]))
            if 'r' in q: last[q['m']]=json.loads(q['r'])
            else: print('note',q,flush=True)
            self.send_response(204); self.send_header('Content-Length','0'); self.end_headers(); return
        super().do_GET()
s=ThreadingHTTPServer(('127.0.0.1',8000),H); threading.Thread(target=s.serve_forever,daemon=True).start()
u='https://live.dehub.io/%s-aac/index.m3u8'%open('stream.txt').read().strip()
for m in ('hls','native','hls','native'):
    last.clear(); subprocess.run(['open','-a','Safari','http://localhost:8000/page.html?m=%s&u=%s'%(m,u)]); time.sleep(35)
    r=last.get(m)
    if r:
        if r['first']>=0 and r['t']-r['last']>0.5: r['frozen']+=r['t']-r['last']; r['longest']=max(r['longest'],r['t']-r['last']); r['freezes']+=1
        print('RESULT',m,{k:(round(x,2) if isinstance(x,float) else x) for k,x in r.items()},flush=True)
    else: print('RESULT',m,'no word',flush=True)
    subprocess.run(['pkill','-x','Safari']); time.sleep(3)
