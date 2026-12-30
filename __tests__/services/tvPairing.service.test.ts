jest.mock('../../libs', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
jest.mock('../../libs/logger', () => ({ createLogger: () => ({ warn: jest.fn() }) }));
import { apiClient } from '../../libs';
import { lookupPairing, resolvePairing } from '../../services/tvPairing.service';

const get = apiClient.get as jest.Mock;
const failWith = (status?: number, message = 'failed') =>
  Object.assign(new Error(message), status === undefined ? {} : { status });

beforeEach(() => get.mockReset());

it('distinguishes an unanswered decision from a rejected code', async () => {
  const post = apiClient.post as jest.Mock;
  for (const status of [undefined, 401, 403, 408, 429, 502]) {
    post.mockRejectedValueOnce(failWith(status));
    expect(await resolvePairing('ABCD-1234', false)).toBe('error');
  }
  post.mockRejectedValueOnce(failWith(410));
  expect(await resolvePairing('ABCD-1234', true)).toBe(false);
});

it('names the device behind a live code', async () => {
  get.mockResolvedValue({ deviceName: 'Living room TV', expiresAt: '2026-09-29T12:00:00Z' });
  expect(await lookupPairing('ABCD-1234')).toEqual({ deviceName: 'Living room TV', expiresAt: '2026-09-29T12:00:00Z' });
});

it('keeps an empty answer and code errors as "not found"', async () => {
  get.mockResolvedValueOnce({});
  expect(await lookupPairing('ABCD-1234')).toBeNull();
  for (const status of [400, 404, 410, 422]) {
    get.mockRejectedValueOnce(failWith(status));
    expect(await lookupPairing('ABCD-1234')).toBeNull();
  }
});

// A failed request says nothing about the code, so the screen must not blame it.
it('reports a failed lookup as an error, not as a wrong code', async () => {
  get.mockRejectedValueOnce(new TypeError('Network request failed'));
  expect(await lookupPairing('ABCD-1234')).toBe('error');
  get.mockRejectedValueOnce(Object.assign(new Error('Request timed out'), { isTimeout: true }));
  expect(await lookupPairing('ABCD-1234')).toBe('error');
  get.mockRejectedValueOnce(new Error('Authentication required'));
  expect(await lookupPairing('ABCD-1234')).toBe('error');
  get.mockRejectedValueOnce(failWith(429));
  expect(await lookupPairing('ABCD-1234')).toBe('rate-limit');
  for (const status of [401, 403, 408, 502]) {
    get.mockRejectedValueOnce(failWith(status));
    expect(await lookupPairing('ABCD-1234')).toBe('error');
  }
});
