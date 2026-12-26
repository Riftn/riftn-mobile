import { allStats, bandOf, isPostLink, replyTotals, runBotCheck, tidyQuery, type BotCheck, type CheckedPost } from '../../libs/botcheck';

const post = (over: Partial<CheckedPost> = {}): CheckedPost => ({
  id: '1', at: 1, text: 'hello', replies: 100, reposts: 80, m: { L: 1000, V: 20000 }, ranks: {}, why: null, top: [],
  mood: { for: [5, 40], against: [15, 300], unclear: [5, 10] },
  x: { bm: 20, qt: 10, best: 90, rl: 350, rv: 7000, rp: { n: 50, young: 5, few: 1, bare: 0, blue: 25, mid: 900 } },
  author: { name: 'Sam', handle: 'sam', followers: 10000, following: 50, posts: 400, joined: 0, avatar: '' },
  ...over,
});
const check = (posts: CheckedPost[]): BotCheck => ({ posts, score: 40, above: 1, others: 2, why: null, signals: [] });

const realFetch = global.fetch;
const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;
const answer = (handler: (url: string, init?: RequestInit) => Response) => {
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => handler(url, init)) as unknown as typeof fetch;
};
afterEach(() => { global.fetch = realFetch; });

describe('bot checker', () => {
  it('tidies handles and post links', () => {
    expect(tidyQuery(' @Sam ')).toBe('@Sam');
    expect(tidyQuery('https://x.com/Sam?s=20')).toBe('@Sam');
    expect(tidyQuery('https://twitter.com/Sam/status/1234567890?t=a')).toBe('x.com/Sam/status/1234567890');
    expect(isPostLink('x.com/Sam/status/1234567890')).toBe(true);
    expect(isPostLink('@Sam')).toBe(false);
  });

  it('names the four bands', () => {
    expect([0, 24, 25, 50, 75, 100].map(bandOf)).toEqual(['few', 'few', 'some', 'strong', 'veryStrong', 'veryStrong']);
  });

  it('only totals posts whose replies were read', () => {
    expect(replyTotals([post(), post({ mood: null })])).toEqual({ post: 1000, for: 40, against: 300, unclear: 10 });
    expect(replyTotals([post({ mood: null })])).toBeNull();
  });

  it('works out the free numbers and leaves out what was not read', () => {
    const value = (c: BotCheck, key: string) => allStats(c).flatMap((g) => g.stats).find((s) => s.key === key)?.value;
    const both = check([post(), post({ m: { L: 3000, V: null }, x: undefined })]);
    expect(value(both, 'stLikes')).toBe(2000);
    expect(value(both, 'stLv')).toBe(5);
    expect(value(check([post()]), 'stBlue')).toBe(50);
    expect(value(check([post({ x: undefined })]), 'stBookmarks')).toBeUndefined();
  });

  it('scores the posts it could read and drops the rest', async () => {
    const sent: unknown[] = [];
    answer((url, init) => {
      if (url.includes('/account')) return reply({ posts: ['1', '2'] });
      if (url.includes('id=2')) return reply({ error: 'x' }, 422);
      if (url.includes('/post')) return reply(post());
      sent.push(JSON.parse(String(init?.body)));
      return reply({ score: 12, signals: [], above: 0, others: 28, why: null });
    });
    const result = await runBotCheck('@sam', new AbortController().signal);
    expect(result.posts).toHaveLength(1);
    expect(result.score).toBe(12);
    expect(sent).toEqual([{ h: 'sam', ranks: [{}], why: null }]);
  });

  it('says why a check could not run', async () => {
    answer(() => reply({ error: 'x' }, 400));
    await expect(runBotCheck('??', new AbortController().signal)).rejects.toMatchObject({ problem: 'input' });
  });
});
