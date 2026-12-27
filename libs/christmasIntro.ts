/**
 * The December intro (components/Christmas/ChristmasIntro.tsx) and its
 * Settings switch. Web plays the same intro (src/lib/christmas-intro.ts).
 */

/** December, in the phone's own time zone. */
export function isDecember(now: Date): boolean {
  return now.getMonth() === 11;
}

/** The home logo follows the local date, even when the intro is off. */
export function isChristmasDay(now: Date = new Date()): boolean {
  return isDecember(now) && now.getDate() === 25;
}

/** Whether to play the intro now: December, and not switched off in Settings. */
export function christmasIntroDue(now: Date, enabled: boolean): boolean {
  return enabled && isDecember(now);
}

/** The account flag in `customs`, shared with web (src/lib/christmas-intro). */
export const CHRISTMAS_INTRO_SEEN_FIELD = 'xmasIntroSeen';
/** This phone's mark, set the moment the intro starts. Holds the year. */
export const CHRISTMAS_INTRO_SEEN_KEY = 'riftn.xmasIntroSeen';

/** The season a "seen" mark belongs to: the local year, so next December plays once more. */
export function christmasSeason(now: Date = new Date()): string {
  return String(now.getFullYear());
}

/** A stored device mark or account value counts for this season only. */
export function christmasIntroSeenValue(value: unknown, now: Date = new Date()): boolean {
  return value != null && String(value) === christmasSeason(now);
}

export function christmasIntroSeenOnAccount(
  customs: Record<string, unknown> | null | undefined,
  now: Date = new Date(),
): boolean {
  return christmasIntroSeenValue(customs?.[CHRISTMAS_INTRO_SEEN_FIELD], now);
}

/** Use the local calendar, including on devices either side of UTC midnight. */
export function christmasIntroPlan(now: Date) {
  const day = now.getDate();
  return {
    scene: day === 24 ? 'midnight-flyby' : 'golden-spiral',
    countdown: day <= 24,
  } as const;
}
