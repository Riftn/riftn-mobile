export type CommunityPostShare = { token_id: number; shared_by: string; created_at: string };

export { parsePostTarget as communityPostTarget, validPostId as validCommunityPostId } from './post-target';

/** Resolve originals in small batches; one deleted post must not hide the rest. */
export async function resolveCommunityPosts<T>(ids: string[], fetchPost: (id: string) => Promise<T>): Promise<T[]> {
  const posts: T[] = [];
  for (let start = 0; start < ids.length; start += 4) {
    const batch = await Promise.all(ids.slice(start, start + 4).map(id => fetchPost(id).catch(() => null)));
    for (const post of batch) if (post !== null) posts.push(post);
  }
  return posts;
}

export function uniqueCommunityPosts<T>(posts: T[], idOf: (post: T) => string): T[] {
  const seen = new Set<string>();
  return posts.filter(post => {
    const id = idOf(post);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
