// Keep the existing title or untitled fallback as the primary label.
export function fractionPostNumber(title: string | null | undefined, tokenId: string | number) {
  const id = String(tokenId);
  if (!title?.trim() || !/^\d+$/.test(id)) return null;
  if (title.trim() === id || new RegExp(`[#＃]\\s*${id}(?!\\d)`).test(title)) return null;
  return `#${id}`;
}

/** The titles more than one listing carries: only those need the post number to tell them apart. */
export function sharedTitles(listings: readonly { post_title: string | null; token_id: string | number }[]): Set<string> {
  const first = new Map<string, string>();
  const shared = new Set<string>();
  for (const { post_title, token_id } of listings) {
    const title = post_title?.trim();
    if (!title) continue;
    const seen = first.get(title);
    if (seen === undefined) first.set(title, String(token_id));
    else if (seen !== String(token_id)) shared.add(title);
  }
  return shared;
}
