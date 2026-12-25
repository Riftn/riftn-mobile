/**
 * Simulator checks only: where a cold start spends its JavaScript. The script
 * builds this into a bundle of its own, with React's profiling renderer and a
 * module loader that keeps time, and reads what is printed here.
 */
type Row = { n: number; self: number; first: number };
const g = globalThis as any;
const clock = (): number => (g.nativePerformanceNow ? g.nativePerformanceNow() : Date.now());
const startedAt = clock();
const rows = new Map<string, Row>();
const incl = new Map<string, number>();
const commits: string[] = [];
let done = false;

const nameOf = (fiber: any): string => {
  const t = fiber.type;
  if (typeof t === "string") return `<${t}>`;
  if (!t) return `#${fiber.tag}`;
  const f = t.type ?? t.render ?? t;
  return t.displayName || f.displayName || f.name || f.render?.name || (t._context ? "Provider" : `#${fiber.tag}`);
};

/** Why a part drew again though its props are the same: which hook moved, or which context. */
function why(f: any): string {
  const before = f.alternate;
  const moved: string[] = [];
  let a = f.memoizedState;
  let b = before.memoizedState;
  for (let i = 0; a && b && typeof a === "object" && "next" in a && i < 400; i++, a = a.next, b = b.next) {
    if (a.queue && a.memoizedState !== b.memoizedState) moved.push(`h${i}`);
  }
  let ca = f.dependencies?.firstContext;
  let cb = before.dependencies?.firstContext;
  for (let i = 0; ca && cb && i < 60; i++, ca = ca.next, cb = cb.next) {
    if (ca.memoizedValue !== cb.memoizedValue) moved.push(`ctx:${ca.context?.displayName ?? i}`);
  }
  return moved.slice(0, 4).join("+");
}

function walk(root: any): { total: number; mounted: number; updated: number; tops: string; causes: string } {
  const own = new Map<string, number>();
  const causes: [string, number][] = [];
  let mounted = 0;
  let updated = 0;
  const stack = [root.current];
  while (stack.length) {
    const f = stack.pop();
    let kids = 0;
    const fresh = f.alternate === null || f.child !== f.alternate.child;
    if (fresh) for (let c = f.child; c; c = c.sibling) { kids += c.actualDuration ?? 0; stack.push(c); }
    const self = Math.max(0, (f.actualDuration ?? 0) - kids);
    if ((f.actualDuration ?? 0) <= 0 && self <= 0) continue;
    if (f.alternate === null) mounted++; else updated++;
    const name = nameOf(f);
    if (f.alternate && typeof f.type !== "string" && (f.flags & 1) && f.memoizedProps === f.alternate.memoizedProps) {
      const reason = why(f);
      if (reason) causes.push([`${name}[${reason}]`, f.actualDuration ?? 0]);
    }
    const row = rows.get(name) ?? { n: 0, self: 0, first: clock() - startedAt };
    row.n++; row.self += self; rows.set(name, row);
    own.set(name, (own.get(name) ?? 0) + self);
    if (typeof f.type !== "string" && (f.actualDuration ?? 0) > (incl.get(name) ?? 0)) incl.set(name, f.actualDuration);
  }
  const tops = [...own.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(", ");
  return { total: root.current.actualDuration ?? 0, mounted, updated, tops, causes: causes.sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(", ") };
}

g.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
  renderers: new Map(),
  supportsFiber: true,
  isDisabled: false,
  checkDCE() {},
  inject() { return 1; },
  onScheduleFiberRoot() {},
  onCommitFiberUnmount() {},
  onPostCommitFiberRoot() {},
  setStrictMode() {},
  onCommitFiberRoot(_id: number, root: any) {
    if (done) return;
    const at = clock() - startedAt;
    const { total, mounted, updated, tops, causes } = walk(root);
    if (total >= 2) commits.push(`${at.toFixed(0)}: ${total.toFixed(0)}ms new ${mounted} again ${updated} | ${tops} || ${causes}`);
  },
};

const say = (kind: string, items: string[], per: number) => {
  // eslint-disable-next-line no-console
  for (let i = 0; i < items.length; i += per) console.warn(`[launch-cost] ${kind} ${items.slice(i, i + per).join(" ; ")}`);
};

setTimeout(() => {
  done = true;
  say("commit", commits.slice(0, 90), 1);
  say("self", [...rows.entries()].sort((a, b) => b[1].self - a[1].self).slice(0, 120).map(([k, r]) => `${k} x${r.n} ${r.self.toFixed(1)}`), 12);
  say("incl", [...incl.entries()].sort((a, b) => b[1] - a[1]).slice(0, 160).map(([k, v]) => `${k} ${v.toFixed(0)}`), 16);
  const mods: [string, [number, number, number]][] = [...(g.__modTimes ?? new Map()).entries()];
  say("modules", [`count ${mods.length}`, `self ${mods.reduce((s, m) => s + m[1][0], 0).toFixed(0)}`], 2);
  say("module", mods.sort((a, b) => b[1][0] - a[1][0]).slice(0, 150).map(([id, m]) => `${id} ${m[0].toFixed(1)} ${m[1].toFixed(0)} @${(m[2] - startedAt).toFixed(0)}`), 16);
  say("moduletree", mods.sort((a, b) => b[1][1] - a[1][1]).slice(0, 150).map(([id, m]) => `${id} ${m[1].toFixed(0)} @${(m[2] - startedAt).toFixed(0)}`), 20);
}, 9000);
