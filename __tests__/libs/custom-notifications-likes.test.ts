const mockMore: Record<string, unknown>[] = [];
const mockAsked: string[] = [];
const mockRow = (id: string, type: string, created_at: string) => ({ id, type, created_at, content: 'x', read: true, recipient_address: '0xa', actor_address: '0xb', actor_username: 'b' });
jest.mock('../../services/supabase', () => {
  const chain = (kind = ''): any => ({
    select: () => chain(kind), eq: () => chain(kind), order: () => chain(kind), limit: () => ({ kind }),
    in: () => chain('likes'), not: () => chain('the rest'),
  });
  return { supabase: { from: () => chain() } };
});
jest.mock('../../libs/supabase-wallet-client', () => ({
  withWalletHeader: async ({ kind }: { kind: string }) => {
    mockAsked.push(kind);
    return kind === 'likes'
      ? { data: Array.from({ length: 30 }, (_, i) => mockRow(`like${i}`, 'feature_request_like', '2026-01-01T11:00:00Z')) }
      : { data: [mockRow('reply', 'feature_request_comment', '2026-01-01T10:00:00Z'), ...mockMore] };
  },
}));
jest.mock('../../services/user.service', () => ({ getAccountSummaries: jest.fn(async () => []) }));

jest.mock('../../i18n', () => ({ __esModule: true, default: { t: (key: string) => key } }));

import { fetchCustomNotifications } from '../../libs/custom-notifications';

it('keeps replies on the bell however many likes came after them', async () => {
  const rows = await fetchCustomNotifications('0xA');
  expect(mockAsked).toEqual(['the rest', 'likes']);
  expect(rows).toHaveLength(31);
  expect(rows[30]._id).toBe('custom_reply');
});

it('carries the post a fraction row is about, and nothing for rows about something else', async () => {
  mockMore.push(
    { ...mockRow('offer', 'fraction_offer', '2026-01-01T09:00:00Z'), reference_id: '9679' },
    { ...mockRow('listing', 'fraction_sold', '2026-01-01T09:00:00Z'), reference_id: 'listing-uuid' },
    { ...mockRow('comment', 'feature_request_comment', '2026-01-01T09:00:00Z'), reference_id: '42' },
  );
  const rows = await fetchCustomNotifications('0xA');
  const post = (id: string) => rows.find((row) => row._id === `custom_${id}`)?.tokenId;
  expect([post('offer'), post('listing'), post('comment')]).toEqual([9679, undefined, undefined]);
});
