"""Puts our own app code into an apk that was built without its settings: embed.py app.apk code.hbc"""
import os, sys, zipfile
src, code = sys.argv[1], sys.argv[2]
NAME = "assets/index.android.bundle"
with zipfile.ZipFile(src) as a, zipfile.ZipFile(src + ".new", "w") as b:
    assert NAME in a.namelist()
    for i in a.infolist():
        b.writestr(i, open(code, "rb").read() if i.filename == NAME else a.read(i), compress_type=i.compress_type)
os.replace(src + ".new", src)
print("embedded", os.path.getsize(code))
