/**
 * The December snow intro (components/Christmas/ChristmasIntro.tsx) and its
 * Settings switch. Web plays the same intro (src/lib/christmas-intro.ts).
 */

/** December, in the phone's own time zone. */
export function isDecember(now: Date): boolean {
  return now.getMonth() === 11;
}

/** Whether to play the intro now: December, and not switched off in Settings. */
export function christmasIntroDue(now: Date, enabled: boolean): boolean {
  return enabled && isDecember(now);
}
