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
import sys
CASES=json.loads(sys.argv[1])
for c in CASES:
    m='hls'
    last.clear(); print('note case',c,flush=True); subprocess.run(['open','-a','Safari','http://localhost:8000/page.html?m=hls&c=%s&u=%s'%(urllib.parse.quote(json.dumps(c)),u)]); time.sleep(22)
    r=last.get(m)
    if r: print('RESULT',c,{k:(round(x,2) if isinstance(x,float) else x) for k,x in r.items()},flush=True)
    else: print('RESULT',c,'no word',flush=True)
    if not r or r['t']<15:
        p=subprocess.run("for p in $(pgrep -f 'WebKit.WebContent'); do sudo sample $p 1 2>/dev/null | grep -E '^ +[0-9]+ ' | head -60 | cut -c1-150; done",shell=True,capture_output=True,text=True).stdout; print('SAMPLE',p[:5000],flush=True)
    subprocess.run(['pkill','-9','-x','Safari']); subprocess.run(['pkill','-9','-f','WebKit.WebContent']); time.sleep(2)
