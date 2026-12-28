import { getLiveStream, type LiveStreamEntity } from "../services/live.service";
import { deletePost } from "../services/nft.service";

/**
 * Takes down the post of a live that never went on air, and only that. This
 * phone can be wrong about it: after a server restart one was live with people
 * watching while its own screen still said "connecting", and leaving it deleted
 * the post and the replay. `startedAt` is set by the server when a live really
 * airs, so it decides, and a server that can't be asked keeps the post.
 * Web twin: riftn-web src/lib/live-never-aired.ts.
 */
export async function removeIfNeverAired(tokenId: string | number, streamId?: string): Promise<boolean> {
  if (streamId) {
    const res = await getLiveStream(streamId, { history: false }).catch(() => null);
    const stream = ((res as { result?: LiveStreamEntity } | null)?.result ?? res) as LiveStreamEntity | null;
    if (!stream?.address || stream.startedAt) return false;
  }
  await deletePost(tokenId);
  return true;
}
