import { chatTime, createChatTimes, sortChats } from '../../libs/chat-list-order';

const at = (iso: string) => chatTime(iso);
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

describe('Messages list order', () => {
  it('mixes groups and private chats by newest message', () => {
    expect(ids(sortChats([
      { id: 'old group', pinnedAt: 0, lastAt: at('2026-12-01T10:00:00Z') },
      { id: 'new chat', pinnedAt: 0, lastAt: at('2026-12-25T06:00:00Z') },
      { id: 'group', pinnedAt: 0, lastAt: at('2026-12-24T10:00:00Z') },
      { id: 'old chat', pinnedAt: 0, lastAt: at('2026-12-02T10:00:00Z') },
    ]))).toEqual(['new chat', 'group', 'old chat', 'old group']);
  });

  it('keeps pinned chats on top, newest pin first', () => {
    expect(ids(sortChats([
      { id: 'new', pinnedAt: 0, lastAt: 900 },
      { id: 'pinned first', pinnedAt: 10, lastAt: 5 },
      { id: 'pinned later', pinnedAt: 20, lastAt: 1 },
    ]))).toEqual(['pinned later', 'pinned first', 'new']);
  });

  it('uses the first time it can read', () => {
    expect(chatTime(null, 'not a date', '2026-12-25T06:00:00Z')).toBe(Date.parse('2026-12-25T06:00:00Z'));
    expect(chatTime(undefined, null)).toBe(0);
  });

  it('remembers group times per account between visits', () => {
    const saved = new Map<string, string>();
    const storage = { read: (k: string) => saved.get(k), write: (k: string, v: string) => { saved.set(k, v); } };
    createChatTimes(storage).remember('0xAA', { g1: '2026-12-24T10:00:00Z', empty: null });
    const next = createChatTimes(storage);
    expect(next.get('0xaa', 'g1')).toBe(at('2026-12-24T10:00:00Z'));
    expect(next.get('0xaa', 'empty')).toBe(0);
    expect(next.get('0xbb', 'g1')).toBe(0);
    expect(next.get(null, 'g1')).toBe(0);
  });
});
