/** One emoji, with its skin tone, joined parts or flag, and nothing else. */
const ONE = '[\\u{1F000}-\\u{1FAFF}\\u{2600}-\\u{27BF}\\u{2B00}-\\u{2BFF}\\u{231A}\\u{231B}\\u{23E9}-\\u{23FA}](?:\\uFE0F|[\\u{1F3FB}-\\u{1F3FF}])*';
const SOLO = new RegExp(`^(?:[\\u{1F1E6}-\\u{1F1FF}]{2}|${ONE}(?:\\u200D${ONE})*)$`, 'u');

/** The emoji when a message is that single emoji, so private chats can show it big. */
export function soloEmoji(text?: string | null): string | null {
  const line = (text || '').trim();
  return line.length <= 24 && SOLO.test(line) ? line : null;
}
