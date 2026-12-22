import { useLayoutEffect, useRef } from "react";

/**
 * Opt-in timings for profiling a release build on a phone over adb.
 *
 * Off by default, and nothing is measured or logged while off. Switch it on
 * and read it with:
 *
 *   adb shell am start -a android.intent.action.VIEW -d "dehub://perf-trace/on"
 *   adb logcat -s ReactNativeJS
 *
 * To trace a cold start, open dehub://perf-trace/launch, force-stop the app
 * and start it again: that one launch is traced from its first render.
 *
 * It switches itself off after half an hour, or with dehub://perf-trace/off.
 *
 * What it prints, one line per JavaScript task:
 *   [perf] task 182ms from 5120ms | HomeScreen 1x 170ms | FeedCard 6x 41ms ...
 * where each probe shows how many times it rendered and its longest
 * render-to-commit time. A probe's time includes everything rendered under it,
 * so the outermost probe is the cost of the whole commit. `[perf] js blocked`
 * lines are stalls of the JavaScript thread with the last mark seen before.
 */

const AUTO_OFF_MS = 30 * 60 * 1000;
const STALL_TICK_MS = 16;
const STALL_REPORT_MS = 48;

let on = false;
let autoOff: ReturnType<typeof setTimeout> | null = null;
let stallTimer: ReturnType<typeof setTimeout> | null = null;
let lastMark = "";

type Entry = { count: number; maxMs: number };
const pending = new Map<string, Entry>();
let firstStart = 0;
let flushQueued = false;

const now = (): number => {
  const perf = (globalThis as { performance?: { now?: () => number } }).performance;
  return typeof perf?.now === "function" ? perf.now() : Date.now();
};

function log(line: string): void {
  // eslint-disable-next-line no-console
  console.warn(`[perf] ${line}`);
}

function flush(): void {
  flushQueued = false;
  if (pending.size === 0) return;
  const parts = [...pending.entries()]
    .sort((a, b) => b[1].maxMs - a[1].maxMs)
    .map(([label, e]) => `${label} ${e.count}x ${Math.round(e.maxMs)}ms`);
  log(`task ${Math.round(now() - firstStart)}ms from ${Math.round(firstStart)}ms | ${parts.join(" | ")}`);
  pending.clear();
  firstStart = 0;
}

function watchStalls(): void {
  let expected = now() + STALL_TICK_MS;
  const tick = () => {
    if (!on) return;
    const late = now() - expected;
    if (late > STALL_REPORT_MS) log(`js blocked ${Math.round(late)}ms after "${lastMark}"`);
    expected = now() + STALL_TICK_MS;
    stallTimer = setTimeout(tick, STALL_TICK_MS);
  };
  stallTimer = setTimeout(tick, STALL_TICK_MS);
}

export function setPerfTrace(next: boolean): void {
  if (autoOff) clearTimeout(autoOff);
  if (stallTimer) clearTimeout(stallTimer);
  autoOff = null;
  stallTimer = null;
  on = next;
  pending.clear();
  firstStart = 0;
  log(`trace ${on ? "on" : "off"}`);
  if (!on) return;
  // Identify the bundle being measured even if a newer download is pending.
  try {
    const updates = require("expo-updates") as typeof import("expo-updates");
    log(`running update ${updates.updateId ?? (updates.isEmbeddedLaunch ? "embedded" : "unknown")}`);
  } catch {
    // Tracing also works in clients without a native updates module.
  }
  autoOff = setTimeout(() => setPerfTrace(false), AUTO_OFF_MS);
  watchStalls();
}

const LAUNCH_FLAG = "perf-trace-next-launch";

type FlagFile = { exists: boolean; create(options?: { overwrite?: boolean }): void; delete(): void };
function launchFlag(): FlagFile | null {
  try {
    const { File, Paths } = require("expo-file-system");
    return new File(Paths.cache, LAUNCH_FLAG) as FlagFile;
  } catch {
    return null;
  }
}

/**
 * dehub://perf-trace/launch asks for the NEXT cold start to be traced from its
 * first render: the switch above only comes on once links are handled, which
 * is after the launch it would need to measure. One launch, then it is spent.
 */
export function armPerfTraceForLaunch(): void {
  try {
    const flag = launchFlag();
    if (!flag?.exists) return;
    flag.delete();
    setPerfTrace(true);
  } catch {
    /* tracing is optional */
  }
}

/** dehub://perf-trace/on, /off or /launch. Returns true when the link was this switch. */
export function handlePerfTraceLink(url: string | null | undefined): boolean {
  const match = /^dehub:\/\/perf-trace\/(on|off|launch)\b/i.exec(url ?? "");
  if (!match) return false;
  const mode = match[1].toLowerCase();
  if (mode === "launch") {
    try {
      launchFlag()?.create({ overwrite: true });
      log("trace armed for the next launch");
    } catch {
      log("trace could not be armed");
    }
    return true;
  }
  setPerfTrace(mode === "on");
  return true;
}

/** A named point in time, e.g. the start of a tap handler. */
export function perfMark(label: string): void {
  if (!on) return;
  lastMark = label;
  log(`mark ${label} at ${Math.round(now())}ms`);
}

/**
 * Times this component from the start of its render to its layout effects,
 * which run once the whole commit it belongs to has been applied. Counts every
 * render, so a probe in a list row shows how many rows a change re-rendered.
 */
export function usePerfProbe(label: string): void {
  const start = on ? now() : 0;
  useLayoutEffect(() => {
    if (!on || !start) return;
    const ms = now() - start;
    const entry = pending.get(label);
    if (entry) {
      entry.count += 1;
      if (ms > entry.maxMs) entry.maxMs = ms;
    } else {
      pending.set(label, { count: 1, maxMs: ms });
    }
    if (!firstStart || start < firstStart) firstStart = start;
    lastMark = `render ${label}`;
    if (!flushQueued) {
      flushQueued = true;
      setTimeout(flush, 0);
    }
  });
}

function changedKeys(prev: Record<string, unknown>, next: Record<string, unknown>): string[] {
  const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
  return [...keys].filter(key => !Object.is(prev[key], next[key]));
}

/**
 * A memo comparator that behaves like React's own shallow check and, with the
 * trace on, names the props that made a memoised component render again. No
 * line for a render means its props were equal: state or context drove it.
 */
export function perfPropsEqual(label: string) {
  return (prev: object, next: object): boolean => {
    const a = prev as Record<string, unknown>;
    const b = next as Record<string, unknown>;
    if (!on) {
      const keys = Object.keys(a);
      if (keys.length !== Object.keys(b).length) return false;
      for (const key of keys) {
        if (!Object.prototype.hasOwnProperty.call(b, key) || !Object.is(a[key], b[key])) return false;
      }
      return true;
    }
    const changed = changedKeys(a, b);
    if (changed.length === 0) return true;
    log(`why ${label}: props ${changed.join(", ")}`);
    return false;
  };
}

/** For a component driven by state and context: names which of `values` changed since its last render. */
export function usePerfWhy(label: string, values: Record<string, unknown>): void {
  const last = useRef<Record<string, unknown> | null>(null);
  if (!on) return;
  const prev = last.current;
  last.current = values;
  if (!prev) return;
  const changed = changedKeys(prev, values);
  log(`why ${label}: ${changed.length ? changed.join(", ") : "none of the watched values"}`);
}

/** A one-off fact for the trace, e.g. why the launch cover chose its animation. */
export function perfNote(line: string): void {
  if (on) log(line);
}
