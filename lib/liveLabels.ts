import type { LiveAudience, LiveStream } from '../services/live.service';

/** Match the generated titles that the phone also suppresses. */
export function liveHeading(stream: Pick<LiveStream, 'title' | 'account'>) {
  const title = stream.title?.trim();
  const names = [stream.account?.displayName?.trim(), stream.account?.username?.trim()];
  const creator = names.find(Boolean);
  const lower = title?.toLowerCase();
  const automatic = !title || names.some((name) => {
    const who = name?.replace(/^@/, '').toLowerCase();
    return !!who && (lower === who || lower === `${who} is live`);
  });
  return {
    title: automatic ? creator : title,
    subtitle: automatic ? undefined : creator,
    translate: !automatic,
  };
}

export function positiveCount(value?: number | null): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

/** Never show fewer viewers than listed names or guess a guest count. */
export function watchingCount(audience?: LiveAudience): number | undefined {
  if (!audience) return undefined;
  return positiveCount(Math.max(positiveCount(audience.watching) ?? 0, audience.here.length));
}
