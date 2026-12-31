/**
 * What a box should hold when the keyboard speaks up right after a send.
 *
 * iPhone finishes the word being typed (autocorrect, a predicted ending) after
 * the box has already been emptied, and reports the whole sent message again.
 * Taken at face value, the message that just left came back into the box.
 *
 * Returns the text to keep, or null when `next` is ordinary typing.
 */
export const LATE_COMMIT_MS = 700;

export type SentText = { text: string; at: number };

export function afterLateCommit(sent: SentText | null, next: string, now: number = Date.now()): string | null {
  if (!sent || now - sent.at > LATE_COMMIT_MS) return null;
  const was = sent.text.trim();
  const is = next.trim();
  // One letter back is as likely to be the next message.
  if (was.length < 2 || is.length < 2) return null;
  if (is === was) return "";
  // The next message, typed on to the end of what had not been cleared yet.
  if (next.startsWith(sent.text) && /^\s/.test(next.slice(sent.text.length))) return next.slice(sent.text.length).trimStart();
  // The same message with its last word corrected.
  const head = was.slice(0, was.lastIndexOf(" ") + 1);
  if (head && is.startsWith(head) && !is.slice(head.length).includes(" ")) return "";
  if (!head && !is.includes(" ") && Math.abs(is.length - was.length) <= 2 && is.slice(0, 2).toLowerCase() === was.slice(0, 2).toLowerCase()) return "";
  return null;
}
