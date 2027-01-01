/**
 * Linked steps: when something happens, do this, then that. Each step waits
 * its own time after the one before it.
 *
 * Time is counted only while not paused, the same moment never starts a
 * sequence twice, and a cancelled one leaves nothing waiting.
 */
import type { Moment, Sequence, Step } from './config';

export interface Happening {
  /** The same moment has the same key wherever it is heard. */
  key: string;
  on: Moment;
  /** The amount, the share of the goal in percent, or the hype level. */
  value: number;
  /** For a goal: the share it stood at before, so a mark is passed only once. */
  from?: number;
  /** Which rule fired. */
  rule?: string;
}

export function matches(t: { on: Moment; min: number; rule: string }, h: Happening): boolean {
  const min = t.on === 'goal' && !t.min ? 100 : t.min;
  return t.on === h.on && h.value >= min && (h.from === undefined || h.from < min) && (t.on !== 'rule' || !t.rule || t.rule === h.rule);
}

interface Running {
  id: string;
  steps: Array<Step & { at: number }>;
}

const MAX_RUNNING = 3;

export class Sequencer {
  private list: Sequence[] = [];
  private running: Running[] = [];
  private last = new Map<string, number>();
  private seen: string[] = [];
  private clock = 0;
  private wasAt: number | null = null;
  private stopped = false;

  constructor(private run: (step: Step) => void) {}

  set(list: Sequence[]) {
    this.list = list;
    // One that was removed or switched off stops where it is.
    this.running = this.running.filter((r) => list.some((s) => s.id === r.id && s.enabled));
  }

  hear(h: Happening) {
    if (this.stopped) return;
    for (const s of this.list) {
      if (!s.enabled || !s.steps.length || !matches(s, h)) continue;
      const key = `${s.id}|${h.key}`;
      if (this.seen.includes(key)) continue;
      const last = this.last.get(s.id);
      if (last !== undefined && this.clock - last < s.cooldownSec * 1000) continue;
      if (this.running.some((r) => r.id === s.id) || this.running.length >= MAX_RUNNING) continue;
      this.seen.push(key);
      if (this.seen.length > 100) this.seen.shift();
      this.start(s);
    }
  }

  /** Run one now, for the creator's preview: no cooldown, and a second press starts it over. */
  play(s: Sequence) {
    this.cancel(s.id);
    this.start(s);
  }

  private start(s: Sequence) {
    this.last.set(s.id, this.clock);
    let at = this.clock;
    this.running.push({ id: s.id, steps: s.steps.map((step) => ({ ...step, at: (at += step.delayMs) })) });
  }

  cancel(id?: string) {
    this.running = id ? this.running.filter((r) => r.id !== id) : [];
  }

  pause(on: boolean) {
    this.stopped = on;
  }

  get busy() {
    return this.running.length > 0;
  }

  step(now: number) {
    const gone = this.wasAt === null ? 0 : Math.max(0, now - this.wasAt);
    this.wasAt = now;
    if (this.stopped) return;
    this.clock += gone;
    for (const r of [...this.running]) {
      while (r.steps.length && r.steps[0].at <= this.clock) this.run(r.steps.shift()!);
    }
    this.running = this.running.filter((r) => r.steps.length);
  }
}
