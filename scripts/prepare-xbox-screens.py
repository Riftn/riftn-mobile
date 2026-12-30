"""Build the two offline screen copies on the simulator runner only."""
import os
import subprocess
from pathlib import Path

assert os.environ["GITHUB_ACTIONS"] == "true"
assert os.environ["GITHUB_REF"] == "refs/heads/checks/iphone-xbox-inset-6e45"
assert subprocess.check_output(["git", "rev-parse", "HEAD^"], text=True).strip() == "9b67fe6c379af3d541ad51cf8234442e355445cc"


def source(rev, path):
    return subprocess.check_output(["git", "show", f"{rev}:{path}"], text=True)


def swap(code, old, new):
    assert code.count(old) == 1, old
    return code.replace(old, new)


for rev, name in (("HEAD^", "Before"), ("HEAD", "After")):
    for locale in ("en", "ug", "dcc"):
        Path(f"{name}-{locale}.json").write_text(source(rev, f"i18n/locales/{locale}.json"))
    service = source(rev, "services/tvPairing.service.ts")
    service = swap(service, 'import { apiClient } from "../libs";', 'import { apiClient } from "../XboxFixtureData";')
    Path(f"services/{name}Pair.ts").write_text(service)

    pair = source(rev, "screens/SignInTvScreen.tsx")
    pair = swap(pair, "../services/tvPairing.service", f"../services/{name}Pair")
    pair = swap(pair, "    [code, t],\n  );", """    [code, t],
  );

  useEffect(() => {
    const test = globalThis.__sample.state;
    if (phase === 'confirm' && ['accept', 'refuse', 'unknown', 'expired'].includes(test)) {
      void answer(test !== 'refuse');
    }
  }, [phase]);""")
    Path(f"screens/{name}Tv.tsx").write_text(pair)

    tree = source(rev, "screens/useClientTree.ts")
    tree = swap(tree, 'useState<Client>("Web")', 'useState<Client>("Xbox")')
    tree = swap(tree, "useState<Entry[]>([])", "useState<Entry[]>(fixturePath)")
    tree = swap(tree, "await fetch(url,", "await fixtureFetch(url,")
    Path(f"screens/{name}Tree.ts").write_text('import { fixtureFetch, fixturePath } from "../XboxFixtureData";\n' + tree)

    files = source(rev, "screens/ClientSource.tsx")
    files = swap(files, '"./useClientTree"', f'"./{name}Tree"')
    if name == "Before":
        files = swap(files, "<PageSafeArea above>", """<PageSafeArea above style={{ width: globalThis.__sample.width, alignSelf: "center" }}>""")
    else:
        files = swap(files, "<Frame {...frameProps}>", """<Frame {...frameProps} style={[frameProps.style, { width: globalThis.__sample.width, alignSelf: "center" }]}>""")
    Path(f"screens/{name}Files.tsx").write_text(files)

env = Path("config/env.ts")
lines = env.read_text().splitlines()
for key, value in [("SUPABASE_URL", "https://example.invalid"), ("SUPABASE_PUBLISHABLE_KEY", "simulator-only")]:
    original, = [line for line in lines if line.strip().startswith(key + ":")]
    lines[lines.index(original)] = f'  {key}: "{value}",'
env.write_text("\n".join(lines) + "\n")
entry = Path("index.ts")
prefix, marker, _ = entry.read_text().partition('import "./libs/globalFont";')
assert marker
entry.write_text(prefix + marker + """
import { registerRootComponent } from 'expo';
import VisualCheck from './XboxVisualCheck';
registerRootComponent(VisualCheck);
""")
