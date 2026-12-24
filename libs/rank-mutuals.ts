type Face = { address: string; avatarImageUrl?: string; avatarUrl?: string };
type Address = string | undefined;

export function interactionScores(chats: Address[], likes: Address[]) {
  const scores = new Map<string, number>();
  for (const address of likes) {
    if (!address) continue;
    const key = address.toLowerCase();
    scores.set(key, Math.min(3, (scores.get(key) ?? 0) + 1));
  }
  for (const address of new Set(chats.map(a => a?.toLowerCase()))) {
    if (address) scores.set(address, (scores.get(address) ?? 0) + 4);
  }
  return scores;
}

export function rankMutuals<T>(items: T[], face: (item: T) => Face, scores: Map<string, number>) {
  function score(item: T) {
    const user = face(item);
    const avatar = user.avatarImageUrl?.trim() || user.avatarUrl?.trim();
    return (avatar ? 3 : 0) + (scores.get(user.address.toLowerCase()) ?? 0);
  }
  // Stable ties preserve the server's newest-follow order.
  return [...items].sort((a, b) => score(b) - score(a)).slice(0, 5);
}

// Keep only scores, scoped to the current viewer. Coalesce concurrent profile opens.
let cache: { viewer: string; expires: number; scores: Promise<Map<string, number>> } | undefined;

export function recentScores(viewer: string, chats: () => Promise<Address[]>, likes: () => Promise<Address[]>) {
  if (!cache || cache.viewer !== viewer || cache.expires <= Date.now()) {
    cache = {
      viewer,
      expires: Date.now() + 300_000,
      scores: Promise.all([chats().catch(() => []), likes().catch(() => [])])
        .then(([contacts, authors]) => interactionScores(contacts, authors)),
    };
  }
  return cache.scores;
}
