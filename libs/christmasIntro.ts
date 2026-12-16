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

/** Use the local calendar, including on devices either side of UTC midnight. */
export function christmasIntroPlan(now: Date) {
  const day = now.getDate();
  return {
    scene: day === 24 ? 'midnight-flyby' : 'golden-spiral',
    countdown: day <= 24,
  } as const;
}
