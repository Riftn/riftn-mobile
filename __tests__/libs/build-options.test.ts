import { ASSISTANT_ADDRESS } from '../../libs/assistant';
import { buildOptions, type OptionsPage, type OptionsSource } from '../../libs/build-options';

const row = { id: 'r', title: 'Search', status: 'open', author_wallet_address: 'Owner', is_private: false };
const page: OptionsPage = {
  viewer: 'owner', scope: 'search', cursor: null, nextCursor: null,
  items: [{ requestId: 'r', promptId: 'p' }],
};
const source: OptionsSource = {
  viewer: 'OWNER', scope: 'search', pages: [page], visible: new Map([['r', row]]),
};

it('rejects stale account and filter pages before rendering anything', () => {
  expect(buildOptions({ ...source, viewer: 'other' })).toBeNull();
  expect(buildOptions({ ...source, scope: 'saved' })).toBeNull();
  expect(buildOptions({ ...source, pages: [] })).toBeNull();
});

it('requires current permission, early access and filter membership', () => {
  expect(buildOptions({ ...source, visible: new Map() })?.rows).toEqual([]);
  const guest = { ...source, viewer: null, pages: [{ ...page, viewer: null }] };
  expect(buildOptions(guest)?.rows[0].waiting).toBe(false);
  const visible = new Map([['r', { ...row, is_private: true }]]);
  expect(buildOptions({ ...guest, visible })?.rows).toEqual([]);
  expect(buildOptions({ ...source, visible })?.rows[0].waiting).toBe(true);
  const other = { ...source, visible, viewer: 'team', pages: [{ ...page, viewer: 'team' }] };
  expect(buildOptions(other)?.rows).toEqual([]);
  expect(buildOptions({ ...other, privateGrants: new Set(['r']) })?.rows[0].waiting).toBe(false);
});

it('keeps actionable requests and drops closed, shipped and unknown states', () => {
  for (const status of ['under_review', 'planned', 'in_progress', 'shipped', 'completed', 'declined', 'closed', 'resolved', 'unknown']) {
    const visible = new Map([['r', { ...row, status }]]);
    expect(buildOptions({ ...source, visible })?.rows.length)
      .toBe(['under_review', 'planned', 'in_progress'].includes(status) ? 1 : 0);
  }
});

it('retains the cursor across filtered pages and rejects loops, gaps and oversized pages', () => {
  const first = { ...page, items: [], nextCursor: 'more' };
  const last = { ...page, cursor: 'more' };
  const select = (...pages: OptionsPage[]) => buildOptions({ ...source, pages });
  expect(select(first)).toEqual({ rows: [], next: 'more' });
  expect(select(first, last)?.rows).toHaveLength(1);
  expect(select({ ...page, nextCursor: 'more' }, last)?.rows).toHaveLength(1);
  expect(select(first, { ...last, nextCursor: 'more' })).toBeNull();
  expect(select(last)).toBeNull();
  expect(select(page, page)).toBeNull();
  expect(select({ ...page, items: Array(26).fill(page.items[0]) })).toBeNull();
});

it('uses an already loaded discussion to veto spoofed, removed and answered prompts', () => {
  const prompt = {
    id: 'p', parent_id: null, feature_request_id: 'r', wallet_address: ASSISTANT_ADDRESS,
    username: 'assistant', content: 'Pick A/B', created_at: '2026-01-01T10:00:00Z',
  };
  const reply = { ...prompt, id: 'a', parent_id: 'p', wallet_address: 'owner',
    content: '@assistant B', created_at: '2026-01-01T11:00:00Z' };
  function rows(thread: (typeof prompt | typeof reply)[]) {
    return buildOptions({ ...source, completeThreads: new Map([['r', thread]]) })?.rows;
  }
  expect(rows([{ ...prompt, wallet_address: 'fake' }])).toEqual([]);
  expect(rows([])).toEqual([]);
  expect(rows([prompt, { ...reply, wallet_address: 'other' }])).toHaveLength(1);
  expect(rows([prompt, reply])).toEqual([]);
  expect(buildOptions({ ...source, pages: [{ ...page, items: [] }],
    completeThreads: new Map([['r', [prompt]]]) })?.rows).toEqual([]);
});
