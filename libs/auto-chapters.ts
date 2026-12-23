/**
 * A creator's switch for the chapters Riftn works out from speech, shown under
 * the player on the website. Public `customs`, same key and values as web;
 * absent = shown. Times written in the caption always show.
 */
export const AUTO_CHAPTERS_KEY = 'autoChapters';

export function autoChaptersShown(customs: Record<string, unknown> | null | undefined): boolean {
  return customs?.[AUTO_CHAPTERS_KEY] !== 'hidden';
}
