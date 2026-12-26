/**
 * Feed impressions: a post counts the moment half of it is on screen, with no
 * dwell time — the same rule as web. Leaving the screen and coming back is
 * another impression.
 */
const mockPost = jest.fn();
const mockGet = jest.fn();
jest.mock('../../libs', () => ({
  apiClient: { get: (...args: any[]) => mockGet(...args), post: (...args: any[]) => mockPost(...args) },
}));
const mockAnon = jest.fn();
jest.mock('../../services/anonView.service', () => ({
  recordAnonViews: (ids: string[]) => mockAnon(ids),
}));

import { createPostViewTracker, flushBatchViews, recordViewIfEligible } from '../../services/view.service';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  mockPost.mockReset().mockResolvedValue({ processed: 1, newUniqueViews: 1, rateLimited: 0 });
  mockAnon.mockReset().mockResolvedValue({ success: true, submitted: 1, recorded: 1 });
});

it('counts a post the moment half of it is on screen', async () => {
  const tracker = createPostViewTracker(101, true);
  tracker.onVisibilityChange(0.6);
  expect(tracker.hasRecorded()).toBe(true);

  await settle();
  await flushBatchViews();
  expect(mockPost).toHaveBeenCalledWith('/view/batch', { tokenIds: [101] }, { isAuthRequired: true });
});

it('does not count a post that is less than half on screen', async () => {
  const tracker = createPostViewTracker(102, true);
  tracker.onVisibilityChange(0.4);
  expect(tracker.hasRecorded()).toBe(false);

  await settle();
  await flushBatchViews();
  expect(mockPost).not.toHaveBeenCalled();
});

it('counts again after the post leaves the screen and comes back', async () => {
  const tracker = createPostViewTracker(103, false);
  tracker.onVisibilityChange(0.6);
  tracker.onVisibilityChange(0.8); // still on screen: the same impression
  await settle();
  await flushBatchViews();
  expect(mockAnon).toHaveBeenCalledTimes(1);

  tracker.onVisibilityChange(0);
  tracker.onVisibilityChange(0.6);
  await settle();
  await flushBatchViews();
  expect(mockAnon).toHaveBeenCalledTimes(2);
  expect(mockAnon).toHaveBeenLastCalledWith(['103']);
});

it('lets a refused video view rest before trying again, and stops once it counts', async () => {
  const clock = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
  const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
  const tick = () => recordViewIfEligible({ tokenId: 104, positionMs: 500, isSignedIn: true });
  mockGet.mockReset().mockRejectedValue(new Error('busy'));

  await tick();
  for (let i = 0; i < 10; i += 1) await tick();
  expect(mockGet).toHaveBeenCalledTimes(1);

  clock.mockReturnValue(1_010_000);
  await tick();
  clock.mockReturnValue(1_020_000); // the second rest is twice as long
  await tick();
  expect(mockGet).toHaveBeenCalledTimes(2);

  mockGet.mockResolvedValue({});
  clock.mockReturnValue(1_030_000);
  expect(await tick()).toBe(true);
  clock.mockReturnValue(1_500_000);
  expect(await tick()).toBe(false);
  expect(mockGet).toHaveBeenCalledTimes(3);
  clock.mockRestore();
  quiet.mockRestore();
});
