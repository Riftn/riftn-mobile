/**
 * A GIF copied with "Copy media" travels as its address, because a picture on
 * the clipboard keeps only one frame. This spots that address when it lands in
 * a chat box, so the box can take the moving GIF instead of printing a link.
 */
const GIF_HOST = /^(media\d*|i)\.giphy\.com$|^media\d*\.tenor\.com$|^c\.tenor\.com$/i;

// The last GIF copied here: one whose address has no .gif in it (a pack GIF,
// an upload) is still known for what it is.
let lastCopied: string | null = null;
export function rememberCopiedGif(url: string): void {
  lastCopied = url.trim();
}

/** The GIF's address when the text is one GIF link and nothing else. */
export function gifLink(text: string): string | null {
  const value = text.trim();
  if (!/^https?:\/\/\S+$/i.test(value)) return null;
  if (value === lastCopied) return value;
  const parts = /^https?:\/\/([^/?#]+)([^?#]*)/i.exec(value);
  if (!parts) return null;
  const [, host, path] = parts;
  if (/\.gif$/i.test(path)) return value;
  // GIPHY and Tenor also serve the same GIFs as .webp, or with no ending.
  return GIF_HOST.test(host) && !/\.(mp4|webm|html?)$/i.test(path) ? value : null;
}

/**
 * The GIF link that one edit put into a text box, or null. A phone's text box
 * has no paste event, so the edit is read off the text before and after it.
 */
export function pastedGif(before: string, after: string): string | null {
  const room = Math.min(before.length, after.length);
  const same = (limit: number, at: (text: string, i: number) => string) => {
    let n = 0;
    while (n < limit && at(before, n) === at(after, n)) n++;
    return n;
  };
  const fromStart = (text: string, i: number) => text[i];
  const fromEnd = (text: string, i: number) => text[text.length - 1 - i];
  // Words that begin or end like the link can hide where it starts, so the
  // text is compared from the front first and then from the back.
  const head = same(room, fromStart);
  const front = gifLink(after.slice(head, after.length - same(room - head, fromEnd)));
  if (front) return front;
  const tail = same(room, fromEnd);
  return gifLink(after.slice(same(room - tail, fromStart), after.length - tail));
}
