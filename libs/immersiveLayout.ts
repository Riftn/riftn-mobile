// Leave the stats their own row on phones and at larger accessibility sizes.
export function inlineChannelStats(width: number, fontScale: number) {
  return width >= 640 && fontScale <= 1.3;
}

// Returning from the player refocuses the grid without starting it again.
export function shortsEntryState(selected: boolean, launched: boolean, ready: boolean) {
  const launch = selected && !launched && ready;
  return { launch, launched: selected && (launched || launch) };
}
