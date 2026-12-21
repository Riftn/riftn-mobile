// Local review only. Supply current viewer-scoped rows on every interaction.
export interface ReviewPost {
  tokenId: string | number;
  title: string;
  authorAddress?: string;
  isOwner?: boolean;
  kind: 'post' | 'image' | 'video' | 'audio';
  isRepost?: boolean;
  isOptimistic?: boolean;
  isLivePost?: boolean;
}

export interface ReviewContext {
  viewer: string;
  profile: string;
  posts: readonly ReviewPost[];
}

export interface PostSelection {
  readonly owner: string;
  readonly ids: readonly string[];
}

function address(value: string) {
  return value.trim().toLowerCase();
}

function profileOwner({ viewer, profile }: ReviewContext) {
  const owner = address(viewer);
  return owner && owner === address(profile) ? owner : null;
}

export function startPostSelection(context: ReviewContext): PostSelection | null {
  const owner = profileOwner(context);
  return owner ? { owner, ids: [] } : null;
}

function tokenKey(value: string | number) {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) return null;
  const id = String(value);
  return /^[1-9]\d*$/.test(id) ? id : null;
}

function currentPosts(selection: PostSelection, context: ReviewContext) {
  const posts = new Map<string, ReviewPost | null>();
  if (profileOwner(context) !== selection.owner) return posts;

  for (const post of context.posts) {
    const id = tokenKey(post.tokenId);
    if (!id) continue;
    // A conflicting or duplicated row needs a fresh, unambiguous snapshot.
    const owned = post.authorAddress
      ? address(post.authorAddress) === selection.owner
      : post.isOwner === true;
    const eligible = owned && !post.isRepost && !post.isOptimistic && !post.isLivePost;
    posts.set(id, eligible && !posts.has(id) ? post : null);
  }
  return posts;
}

export function toggleReviewPost(selection: PostSelection, context: ReviewContext, tokenId: string | number): PostSelection {
  const id = tokenKey(tokenId);
  if (!id || profileOwner(context) !== selection.owner) return selection;
  if (selection.ids.includes(id)) {
    return { ...selection, ids: selection.ids.filter(key => key !== id) };
  }
  if (!currentPosts(selection, context).get(id)) return selection;
  return { ...selection, ids: [...selection.ids, id] };
}

// Preserve missing or ineligible selections for explicit reconsideration.
export function reviewSelectedPosts(selection: PostSelection, context: ReviewContext) {
  const posts = currentPosts(selection, context);
  const items = selection.ids.map(id => {
    const post = posts.get(id);
    return post
      ? { id, available: true as const, title: post.title, kind: post.kind }
      : { id, available: false as const };
  });
  return { items, count: items.length, complete: items.length > 0 && items.every(item => item.available) };
}

// Limit the picker to the current snapshot. Never select newly arrived rows.
export function profileReviewRows(context: ReviewContext) {
  const empty = startPostSelection(context);
  if (!empty) return [];
  return Array.from(currentPosts(empty, context), ([id, post]) =>
    post ? { id, title: post.title, kind: post.kind } : null
  ).filter((row): row is NonNullable<typeof row> => row !== null);
}
