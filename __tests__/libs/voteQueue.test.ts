const mockVote = jest.fn();
const mockReact = jest.fn();
jest.mock('../../services/nft.service', () => ({
  voteOnNFT: (...args: unknown[]) => mockVote(...args),
  reactToNFT: (...args: unknown[]) => mockReact(...args),
}));
const mockCache = jest.fn();
jest.mock('../../libs/liveCounts', () => ({ cacheConfirmedReaction: (...args: unknown[]) => mockCache(...args) }));
jest.mock('../../libs/engagementCache', () => ({
  engagementGeneration: () => 0,
  isFailedResponse: (res: any) => !!res?.error,
  markReactionSettled: jest.fn(),
  revertEngagement: jest.fn(),
}));
jest.mock('../../libs/disliked-posts-store', () => ({ hideDislikedPost: jest.fn(), restoreDislikedPost: jest.fn() }));
jest.mock('../../libs/api.client', () => ({ SessionExpiredError: class extends Error {} }));

import { flushQueuedVote, queuedVotes, votesInFlight } from '../../libs/voteQueue';
import { revertEngagement } from '../../libs/engagementCache';

const fields = (myReaction: string | null) => ({
  isLiked: !!myReaction, isDisliked: false, myReaction, likeCount: myReaction ? 1 : 0, dislikeCount: 0, reactionCounts: {},
}) as any;
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  queuedVotes.clear();
  votesInFlight.clear();
  jest.clearAllMocks();
});

it('sends the held reaction to undo it when the queued tap took the heart off', async () => {
  mockReact.mockResolvedValue({ currentReaction: null });
  queuedVotes.set('p1', { want: null, fields: fields(null), generation: 0 });
  flushQueuedVote('p1', 1, '0xa', {} as any, 'love', fields('love'), jest.fn());
  expect(mockReact).toHaveBeenCalledWith({ streamTokenId: 1, reaction: 'love' });
  await flush();
  expect(mockCache).toHaveBeenCalledWith({}, 'p1', fields(null), 0);
  expect(votesInFlight.has('p1')).toBe(false);
});

it('sends nothing when two taps cancelled out', () => {
  queuedVotes.set('p2', { want: 'love', fields: fields('love'), generation: 0 });
  flushQueuedVote('p2', 2, '0xa', {} as any, 'love', fields('love'), jest.fn());
  expect(mockReact).not.toHaveBeenCalled();
  expect(mockVote).not.toHaveBeenCalled();
  expect(mockCache).toHaveBeenCalled();
});

it('puts the heart back to what the server holds when the queued tap fails', async () => {
  const onFail = jest.fn();
  mockVote.mockResolvedValue({ error: 'nope' });
  queuedVotes.set('p3', { want: 'like', fields: fields('like'), generation: 0 });
  flushQueuedVote('p3', 3, '0xa', {} as any, null, fields(null), onFail);
  expect(mockVote).toHaveBeenCalledWith({ streamTokenId: 3, vote: true, account: '0xa' });
  await flush();
  expect(revertEngagement).toHaveBeenCalledWith('p3', fields(null));
  expect(onFail).toHaveBeenCalledTimes(1);
});
