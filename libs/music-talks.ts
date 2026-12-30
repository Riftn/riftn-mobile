/**
 * Which sound recordings are people talking (podcasts, town halls) and which
 * are songs. The Music page lists them apart. The site keeps the same rules in
 * src/lib/music-talks.ts.
 */

/** Said outright by whoever posted it. */
const TALK = /\b(podcasts?|talk ?show|interviews?|town ?halls?|audio ?books?|episodes?)\b/i;
/** Any of these makes it a song, whatever else it is filed under. */
const SONG = /music|song|\btunes?\b|\b(beats?|remix|dj|techno|trance|house|rap|trap|ambient|melody|instrumental|ep|album|track|single)\b/i;
/** What people talk about. Only "General" says nothing, so those stay with the songs. */
const SUBJECT = /^(tech|technology|innovation|news|politics|econom\w*|business|marketing|finance|crypto|history|philosophy|education|science|health|motivation|inspirational|worship|religion|faith|family|life|lifestyle|storytelling|stories)$/i;

export interface TalkFacts {
  category?: string | string[] | null;
  name?: string | null;
  title?: string | null;
  description?: string | null;
}

export function isTalk(post: TalkFacts): boolean {
  const categories = ([] as string[]).concat(post.category ?? []).map(String);
  const words = [post.name || post.title, post.description].filter(Boolean).join(' ');
  if (categories.some(category => TALK.test(category))) return true;
  if (categories.some(category => SONG.test(category))) return false;
  if (TALK.test(words)) return true;
  if (SONG.test(words)) return false;
  return categories.some(category => SUBJECT.test(category.trim()));
}

/** A stage that was held as a town hall, by its title. */
export function isTownHall(title?: string | null): boolean {
  return /town ?hall|\bAMA\b/i.test(title ?? '');
}
