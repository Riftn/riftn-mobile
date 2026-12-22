import { fetchBuilderRows, periodStart, rankBuilders } from '../../libs/top-builders';
import { ASSISTANT_ADDRESS } from '../../libs/assistant';

describe('Build reply points', () => {
  const request = {
    id: 'own', author_wallet_address: '0xA', status: 'open', vote_count: 0,
    created_at: '2026-11-01', updated_at: '2026-11-01',
  };
  const exchange = (date: string) => [
    { feature_request_id: 'own', wallet_address: ASSISTANT_ADDRESS, created_at: date + 'T12:00:00Z' },
    { feature_request_id: 'own', wallet_address: '0xa', created_at: date + 'T12:01:00Z' },
  ];
  it('counts one response per assistant turn, up to 10 per build across months', () => {
    const days = Array.from({ length: 12 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
    const rows = [
      ...exchange('2026-11-20'),
      exchange('2026-11-21')[1],
      ...days.flatMap(exchange),
      ...exchange('2027-01-02'),
    ].reverse();
    expect(rankBuilders([request], rows, 0, [])[0]).toMatchObject({ replies: 10, points: 50 });
    expect(rankBuilders([request], rows, Date.parse('2026-12-01'), [])[0]).toMatchObject({ replies: 9, points: 45 });
  });

  it('keeps build replies outside the comment ceiling', () => {
    const other = { ...request, id: 'other', author_wallet_address: '0xb' };
    const comments = Array.from({ length: 25 }, () => ({
      feature_request_id: 'other', wallet_address: '0xa', created_at: '2026-12-14',
    }));
    expect(rankBuilders([request, other], [...comments, ...exchange('2026-12-15')], 0, [])[0])
      .toMatchObject({ comments: 25, replies: 1, points: 45 });
  });
});

describe('fetchBuilderRows', () => {
  it('counts December votes on an older request without moving its November ship award', () => {
    const row = {
      id: 'old', author_wallet_address: '0xa', status: 'shipped',
      created_at: '2026-10-10', updated_at: '2026-12-03', shipped_at: '2026-11-02',
      vote_count: 7, period_votes: 2,
    };
    expect(rankBuilders([row], [], Date.parse('2026-12-01'), [])[0]).toMatchObject({
      shipped: 0, votes: 2, points: 2,
    });
    expect(rankBuilders([row], [], 0, [])[0]).toMatchObject({ shipped: 1, votes: 7, points: 17 });
  });

  it('includes qualifying activity after the API row limit', async () => {
    const date = '2026-11-26T01:00:00Z';
    const comments = Array.from({ length: 1000 }, (_, index) => ({
      id: String(index).padStart(4, '0'), wallet_address: '0xa', feature_request_id: 'own', created_at: date,
    }));
    comments.push({ id: '1000', wallet_address: '0xA', feature_request_id: 'other', created_at: date });
    const cursors: (string | null)[] = [];
    const rows = await fetchBuilderRows(async (limit, afterId) => {
      cursors.push(afterId);
      return {
        data: comments.filter(row => afterId === null || row.id > afterId).slice(0, Math.min(limit, 1000)),
        error: null,
      };
    });
    const requests = [
      { id: 'own', author_wallet_address: '0xa', status: 'open', vote_count: 0, created_at: date, updated_at: date },
      { id: 'other', author_wallet_address: '0xb', status: 'open', vote_count: 0, created_at: date, updated_at: date },
    ];

    expect(cursors).toEqual([null, '0999']);
    expect(rows).toEqual(comments);
    expect(rankBuilders(requests, rows, 0, [])[0]).toMatchObject({ wallet: '0xa', comments: 1, points: 2 });
  });
});

describe('rankBuilders', () => {
  it('keeps scores and history on their wallets when two handles swap', () => {
    const createdAt = '2026-11-03T00:00:00Z';
    const requests = [
      {
        id: '1', author_wallet_address: '0xa', author_username: 'old', author_avatar: 'old-avatar',
        status: 'shipped', vote_count: 6, created_at: createdAt, updated_at: createdAt,
      },
      {
        id: '2', author_wallet_address: '0xb', author_username: 'new', author_avatar: null,
        status: 'open', vote_count: 3, created_at: createdAt, updated_at: createdAt,
      },
    ];
    const comments = [
      { wallet_address: '0xA', username: 'old', feature_request_id: '2', created_at: createdAt },
      { wallet_address: '0xa', username: 'new', feature_request_id: '1', created_at: createdAt },
    ];
    const profiles = [
      { address: '0xB', username: 'old', avatarImageUrl: 'other-avatar' },
      { address: '0xA', username: 'new', avatarImageUrl: 'current-avatar' },
    ];

    for (const since of [0, periodStart('month', new Date('2026-11-26T12:00:00'))]) {
      const [original, other] = rankBuilders(requests, comments, since, profiles);
      expect(original).toMatchObject({
        wallet: '0xa', username: 'new', avatar: 'current-avatar', shipped: 1, votes: 6, comments: 1, points: 18,
      });
      expect(other).toMatchObject({ wallet: '0xb', username: 'old', avatar: 'other-avatar', points: 3 });
    }
    expect(rankBuilders(requests, comments, 0, [profiles[0]])[0]).toMatchObject({
      wallet: '0xa', username: null, avatar: null, points: 18,
    });
  });
});
