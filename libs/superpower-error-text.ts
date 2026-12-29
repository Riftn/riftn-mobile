import type { TFunction } from 'i18next';

type Rule = [RegExp, string, (m: RegExpMatchArray, language: string) => Record<string, unknown>];

const formatDay = (iso: string, language: string) => {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return date.toLocaleDateString(language, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  } catch {
    return iso;
  }
};

// The booking API only returns English sentences (no error codes), so the
// known ones are matched here and shown in the reader's language.
const RULES: Rule[] = [
  [/one Signal Flare every 24 hours/i, 'superpowers.errors.flareCooldown', () => ({})],
  [/already sent a flare for that post/i, 'superpowers.errors.flareAlreadySent', () => ({})],
  [
    /used all (\d+) of your Signal Flares this cycle\.\s*More on (\d{4}-\d{2}-\d{2})/i,
    'superpowers.errors.flaresUsedUp',
    (m, lang) => ({ total: Number(m[1]), date: formatDay(m[2], lang) }),
  ],
  [
    /used all (\d+) of your boosts this cycle\.\s*More on (\d{4}-\d{2}-\d{2})/i,
    'superpowers.errors.boostsUsedUp',
    (m, lang) => ({ total: Number(m[1]), date: formatDay(m[2], lang) }),
  ],
  [/sent immediately and cannot be scheduled/i, 'superpowers.errors.notificationNoSchedule', () => ({})],
  [/^SuperPowers need a staking badge/i, 'superpowers.errors.needsBadge', () => ({})],
  [/^(.+) unlocks at (.+)$/i, 'superpowers.errors.unlocksAt', m => ({ power: m[1], tier: m[2] })],
  [/^That superpower is not available yet$/i, 'superpowers.errors.notAvailable', () => ({})],
  [/^That post is not available$/i, 'superpowers.errors.postUnavailable', () => ({})],
  [/^Only public posts can be boosted$/i, 'superpowers.errors.publicOnly', () => ({})],
  [/^You can only boost your own posts$/i, 'superpowers.errors.ownPostsOnly', () => ({})],
  [/^Mature posts cannot be boosted/i, 'superpowers.errors.matureBlocked', () => ({})],
  [/can have (\d+) boosts running or queued at once/i, 'superpowers.errors.tooManyRunning', m => ({ max: Number(m[1]) })],
];

/**
 * A SuperPower booking failure as a sentence in the reader's language.
 * Unknown server sentences are shown as-is only to English readers; everyone
 * else gets the translated fallback.
 */
export function superpowerErrorText(
  error: unknown,
  t: TFunction,
  language: string | undefined,
  fallbackKey: string,
): string {
  const lang = language || 'en';
  const raw = typeof error === 'string' ? error : (error as { message?: unknown } | null)?.message;
  const message = typeof raw === 'string' ? raw.trim() : '';
  if (message) {
    for (const [pattern, key, vars] of RULES) {
      const match = message.match(pattern);
      if (match) return String(t(key, vars(match, lang)));
    }
    if (lang.toLowerCase().startsWith('en')) return message;
  }
  return String(t(fallbackKey));
}
