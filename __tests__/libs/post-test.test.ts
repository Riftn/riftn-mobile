const mockToken = { value: null as string | null };
jest.mock('../../libs/auth.utils', () => ({
  getAuthToken: async () => mockToken.value,
  tokenAddress: (token: string | null) => token,
}));
jest.mock('../../services/anonView.service', () => ({ getAnonViewerId: async () => 'phone-1' }));

import { showTestVersions, shownTestVersion, versionFor } from '../../libs/post-test';

const post = (tokenId: number) => ({
  tokenId, minter: '0xCreator', name: 'A', imageUrl: 'a.jpg', postTest: { covers: ['b.jpg', 'c.jpg'], titles: ['B'] } as any,
});

it('gives the same versions as the website', () => {
  // Worked out by web's src/lib/post-test.ts for the same people and posts.
  expect([11, 12, 13, 14, 15, 16].map((id) => versionFor('0xabc', id, 'cover', 3))).toEqual([0, 1, 0, 1, 0, 0]);
  expect([11, 12, 13, 14, 15, 16].map((id) => versionFor('0xabc', id, 'title', 2))).toEqual([0, 0, 0, 1, 1, 1]);
});

it('puts one version on every post of a response and remembers which', async () => {
  mockToken.value = '0xabc';
  const rows = Array.from({ length: 30 }, (_, i) => post(i + 100));
  await showTestVersions({ result: { items: rows } });
  for (const row of rows) {
    const { c, n } = shownTestVersion(row.tokenId);
    expect(row.imageUrl).toBe(['a.jpg', 'b.jpg', 'c.jpg'][c!]);
    expect(row.name).toBe(['A', 'B'][n!]);
    expect(row.postTest.shown).toEqual({ c, n });
  }
  expect(new Set(rows.map((r) => r.imageUrl)).size).toBe(3);
});

it('uses the phone when signed out', async () => {
  mockToken.value = null;
  const row = post(7);
  await showTestVersions([row]);
  expect(shownTestVersion(7).c).toBe(versionFor('phone-1', 7, 'cover', 3));
});

it('leaves the creator their own cover and title', async () => {
  mockToken.value = '0xcreator';
  const row = post(8);
  await showTestVersions(row);
  expect(row).toMatchObject({ name: 'A', imageUrl: 'a.jpg' });
  expect(shownTestVersion(8)).toEqual({});
});

it('has nothing to wait for when no post is being tested', () => {
  expect(showTestVersions({ result: [{ tokenId: 1, minter: '0x1' }] })).toBeUndefined();
});
