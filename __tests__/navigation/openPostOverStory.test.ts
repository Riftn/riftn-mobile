import { openPostOverStory } from '../../navigation/openPostOverStory';
import { peekPostDetailSeed } from '../../libs/navPrefetch';

let mockRoute = 'viewer-1';
const mockGet = jest.fn();
jest.mock('../../App', () => ({ navigationRef: { getCurrentRoute: () => ({ key: mockRoute }) } }));
jest.mock('../../services/nft.service', () => ({ getNFT: (...args: unknown[]) => mockGet(...args) }));
jest.mock('../../config/storefront', () => ({ MATURE_CONTENT_ENABLED: true }));

const video = { tokenId: 9, postType: 'video', visibility: 'public', transcodingStatus: 'done' };
const text = { tokenId: 8, postType: 'feed-simple', visibility: 'public' };
const navigate = jest.fn();

beforeEach(() => { navigate.mockClear(); mockGet.mockReset(); mockRoute = 'viewer-1'; });

it('opens a post the Story already holds in the same tick, drawn from it', () => {
  void openPostOverStory({ navigate }, '8', text);
  expect(mockGet).not.toHaveBeenCalled();
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(navigate).toHaveBeenCalledWith('FeedDetail', { tokenId: '8', postType: 'feed-simple', overDrawer: true });
  expect(peekPostDetailSeed('8')).toBe(text);
});

it('opens a video in the player, one screen and never the resolver', () => {
  void openPostOverStory({ navigate }, '9', video);
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(navigate.mock.calls[0][0]).toBe('ShortsViewer');
});

it('looks an unknown post up once, however often it is tapped', async () => {
  mockGet.mockResolvedValue({ result: video });
  await Promise.all([openPostOverStory({ navigate }, '9'), openPostOverStory({ navigate }, '9')]);
  expect(mockGet).toHaveBeenCalledTimes(1);
  expect(navigate).toHaveBeenCalledTimes(1);
});

it('still opens the post page when the lookup fails', async () => {
  mockGet.mockRejectedValue(new Error('offline'));
  await openPostOverStory({ navigate }, '9');
  expect(navigate).toHaveBeenCalledWith('FeedDetail', { tokenId: '9', postType: undefined, overDrawer: true });
});

it('stays shut when the viewer was closed during the lookup', async () => {
  mockGet.mockImplementation(async () => { mockRoute = 'home'; return { result: video }; });
  await openPostOverStory({ navigate }, '9');
  expect(navigate).not.toHaveBeenCalled();
});
