/**
 * A Short that jumps back to its start in its first seconds, without the
 * person seeking, was restarted by the app. This names what changed under it
 * (the player, its source, or neither), so the cause can be told from a report.
 */
const FIRST_SECONDS_MS = 12_000;
const MIN_PLAYED = 0.3;

interface Seen { id: string; player: object; source: string | null; time: number; since: number; at: number; reported: boolean }
let seen: Seen | null = null;

export interface ShortRestart { playedTo: number; sameplayer: boolean; samesource: boolean; sinceOpenMs: number; gapMs: number }

/** Call when the person seeks or swipes away, so the jump that follows is not taken for a restart. */
export function noteShortSeek(): void {
  seen = null;
}

export function noteShortClock(id: string, player: object, source: string | null, time: number, now = Date.now(), length = 0): ShortRestart | null {
  const last = seen;
  if (!last || last.id !== id || now - last.at > 5000) {
    seen = { id, player, source, time, since: now, at: now, reported: false };
    return null;
  }
  // A short clip that reached its end and plays again was not restarted.
  const ended = length > 0 && last.time >= length - 1;
  const restarted = !ended && time < MIN_PLAYED && last.time >= MIN_PLAYED && now - last.since < FIRST_SECONDS_MS;
  const result = restarted && !last.reported
    ? { playedTo: Math.round(last.time * 100) / 100, sameplayer: last.player === player, samesource: last.source === source, sinceOpenMs: now - last.since, gapMs: now - last.at }
    : null;
  seen = { ...last, player, source, time, at: now, reported: last.reported || restarted };
  return result;
}
