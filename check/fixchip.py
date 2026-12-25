"""Makes the arm app give right random numbers on an x86 emulator.

The emulator's arm translation gets `ucvtf d, x, #64` wrong (it drops the
scale), so Math.random() returns whole 64 bit numbers. The same value is made
here with #63 on a number that is one bit shorter. Real phones are not touched.
"""
import shutil, struct, sys, zipfile
src, out = sys.argv[1], sys.argv[2]
LIB = "lib/arm64-v8a/libhermesvm.so"
UCVTF64 = 0x9E430100  # ucvtf d0, x8, #64
EOR43 = 0xCA48AD08    # eor x8, x8, x8, lsr #43
LSR1 = 0xD341FD08     # lsr x8, x8, #1
with zipfile.ZipFile(src) as a, zipfile.ZipFile(out, "w") as b:
    for i in a.infolist():
        if i.filename.startswith("META-INF/") and i.filename.endswith((".RSA", ".SF", ".MF")):
            continue
        d = a.read(i)
        if i.filename == LIB:
            pair = struct.pack("<II", EOR43, UCVTF64)
            assert d.count(pair) == 1, d.count(pair)
            d = d.replace(pair, struct.pack("<II", LSR1, UCVTF64 | (1 << 10)))
        b.writestr(i, d, compress_type=i.compress_type)
print("ok")
