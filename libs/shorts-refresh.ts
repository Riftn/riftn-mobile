// Shuffle a snapshot once. Later pages keep their server order after this prefix.
export function shuffledShortIds(ids: readonly string[], previousFirst?: string): string[] {
  const order = [...new Set(ids)];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (order.length > 1 && order[0] === previousFirst) {
    [order[0], order[1]] = [order[1], order[0]];
  }
  return order;
}

export function applyShortOrder<T>(items: T[], order: string[], idOf: (item: T) => string): T[] {
  const remaining = new Map(items.map(item => [idOf(item), item]));
  const result: T[] = [];
  for (const id of order) {
    const item = remaining.get(id);
    if (item !== undefined) result.push(item);
    remaining.delete(id);
  }
  return result.concat([...remaining.values()]);
}

// The viewer continues from the last loaded page, even when mixed photos
// and duplicate rows make the number of visible tiles an unreliable offset.
export function shortsContinuation(pages: readonly { shuffleSeed?: string }[], requestedSeed?: string) {
  return { initialPage: pages.length, shuffleSeed: pages[0]?.shuffleSeed ?? requestedSeed };
}
