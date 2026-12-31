import { stripSoundtrackTag } from "./parseSoundtrack";

/**
 * The words on the card of a post without a picture. The post's title is
 * already written beside or under every card, so the card shows the post's own
 * words, and a title repeated at the start of them is left out. When the place
 * around the card has no title to show, the card shows it.
 */
export function fractionCardWords(
  shownTitle: string | null | undefined,
  post: { title?: string | null; text?: string | null } | null | undefined,
): string {
  const text = stripSoundtrackTag(post?.text);
  const title = (shownTitle || "").trim();
  if (!title) return (post?.title || "").trim() || text;
  if (!text.startsWith(title)) return text;
  const rest = text.slice(title.length);
  // "The" is not the start of "There".
  if (/^[\p{L}\p{N}]/u.test(rest)) return text;
  return rest.replace(/^[\s:.,–—-]+/, "");
}
