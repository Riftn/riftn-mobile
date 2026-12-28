jest.mock('../../libs/api.client', () => ({ apiClient: { get: jest.fn(), post: jest.fn(), delete: jest.fn() } }));
import { apiClient } from '../../libs/api.client';
import { clearBlockedAuthors, isAuthorBlocked } from '../../libs/blocked-authors';
import { loadBlockedAuthors } from '../../services/block.service';

const get = apiClient.get as jest.Mock;
const person = (n: number) => `0x${String(n).padStart(40, '0')}`;
const answer = (path: string) => {
  const page = Number(/page=(\d+)/.exec(path)?.[1]);
  if (path.startsWith('/block/blocked-by')) return { pages: 1, items: [{ address: person(9) }] };
  return { pages: 2, items: [{ address: person(page) }] };
};

describe('loadBlockedAuthors', () => {
  afterEach(() => { clearBlockedAuthors(); get.mockReset(); });

  it('reads every page of both lists', async () => {
    get.mockImplementation(async (path: string) => answer(path));
    await loadBlockedAuthors(() => true);
    expect([1, 2, 9].map((n) => isAuthorBlocked(person(n)))).toEqual([true, true, true]);
  });

  it('keeps one list when the other fails', async () => {
    get.mockImplementation(async (path: string) => {
      if (path.startsWith('/block/blocked-by')) throw new Error('offline');
      return answer(path);
    });
    await loadBlockedAuthors(() => true);
    expect(isAuthorBlocked(person(1))).toBe(true);
    expect(isAuthorBlocked(person(9))).toBe(false);
  });

  it('drops an answer that lands after the account changed', async () => {
    get.mockImplementation(async (path: string) => answer(path));
    await loadBlockedAuthors(() => false);
    expect(isAuthorBlocked(person(1))).toBe(false);
  });
});
