/**
 * Crowd energy for the Stage you are in.
 *
 * Built only from what every client in the room already receives: the
 * reaction broadcasts and the room's chat. Each event adds a little heat that
 * fades out over ~20 s, and the total is squashed onto 0-100, so the host and
 * every listener land on roughly the same number without a server keeping
 * score. Chat counts by its server timestamp, so someone who walks in late
 * reads the same value as everyone else within a few seconds.
 *
 * Kept outside React so the room does not re-render on every tick; the meter
 * subscribes and reads.
 *
 * @module libs/stage-crowd-energy
 */

const REACTION_WEIGHT = 1;
const CHAT_WEIGHT = 2.5;
/** Seconds for one event's heat to fall to ~37%. */
const DECAY_S = 20;
/** Heat that reads as ~63%: about six reactions in a few seconds. */
const SCALE = 6;
/** How far back events are kept, and the window the emoji stacks count over. */
const WINDOW_MS = 120_000;
/** The trend compares now with this long ago. */
const TREND_MS = 15_000;

interface EnergyEvent {
  at: number;
  weight: number;
  emoji?: string;
}

export interface CrowdEnergy {
  /** 0-100. */
  score: number;
  /** Points gained (+) or lost (-) over the last 15 s. */
  trend: number;
  /** Reactions in the last two minutes, busiest first. */
  stacks: Array<[emoji: string, count: number]>;
}

let roomId: string | null = null;
let events: EnergyEvent[] = [];
const chatSeen = new Set<string>();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach(cb => cb());
}

function enterRoom(spaceId: string) {
  if (roomId === spaceId) return;
  roomId = spaceId;
  events = [];
  chatSeen.clear();
}

function prune(now: number) {
  const cutoff = now - WINDOW_MS;
  if (events.length && events[0].at < cutoff) events = events.filter(e => e.at >= cutoff);
}

function insert(event: EnergyEvent) {
  // Chat history can arrive out of order; keep the list sorted by time.
  let i = events.length;
  while (i > 0 && events[i - 1].at > event.at) i--;
  events.splice(i, 0, event);
}

export function noteCrowdReaction(spaceId: string, emoji: string, at = Date.now()) {
  if (!spaceId || !emoji) return;
  enterRoom(spaceId);
  insert({ at, weight: REACTION_WEIGHT, emoji });
  prune(Date.now());
  emit();
}

/** Feed the room's chat list; already-counted messages are skipped. The host's own lines are not crowd. */
export function noteCrowdChat(
  spaceId: string,
  messages: ReadonlyArray<{ id: string; created_at: string; wallet_address?: string | null }>,
  hostWallet?: string | null,
) {
  if (!spaceId) return;
  enterRoom(spaceId);
  const now = Date.now();
  const host = hostWallet?.toLowerCase();
  let added = false;
  for (const m of messages) {
    if (!m?.id || chatSeen.has(m.id)) continue;
    chatSeen.add(m.id);
    if (host && m.wallet_address?.toLowerCase() === host) continue;
    const at = Math.min(now, Date.parse(m.created_at));
    if (!Number.isFinite(at) || at < now - WINDOW_MS) continue;
    insert({ at, weight: CHAT_WEIGHT });
    added = true;
  }
  if (added) {
    prune(now);
    emit();
  }
}

function scoreAt(t: number): number {
  let heat = 0;
  for (const e of events) {
    if (e.at > t) break;
    heat += e.weight * Math.exp(-(t - e.at) / 1000 / DECAY_S);
  }
  return Math.round(100 * (1 - Math.exp(-heat / SCALE)));
}

export function readCrowdEnergy(spaceId: string, now = Date.now()): CrowdEnergy {
  if (spaceId !== roomId) return { score: 0, trend: 0, stacks: [] };
  prune(now);
  const score = scoreAt(now);
  const trend = score - scoreAt(now - TREND_MS);
  const counts = new Map<string, number>();
  for (const e of events) if (e.emoji) counts.set(e.emoji, (counts.get(e.emoji) ?? 0) + 1);
  const stacks = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return { score, trend, stacks };
}

export function subscribeCrowdEnergy(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** Level words for the meter, as i18n keys. */
export function crowdEnergyLevelKey(score: number): string {
  if (score >= 75) return 'stages.crowdEnergy.onFire';
  if (score >= 45) return 'stages.crowdEnergy.buzzing';
  if (score >= 15) return 'stages.crowdEnergy.warming';
  return 'stages.crowdEnergy.quiet';
}
