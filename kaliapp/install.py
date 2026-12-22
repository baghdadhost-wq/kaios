import socket,json,sys,time
class R:
    def __init__(s):
        s.k=socket.create_connection(('127.0.0.1',6100),8); s.k.settimeout(15); s.b=b''; s.hello=s.read()
    def read(s):
        while b':' not in s.b: s.b+=s.rx()
        n,s.b=s.b.split(b':',1); n=int(n)
        while len(s.b)<n: s.b+=s.rx()
        m,s.b=s.b[:n],s.b[n:]; return json.loads(m)
    def rx(s):
        d=s.k.recv(65536)
        if not d: raise EOFError
        return d
    def ask(s,to,t,**k):
        k.update(to=to,type=t); d=json.dumps(k).encode(); s.k.sendall(b'%d:'%len(d)+d)
        while True:
            m=s.read()
            if m.get('from')==to and ('type' not in m or 'error' in m): return m

# Builds the app from src (plus keys.js, when it exists) and installs it on the phone connected by USB.
import subprocess, os, io, zipfile
ADB, APP = r'C:\platform-tools\adb.exe', 'kali.local'
def build():
    here = os.path.dirname(os.path.abspath(__file__)); src = os.path.join(here, 'src'); keys = os.path.join(here, 'keys.js'); o = io.BytesIO()
    with zipfile.ZipFile(o, 'w', zipfile.ZIP_DEFLATED) as z:
        for r, _, fs in os.walk(src):
            for f in fs:
                p = os.path.join(r, f); n = os.path.relpath(p, src).replace(os.sep, '/')
                z.write(keys if n == 'config.js' and os.path.exists(keys) else p, n)
    return o.getvalue()
def install():
    d = build()
    subprocess.run([ADB, 'forward', 'tcp:6100', 'localfilesystem:/data/local/debugger-socket'], check=True, stdout=subprocess.DEVNULL)
    r = R(); w = r.ask('root', 'listTabs')['webappsActor']
    r.ask(w, 'close', manifestURL='app://%s/manifest.webapp' % APP)
    u = r.ask(w, 'uploadPackage')['actor']
    for i in range(0, len(d), 20480):
        if 'error' in r.ask(u, 'chunk', chunk=d[i:i+20480].decode('latin1')): sys.exit('upload failed')
    r.ask(u, 'done'); a = r.ask(w, 'install', appId=APP, upload=u); time.sleep(3)
    print('install failed: %s' % a if 'error' in a else 'INSTALLED - open Kali on the phone')
if __name__ == '__main__': install()
