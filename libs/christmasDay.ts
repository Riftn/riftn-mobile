/** The header logo follows the local calendar. */
export function isChristmasDay(now: Date = new Date()): boolean {
  return now.getMonth() === 11 && now.getDate() === 25;
}
