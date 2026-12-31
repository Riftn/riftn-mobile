jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  manipulateAsync: jest.fn(async (uri: string, actions: Array<{ resize?: { width?: number } }>) =>
    actions.length ? { uri: `${uri}#small`, width: 1920, height: 1080 } : { uri: `${uri}#jpg`, width: uri === 'big' ? 3840 : 1280, height: 720 }),
}));
const mockPost = jest.fn(async (..._args: unknown[]) => ({}));
jest.mock('../../libs', () => ({ apiClient: { post: (...args: unknown[]) => mockPost(...args) } }));

import { coverTestOf } from '../../libs/cover-test';
import { startPostTest } from '../../services/postTest.service';

it('sends what was added', () => {
  expect(coverTestOf({ covers: [undefined, 'c.jpg'], title: ' Other ', hours: 6 }, 'Mine')).toEqual({ covers: ['c.jpg'], titles: ['Other'], hours: 6 });
});

it('sends nothing when nothing differs from the post itself', () => {
  expect(coverTestOf(undefined, 'Mine')).toBeUndefined();
  expect(coverTestOf({ covers: [], title: 'Mine', hours: 24 }, 'Mine')).toBeUndefined();
});

it('makes a big cover smaller and sends the test for the new post', async () => {
  const append = jest.spyOn(FormData.prototype, 'append');
  await startPostTest(42, { covers: ['small', 'big'], titles: ['Other'], hours: 72 });
  expect(append.mock.calls.map(([key, value]) => [key, (value as any).uri ?? value])).toEqual([
    ['covers', 'small#jpg'], ['covers', 'big#small'], ['titles', '["Other"]'], ['hours', '72'],
  ]);
  expect(mockPost).toHaveBeenCalledWith('/post-tests/42', expect.any(FormData), { isAuthRequired: true });
});
