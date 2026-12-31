const mockAnswer: { data: unknown; error: unknown } = { data: [], error: null };
const mockQuery: any = new Proxy({}, { get: (_t, key) => key === 'then' ? (done: any) => Promise.resolve(mockAnswer).then(done) : () => mockQuery });
jest.mock('../../services/supabase', () => ({ supabase: { from: () => mockQuery } }));
jest.mock('../../libs/supabase-wallet-client', () => ({ withWalletHeader: (q: unknown) => q }));
jest.mock('../../libs/storage-upload', () => ({}));
jest.mock('../../services/ai.service', () => ({ dehubAuthHeaders: async () => ({}) }));

import { discoverCommunities, knownCommunity } from '../../services/communities.service';

it('keeps the row a list showed, so opening it starts with its name and picture', async () => {
  expect(knownCommunity('riftn')).toBeNull();
  mockAnswer.data = [{ slug: 'riftn', name: 'Riftn' }];
  await discoverCommunities();
  expect(knownCommunity('riftn')).toMatchObject({ name: 'Riftn' });
  expect(knownCommunity('other')).toBeNull();
});
