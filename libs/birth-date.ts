/**
 * Dates of birth: the sign-up step and the mature content step.
 *
 * Saved as the private `birthDate` preference (YYYY-MM-DD, same key as web),
 * never on the public profile.
 */
export const BIRTH_DATE_PREF = "birthDate";
export const ADULT_AGE = 18;

/** Whole years between a birth date and today. */
export function ageOn(birth: Date, today = new Date()): number {
  let age = today.getFullYear() - birth.getFullYear();
  if (today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())) age -= 1;
  return age;
}

export function birthToIso(birth: Date): string {
  return `${birth.getFullYear()}-${String(birth.getMonth() + 1).padStart(2, "0")}-${String(birth.getDate()).padStart(2, "0")}`;
}

/** A saved date, or null when it is missing or not a real day in the past. */
export function birthFromIso(value: unknown, today = new Date()): Date | null {
  const match = typeof value === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  if (!match) return null;
  const birth = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return birthToIso(birth) === value && birth <= today ? birth : null;
}
