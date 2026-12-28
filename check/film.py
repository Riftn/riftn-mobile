#!/usr/bin/env python3
"""Films taps on the released app. film.py <plan> ; plans are in check/plans/*.txt.

A plan is one step a line:  name | action ; action ; ...
  link <url>      open a link           tap <words>     tap what carries the words
  xy <x> <y>      tap a spot            hold <words>    long press
  swipe x1 y1 x2 y2 ms                  back            Android back
  wait <seconds>  key <code>            type <text>
  start           close and start the app
  all <n>         tap every button on the page, one film each, up to n
  new <n>         the same, but only what the last action opened (a menu, a drawer), not the page behind it
A step whose name starts with '-' is not filmed.
"""
import os, re, subprocess, sys, time
import xml.etree.ElementTree as ET
PKG = "io.dehub.mobile"
OUT = "shots"; os.makedirs(OUT, exist_ok=True)

def sh(cmd, t=40):
    try:
        return subprocess.run(["adb", "shell", "-n", cmd], capture_output=True, text=True, timeout=t).stdout
    except subprocess.TimeoutExpired:
        return ""

def ui():
    for _ in range(2):
        sh("rm -f /data/local/tmp/ui.xml; uiautomator dump /data/local/tmp/ui.xml", 25)
        x = sh("cat /data/local/tmp/ui.xml")
        i = x.find("<?xml")
        if i >= 0:
            try:
                return ET.fromstring(x[i:].encode())
            except ET.ParseError:
                pass
    return None

def nodes(root):
    out = []
    def words(n):
        w = [n.get("content-desc") or "", n.get("text") or ""]
        for c in n: w += words(c)
        return [a for a in w if a]
    for n in root.iter("node") if root is not None else []:
        m = re.findall(r"\d+", n.get("bounds", ""))
        if len(m) != 4: continue
        a, b, c, d = map(int, m)
        if c - a < 8 or d - b < 8: continue
        out.append(dict(x=(a + c) // 2, y=(b + d) // 2, box=(a, b, c, d), own=(n.get("content-desc") or n.get("text") or ""),
                        words=" ".join(words(n))[:80], click=n.get("clickable") == "true", edit="EditText" in n.get("class", "")))
    return out

def find(label):
    ns = nodes(ui()); L = label.lower()
    for test in (lambda n: n["click"] and n["own"].lower() == L, lambda n: n["own"].lower() == L,
                 lambda n: n["click"] and L in n["words"].lower(), lambda n: L in n["own"].lower()):
        hit = [n for n in ns if test(n)]
        if hit: return min(hit, key=lambda n: (n["box"][2]-n["box"][0]) * (n["box"][3]-n["box"][1]))
    print("   !! not on screen:", label); return None

def front():
    m = re.search(r"mCurrentFocus=.*?([\w.]+)/", sh("dumpsys window | grep mCurrentFocus")); return m.group(1) if m else ""

def shot(name):
    sh("screencap -p /data/local/tmp/s.png"); subprocess.run(["adb", "pull", "/data/local/tmp/s.png", f"{OUT}/{name}.png"], capture_output=True)

def labels(name):
    with open(f"{OUT}/{name}.txt", "w") as f:
        for n in nodes(ui()):
            if n["click"] or n["own"]: f.write(f"{'*' if n['click'] else ' '} {n['x']},{n['y']} {n['box']} {n['words'] if n['click'] else n['own'][:80]}\n")

class Film:
    def __init__(s, name): s.name = name
    def __enter__(s):
        s.p = subprocess.Popen(["adb", "shell", "-n", "screenrecord --bit-rate 6000000 --time-limit 60 /data/local/tmp/f.mp4"]); time.sleep(1.0); return s
    def __exit__(s, *a):
        sh("pkill -INT screenrecord"); s.p.wait(20); time.sleep(.4)
        subprocess.run(["adb", "pull", "/data/local/tmp/f.mp4", f"{OUT}/{s.name}.mp4"], capture_output=True)

