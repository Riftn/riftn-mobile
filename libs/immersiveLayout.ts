// Leave the stats their own row on phones and at larger accessibility sizes.
export function inlineChannelStats(width: number, fontScale: number) {
  return width >= 640 && fontScale <= 1.3;
}
