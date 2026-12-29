import type { QueryClient } from "@tanstack/react-query";
import { SessionExpiredError } from "./api.client";
import { engagementGeneration, isFailedResponse, markReactionSettled, revertEngagement } from "./engagementCache";
import { cacheConfirmedReaction } from "./liveCounts";
import { hideDislikedPost, restoreDislikedPost } from "./disliked-posts-store";
import { settledReaction, type PostReaction } from "./reactions";
import { reactToNFT, voteOnNFT } from "../services/nft.service";

// Votes in flight, per post. Shared by every mounted card for that post, so
// the lists HomeScreen keeps over the same posts cannot send two at once, and
// a vote still out on one post never blocks a tap on the next.
// Post key -> when its vote went out. A request that never settles (a body
// that stalls after the headers, a token refresh that never returns) must not
// leave the heart dead for the rest of the session, so a lock older than the
// request ceiling no longer blocks a tap.
export const votesInFlight = new Map<string, number>();
const VOTE_LOCK_MS = 25_000;
export const voteLocked = (key: string) => {
  const at = votesInFlight.get(key);
  return at != null && Date.now() - at < VOTE_LOCK_MS;
};
// A tap made while that post's vote is still out. The heart already shows it;
// it goes to the server the moment the vote ahead of it lands, so a fast
// second tap is never dropped. Only the latest tap is kept.
export type QueuedVote = { want: PostReaction | null; fields: ConfirmedVote; generation: number };
export type ConfirmedVote = Parameters<typeof cacheConfirmedReaction>[2];
export const queuedVotes = new Map<string, QueuedVote>();
export const sendVote = (tokenId: string | number, reaction: PostReaction, account: string | undefined) =>
  reaction === "like" || reaction === "dislike"
    ? voteOnNFT({ streamTokenId: tokenId, vote: reaction === "like", account })
    : reactToNFT({ streamTokenId: tokenId, reaction });
/**
 * Send the queued tap for `key`, given what the server holds now. Sending the
 * held reaction removes it; sending another one switches to it.
 */
export function flushQueuedVote(
  key: string, tokenId: string | number, account: string | undefined, queryClient: QueryClient,
  held: PostReaction | null, heldFields: ConfirmedVote, onFail: () => void,
): void {
  const queued = queuedVotes.get(key);
  queuedVotes.delete(key);
  if (!queued || queued.generation !== engagementGeneration()) return;
  if (queued.want === held) {
    cacheConfirmedReaction(queryClient, key, queued.fields, queued.generation);
    return;
  }
  const toSend = queued.want ?? held;
  if (!toSend) return;
  const lockedAt = Date.now();
  votesInFlight.set(key, lockedAt);
  let nowHeld: PostReaction | null = held;
  let nowFields: ConfirmedVote = heldFields;
  const ours = () => queued.generation === engagementGeneration() && votesInFlight.get(key) === lockedAt;
  sendVote(tokenId, toSend, account)
    .then((res: any) => {
      if (!ours()) return;
      if (isFailedResponse(res)) throw res;
      const truth = settledReaction(res, toSend);
      nowHeld = truth === undefined ? queued.want : truth;
      nowFields = queued.fields;
      if (nowHeld === queued.want) cacheConfirmedReaction(queryClient, key, queued.fields, queued.generation);
      else markReactionSettled(key);
    })
    .catch((error) => {
      if (!ours() || error instanceof SessionExpiredError) return;
      queuedVotes.delete(key);
      // Back to what the server holds.
      revertEngagement(key, heldFields);
      if (heldFields.isDisliked) hideDislikedPost(tokenId);
      else restoreDislikedPost(tokenId);
      onFail();
    })
    .finally(() => {
      if (votesInFlight.get(key) !== lockedAt) return;
      votesInFlight.delete(key);
      flushQueuedVote(key, tokenId, account, queryClient, nowHeld, nowFields, onFail);
    });
}
