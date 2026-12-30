/**
 * Starting a reply puts "@name " at the front of the box. Cancelling the
 * reply (the X on the "Replying to" chip) takes it off again while it is still
 * the untouched prefix, and keeps whatever else was typed.
 */
export function dropReplyMention(text: string, name: string | null | undefined): string {
  if (!name) return text;
  const tag = `@${name}`;
  if (!text.startsWith(tag)) return text;
  const rest = text.slice(tag.length);
  // @annabel is not @anna: a longer handle stays.
  if (rest && !/^\s/.test(rest)) return text;
  return rest.replace(/^\s+/, "");
}

/** The "@name " a reply box opens with, so who you answer stays visible while you type. */
export function replyMention(name: string | null | undefined): string {
  return name ? `@${name} ` : "";
}

/** Nothing to send yet: blank, or only the name the box opened with. */
export function replyIsEmpty(text: string, name: string | null | undefined): boolean {
  return !dropReplyMention(text.trim(), name).trim();
}