def act(a, plan={}):
    k, _, v = a.strip().partition(" "); v = v.strip()
    if k == "link":
        said = sh(f"am start -a android.intent.action.VIEW -p {PKG} -d '{v}' 2>&1")
        # Web links only claim some paths; the app's own scheme opens every page.
        if "unable to resolve" in said.lower() or "error" in said.lower():
            own = re.sub("https?://[^/]+/", "dehub://", v)
            sh(f"am start -a android.intent.action.VIEW -p {PKG} -d '{own}'")
    elif k == "start": sh(f"am force-stop {PKG}"); time.sleep(1); sh(f"am start -n {PKG}/.MainActivity")
    elif k == "stop": sh(f"am force-stop {PKG}")
    elif k == "back": sh("input keyevent 4")
    elif k == "home": sh("input keyevent 3")
    elif k == "key": sh(f"input keyevent {v}")
    elif k == "type": sh("input text '" + v.replace(" ", "%s") + "'")
    elif k == "wait": time.sleep(float(v))
    elif k == "win":
        open(f"{OUT}/win-{v}.txt", "w").write(sh("cmd uimode night; dumpsys window windows | grep -E 'Window #|appearance|mSystemUiVisibility|mAttrs|fl=|apr=|config' | cut -c1-400") + "\n====\n" + sh("dumpsys activity top | grep -iE 'ACTIVITY io|onfiguration|ModalHost' | cut -c1-600"))
    elif k == "views":
        open(f"{OUT}/views-{v}.txt", "w").write(sh("dumpsys activity top | grep -E 'VideoView|PlayerView|SurfaceView|AspectRatio|TextureView' | cut -c1-260") + "\n====\n" + sh("dumpsys SurfaceFlinger --list | grep -iE 'dehub|surfaceview' | cut -c1-200"))
    elif k == "net": sh(f"svc wifi {'enable' if v == 'on' else 'disable'}; svc data {'enable' if v == 'on' else 'disable'}")
    elif k == "turn": sh(f"settings put system accelerometer_rotation 0; settings put system user_rotation {v}")
    elif k == "xy": sh("input tap " + v)
    elif k == "swipe": sh("input swipe " + v)
    elif k in ("tap", "hold"):
        n = plan.pop(v, None) or find(v)
        if n: sh(f"input tap {n['x']} {n['y']}" if k == "tap" else f"input swipe {n['x']} {n['y']} {n['x']} {n['y']} 700")
    elif k == "shot": shot(v)
    elif k == "labels": labels(v); shot(v)
    else: print("   ?? ", a)

def step(line):
    name, _, acts = line.partition("|"); name = name.strip(); acts = [a.strip() for a in acts.split(";") if a.strip()]
    print("==", name, flush=True)
    if name.startswith("-"):
        for a in acts: act(a)
        return
    m = [a for a in acts if re.match("(all|new) ", a)]
    if m:
        base = [a for a in acts if a not in m]
        behind = set()
        if m[0].startswith("new "):
            opener = max(i for i, a in enumerate(base) if not a.startswith("wait "))
            for a in base[:opener]: act(a)
            behind = {(n["words"], n["box"]) for n in nodes(ui())}
            for a in base[opener:]: act(a)
        else:
            for a in base: act(a)
        labels(name); every = [n for n in nodes(ui()) if n["click"] and (n["words"], n["box"]) not in behind and 60 < n["y"] < 1545 and n["box"][3] - n["box"][1] < 1200]
        seen = set(); i = 0
        # "7m" becomes "8m" and a badge counts down: compare the words without their numbers.
        plain = lambda w: re.sub(r"\d+[a-z]?", "", w)
        want = {plain(n["words"]) for n in every if n["words"]}
        def there():
            got = {plain(n["words"]) for n in nodes(ui()) if n["click"]}
            return front() == PKG and len(want & got) >= .6 * max(1, len(want))
        for n in every:
            # The bar at the bottom is the same on every page: film it once, on Home.
            if not behind and n['y'] > 1370 and name != 'home' and re.fullmatch(r'(home|messages|create|assistant|search|explore|profile)[^a-z]*', n['words'], re.I): continue
            key = (n["words"], n["box"][0] // 20, n["box"][1] // 20)
            if key in seen or i >= int(m[0].split()[1]) or re.search(r'log ?out|sign out|restart|add account|^(system|minimal|glass|cosmic|hazy|swarms|lava lamp|winter|war|osaka|jungle|island|hacker|horror|immersive|scroller)\b|light mode|dark mode|^(post|publish|go live|start|send)\b.{0,5}$', n['words'], re.I): continue
            seen.add(key); i += 1; word = re.sub(r"[^a-z0-9]+", "-", n["words"].lower())[:34].strip("-") or f"at-{n['x']}-{n['y']}"
            if front() != PKG:
                for a in base: act(a)
                if front() != PKG: print("   !! can't get back into the app"); break
            print("   ", i, n["words"], n["x"], n["y"], flush=True)
            with Film(f"{name}-{i:02d}-{word}"):
                sh(f"input tap {n['x']} {n['y']}"); time.sleep(3)
                if front() != PKG: print("      left the app to", front())
                sh("input keyevent 4"); time.sleep(2)
            for again in (0, 1):
                if there(): break
                if again: act("stop"); time.sleep(1); act("start"); time.sleep(22)
                for a in base: act(a)
        return
    # Look up the words before filming, so the film holds only the tap.
    plan = {}
    first = next((a for a in acts if a.split(" ")[0] in ("tap", "hold")), None)
    if first and acts.index(first) == 0:
        v = first.partition(" ")[2].strip(); n = find(v)
        if n: plan[v] = n
    with Film(name):
        for a in acts: act(a, plan)
    shot(name + "-end")

for line in open(f"check/plans/{sys.argv[1]}.txt"):
    if line.strip() and not line.startswith("#"):
        try: step(line.strip())
        except Exception as e: print("   !! failed:", repr(e)[:200])
        if not sh(f"pidof {PKG}").strip() : print("   !! the app is closed"); print(sh("logcat -d -s AndroidRuntime:E | tail -12"))
