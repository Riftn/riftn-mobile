/**
 * The Early supporter badge's own switch (Requests a25a142f / 6f4d8f2f).
 * Stored in the profile's `customs.earlySupporterBadge`: "shown" or "hidden".
 * With no choice made it follows the Badge Museum switch, as it always did.
 */
export type EarlySupporterPref = "shown" | "hidden";

export function readEarlySupporterPref(customs: Record<string, unknown> | null | undefined): EarlySupporterPref | null {
  const value = customs?.earlySupporterBadge;
  return value === "shown" || value === "hidden" ? value : null;
}

export function showEarlySupporterBadge(customs: Record<string, unknown> | null | undefined, museumShown: boolean): boolean {
  const pref = readEarlySupporterPref(customs);
  return pref ? pref === "shown" : museumShown;
}
