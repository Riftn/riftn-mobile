// A public lookup may fail for a private or processing post. A bare 404 is ambiguous.
export async function confirmedMissingPost(response: Response, tokenId: string): Promise<boolean> {
  if (response.status === 410) return true;
  if (response.status !== 200 && response.status !== 404) return false;
  try {
    const body = await response.json();
    const post = body?.result ?? body;
    if (post?.tokenId != null && String(post.tokenId) !== tokenId) return false;
    if (post?.isDeleted === true) return true;
    // The processing response has the same error text plus a processing flag.
    return response.status === 404 && body?.error === "Post not found" && Object.keys(body).length === 1;
  } catch {
    return false;
  }
}

type Position = { tokenId: string; chainId: number; postDeleted?: boolean };

export function hasDeletedPosition(positions: Position[], offer: { token_id: string; chain_id: number }) {
  return positions.some(p => p.postDeleted && p.chainId === offer.chain_id && p.tokenId === String(offer.token_id));
}
