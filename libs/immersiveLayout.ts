// Leave the stats their own row on phones and at larger accessibility sizes.
export function inlineChannelStats(width: number, fontScale: number) {
  return width >= 640 && fontScale <= 1.3;
}

// Returning from the player refocuses the grid without starting it again.
export function shortsEntryState(selected: boolean, launched: boolean, ready: boolean) {
  const launch = selected && !launched && ready;
  return { launch, launched: selected && (launched || launch) };
}

// Six actions share the space between the creator and scrubber. Preserve the
// existing compact controls if the available height cannot fit full circles.
export function immersiveRailGap(available: number) {
  const spare = available - 144 - 6 * 66;
  return spare < 0 ? null : Math.min(12, Math.floor(spare / 5));
}

// A 52pt cell places its centre 62pt from the right edge on a portrait phone.
export function immersiveRailRight(safeRight: number) {
  return Math.max(36, safeRight);
}
