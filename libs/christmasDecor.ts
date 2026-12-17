/**
 * Christmas decorations (components/Christmas/XmasDecor): a snowy Home, a
 * gift on Create, Santa hats on the bell and your avatar, and a bow with
 * string lights on the top pill and the tab bar. The theme does not change.
 * Off by default (Settings > Appearance, `christmasDecor` pref, web's key).
 * Web draws the same set (src/lib/christmas-decor.ts).
 *
 * It switches itself off after 6 January, local time: the switch and every
 * decoration go away with no setting change needed.
 */

/** Last moment the decorations show: 6 January 2027, 23:59 local time. */
export const CHRISTMAS_DECOR_END = new Date(2027, 0, 6, 23, 59, 59, 999);

/** Before the end date, in the phone's own time zone. */
export function isChristmasDecorSeason(now: Date = new Date()): boolean {
  return now.getTime() <= CHRISTMAS_DECOR_END.getTime();
}

/** What the nav shows: switched on, and still in season. */
export function christmasDecorShown(enabled: boolean, now: Date = new Date()): boolean {
  return enabled && isChristmasDecorSeason(now);
}
