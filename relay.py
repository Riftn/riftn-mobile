# Playlists only: /plain/... hides the low-latency lines, /same/... leaves them.
import re, sys, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
UP = 'https://live.dehub.io'
class H(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(self, *a): pass
    def do_GET(self):
        mode, rest = self.path[1:].split('/', 1)
        try:
            body = urllib.request.urlopen(urllib.request.Request(UP + '/' + rest, headers={'User-Agent': 'curl/8'}), timeout=20).read().decode(); code = 200
        except urllib.error.HTTPError as e: body = ''; code = e.code
        base = UP + '/' + rest.split('?')[0].rsplit('/', 1)[0] + '/'
        if mode == 'plain':
            for t in ('#EXT-X-PART', '#EXT-X-PRELOAD-HINT', '#EXT-X-SERVER-CONTROL'):
                body = body.replace(t, '## ' + t[1:])
        body = re.sub(r'URI="(?!http)([^"]+)"', lambda m: 'URI="%s"' % (m[1] if '.m3u8' in m[1] else base + m[1]), body)
        body = re.sub(r'(?m)^(?!#)(\S+\.(?:mp4|m4s|ts).*)$', lambda m: base + m[1], body)
        b = body.encode()
        sys.stderr.write('  relay %s %s seg=%s\n' % (code, rest.split('?')[0].split('/')[-1] + ' ' + ''.join(re.findall('_HLS[^&]*', self.path)), re.findall(r'seg(\d+)', body)[-1:])); self.send_response(code); self.send_header('Content-Type', 'application/vnd.apple.mpegurl'); self.send_header('Content-Length', str(len(b))); self.send_header('Cache-Control', 'no-store'); self.end_headers(); self.wfile.write(b)
ThreadingHTTPServer(('127.0.0.1', 8090), H).serve_forever()
