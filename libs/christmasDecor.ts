/**
 * Christmas decorations (components/Christmas/XmasDecor), First snow: snow on
 * the bars, posts, Moments and your picture, warm lights under the top pill
 * and the tab bar, a snowy Home and a gift on Create. The theme does not change.
 * Off by default (Settings > Appearance, `christmasDecor` pref, web's key).
 * Web draws the same set (src/lib/christmas-decor.ts).
 *
 * It switches itself off after 30 December, when the New Year fireworks
 * start, local time: the switch and every
 * decoration go away with no setting change needed.
 */

/** Last moment the decorations show: 30 December 2026, 23:59 local time. */
export const CHRISTMAS_DECOR_END = new Date(2026, 11, 30, 23, 59, 59, 999);

/** Before the end date, in the phone's own time zone. */
export function isChristmasDecorSeason(now: Date = new Date()): boolean {
  return now.getTime() <= CHRISTMAS_DECOR_END.getTime();
}

/** What the nav shows: switched on, and still in season. */
export function christmasDecorShown(enabled: boolean, now: Date = new Date()): boolean {
  return enabled && isChristmasDecorSeason(now);
}
