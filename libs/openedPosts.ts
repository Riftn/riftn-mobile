/**
 * Mature posts the viewer has chosen to open this app session, so a post
 * uncovered on a card is not covered again when it goes full screen.
 */
const opened = new Set<string>();

export function markMatureOpened(tokenId: string | number | null | undefined): void {
  if (tokenId != null) opened.add(String(tokenId));
}

export function openedMature(): ReadonlySet<string> {
  return opened;
}
