import re, statistics, sys
runs = {}
for line in open(sys.argv[1], errors="replace"):
    tag, _, rest = line.partition(" ")
    if tag == "skip" or "reveal" not in rest: continue
    row = {k: int(v) for k, v in re.findall(r"(\w+) (\d+)(?:ms)?(?= \||$)", rest.strip())}
    runs.setdefault(tag, []).append(row)
keys = ["appModuleReady", "authStarted", "languageReady", "cacheRestored", "iconFontReady", "appFontsReady", "fontsReady", "authStorageReady", "authReady", "navigationReady", "firstScreenReady", "reveal"]
print("| step (ms, median) | " + " | ".join(f"{t} ({len(r)})" for t, r in runs.items()) + " |")
print("|---|" + "---|" * len(runs))
for k in keys:
    print(f"| {k} | " + " | ".join(str(round(statistics.median([x[k] for x in r if k in x]))) if any(k in x for x in r) else "-" for r in runs.values()) + " |")
for t, r in runs.items(): print(f"\n{t}: " + " ".join(str(x.get("reveal")) for x in r))
