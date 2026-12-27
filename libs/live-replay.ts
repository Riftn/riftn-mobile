/**
 * Replay resolution for ended livestreams.
 *
 * The backend records every stream, moves the finished file into Riftn's own
 * bucket and deletes the provider's copy — so a replay is a plain mp4 on the
 * CDN, not an HLS playlist, and it only exists once that capture reports
 * `ready`. The live ladder is dead the moment ingest stops, so an ended stream
 * with no replay has nothing to play at all.
 *
 * The web app mirrors this in `src/lib/live-replay.ts` (and the replay
 * watcher in `src/lib/live-replay-watch.ts`). The two must agree:
 * they resolve the same streams for the same users.
 */

interface RecordingRecord {
  status?: string;
  url?: string;
  /** Set when the capture was cut down to the creator's daily allowance. */
  truncated?: boolean;
  durationSec?: number;
}

/**
 * Deliberately strict about `status`: a failed or skipped capture still writes
 * a recording object, and handing a card half a record would put a play button
 * over a URL that does not exist.
 */
export function extractReplayUrl(stream: unknown): string | undefined {
  const recording = (stream as { recording?: RecordingRecord } | null | undefined)?.recording;
  if (!recording || recording.status !== "ready") return undefined;
  return recording.url || undefined;
}

/**
 * Whether the stored replay is only the opening stretch of the broadcast —
 * the card labels it PARTIAL rather than presenting a cut as the whole show.
 */
export function isReplayTruncated(stream: unknown): boolean {
  const recording = (stream as { recording?: RecordingRecord } | null | undefined)?.recording;
  return recording?.status === "ready" && !!recording.truncated;
}

/** Length of the captured replay, when the capture recorded one. */
export function replayDurationSec(stream: unknown): number | undefined {
  const recording = (stream as { recording?: RecordingRecord } | null | undefined)?.recording;
  return recording?.status === "ready" ? recording.durationSec : undefined;
}

/**
 * Where an ended broadcast's replay stands, as far as the client can tell.
 *
 * - `ready`: a playable recording exists — play it like any other video.
 * - `pending`: the stream ended and the capture is still being moved into the
 *   bucket (it routinely takes several minutes). Keep checking.
 * - `none`: recording was off or deliberately skipped. Nothing is coming.
 * - `failed`: the capture was attempted and failed. Nothing is coming.
 * - `expired`: no answer after the wait window. Stop asking; show the plain
 *   ended state rather than promising a replay forever.
 *
 * Missing metadata and transient errors are `pending`, never `none`: an old
 * record without a recording object is not proof that recording was off.
 */
export type ReplayPhase = 'ready' | 'pending' | 'none' | 'failed' | 'expired';

export interface ReplayInfo {
  phase: ReplayPhase;
  url?: string;
  truncated?: boolean;
  durationSec?: number;
}

/** How long after a stream ends the client keeps waiting for its replay. */
export const REPLAY_WAIT_MS = 30 * 60_000;

const NONE_STATUSES = new Set(['disabled', 'skipped', 'none', 'off', 'not_recorded']);
const FAILED_STATUSES = new Set(['failed', 'error', 'errored']);

interface ReplayStreamShape {
  recording?: RecordingRecord & { durationSec?: number };
  endedAt?: string;
  updatedAt?: string;
  startedAt?: string;
  playbackUrl?: string;
}

/**
 * A replay URL is only usable when it is an https file that is not the live
 * ladder. The live playlist dies with ingest; handing it back as a "replay"
 * is what produced a frozen 0:00 player.
 */
export function isPlayableReplayUrl(url: unknown, liveUrls: readonly (string | undefined)[] = []): url is string {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return false;
  if (/\.m3u8(\?|$)/i.test(url) || /\/hls\//i.test(url)) return false;
  return !liveUrls.some(live => !!live && live === url);
}

/** When the stream ended, best effort. */
export function streamEndedAtMs(stream: unknown): number | undefined {
  const value = stream as ReplayStreamShape | null | undefined;
  for (const field of [value?.endedAt, value?.updatedAt]) {
    const at = Date.parse(field ?? '');
    if (Number.isFinite(at)) return at;
  }
  return undefined;
}

/**
 * Classify an ENDED stream's replay. The caller decides whether the stream is
 * over; this only reads the recording. `endedAtMs` overrides the record's own
 * timestamps (a card that watched the stream end in place knows better).
 */
export function replayInfo(
  stream: unknown,
  { now = Date.now(), endedAtMs, liveUrls = [] }: { now?: number; endedAtMs?: number; liveUrls?: readonly (string | undefined)[] } = {},
): ReplayInfo {
  const value = stream as ReplayStreamShape | null | undefined;
  const recording = value?.recording;
  const status = String(recording?.status ?? '').toLowerCase();
  if (status === 'ready' && isPlayableReplayUrl(recording?.url, [...liveUrls, value?.playbackUrl])) {
    return { phase: 'ready', url: recording!.url, truncated: !!recording!.truncated, durationSec: recording!.durationSec };
  }
  if (NONE_STATUSES.has(status)) return { phase: 'none' };
  if (FAILED_STATUSES.has(status)) return { phase: 'failed' };
  const ended = endedAtMs ?? streamEndedAtMs(value);
  // Without any timestamp the only evidence of age is the start; a stream
  // that started a day ago is not about to finish processing.
  const started = Date.parse(value?.startedAt ?? '');
  if (ended == null && Number.isFinite(started) && now - started > 24 * 60 * 60_000) return { phase: 'expired' };
  if (ended != null && now - ended > REPLAY_WAIT_MS) return { phase: 'expired' };
  return { phase: 'pending' };
}

/** Terminal phases never need another check. */
export function isReplaySettled(phase: ReplayPhase): boolean {
  return phase !== 'pending';
}

/**
 * Delay before recheck number `attempt` (0-based): quick at first, since most
 * captures land within a few minutes, then easing off to a ceiling.
 */
export function replayRecheckDelay(attempt: number): number {
  const steps = [5_000, 10_000, 15_000, 20_000, 30_000];
  return attempt < steps.length ? steps[attempt] : 45_000;
}

/** The recording and timing fields an ended live's replay state is read from. */
export function replayRecordOf(stream: unknown): { recording?: unknown; endedAt?: string; updatedAt?: string; startedAt?: string } | undefined {
  const value = stream as { recording?: unknown; endedAt?: string; updatedAt?: string; startedAt?: string } | null | undefined;
  if (!value || typeof value !== 'object') return undefined;
  return { recording: value.recording, endedAt: value.endedAt, updatedAt: value.updatedAt, startedAt: value.startedAt };
}
