import { resolveArticleSlug, resolveNewPost } from '../services/nft.service';
import { parsePostTarget, validPostId } from './post-target';

export async function resolvePostTarget(raw: string): Promise<string | null> {
  const target = parsePostTarget(raw);
  if (!target) return null;
  if ('tokenId' in target) return target.tokenId;
  const post = 'slug' in target
    ? await resolveArticleSlug(target.slug)
    : await resolveNewPost(target.newPostId);
  return validPostId(post?.tokenId);
}
