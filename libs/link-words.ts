/**
 * One line that is only a Riftn link reads as the title in that link:
 * "riftn.com/app/post/waiting-for-the-bnb" shows "Waiting for the bnb".
 * Anything else comes back unchanged.
 */
const RIFTN_LINK = /^https?:\/\/(?:www\.)?(?:riftn\.com|dehub\.io)\/\S*?([^/?#\s]+)\/?(?:[?#]\S*)?$/i;

export function linkWords(text: string): string {
  const slug = RIFTN_LINK.exec(text.trim())?.[1];
  // Two words or more: an id or a single page name says less than the link.
  if (!slug || !slug.includes("-") || !/[a-z]{2}/i.test(slug)) return text;
  let words: string;
  try {
    words = decodeURIComponent(slug).replace(/-+/g, " ").trim();
  } catch {
    return text;
  }
  return words ? words[0].toUpperCase() + words.slice(1) : text;
}
