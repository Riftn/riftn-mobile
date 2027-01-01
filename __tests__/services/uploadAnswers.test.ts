/**
 * Saving a cover, a post photo or a job logo.
 *
 * These go through the real uploader with the server's real answers: it hands
 * back what is inside the envelope, and reading the envelope a second time made
 * a saved picture look like a failure.
 */
jest.mock('../../libs/token-refresh', () => ({ tokenRefreshManager: { ensureFreshToken: jest.fn(async () => {}) } }));
jest.mock('../../libs/auth.utils', () => ({ createAuthHeaders: jest.fn(async () => ({})) }));
jest.mock('../../libs/upload-limits', () => ({ checkBufferedUploadSize: jest.fn(async () => {}) }));
jest.mock('../../libs/api.client', () => ({ apiClient: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), put: jest.fn(), delete: jest.fn() } }));

import { addPostImages, replacePostImage, replaceVideoCover } from '../../services/nft.service';
import { uploadExperienceLogo } from '../../services/profile-experience.service';

let answer: { status: number; body: unknown };
class FakeXHR {
  status = 0;
  responseText = '';
  onload?: () => void;
  open() {}
  setRequestHeader() {}
  abort() {}
  send() {
    this.status = answer.status;
    this.responseText = JSON.stringify(answer.body);
    this.onload?.();
  }
}

const realXHR = global.XMLHttpRequest;
beforeAll(() => { (global as any).XMLHttpRequest = FakeXHR; });
afterAll(() => { (global as any).XMLHttpRequest = realXHR; });

const file = { uri: 'file:///a.jpg', name: 'a.jpg', type: 'image/jpeg' } as any;

it('returns the new cover once the server saved it', async () => {
  answer = { status: 200, body: { result: true, data: { tokenId: 7, imageUrl: 'covers/7.jpg' } } };
  await expect(replaceVideoCover(7, file)).resolves.toBe('covers/7.jpg');
});

it('returns the photos after adding or replacing one', async () => {
  answer = { status: 200, body: { result: true, data: { tokenId: 7, imageUrls: ['a.jpg', 'b.jpg'] } } };
  await expect(addPostImages(7, [file])).resolves.toEqual(['a.jpg', 'b.jpg']);
  await expect(replacePostImage(7, 1, file)).resolves.toEqual(['a.jpg', 'b.jpg']);
});

it('returns the logo key', async () => {
  answer = { status: 200, body: { status: true, result: 'logos/a.webp' } };
  await expect(uploadExperienceLogo('file:///a.jpg')).resolves.toBe('logos/a.webp');
});

it('still fails, with the reason, when the server refuses', async () => {
  const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
  answer = { status: 400, body: { result: false, message: 'Pick a smaller picture' } };
  await expect(replaceVideoCover(7, file)).rejects.toThrow('Pick a smaller picture');
  quiet.mockRestore();
});
