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
