/**
 * The community on screen, when the reader is a member of it. A new post
 * started there belongs to it, whichever button started it.
 */
let open: string | null = null;

/** Called by the community screen while it is in front. Returns the undo. */
export function setPostingCommunity(slug: string): () => void {
  open = slug;
  return () => { if (open === slug) open = null; };
}

export const postingCommunity = (): string | undefined => open ?? undefined;
