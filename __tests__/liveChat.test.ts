import { chatRoomFor, replayLinesAt, toChatLines } from '../services/liveChat.service';

describe('live chat lines', () => {
  it('uses the stream post id as the room', () => {
    expect(chatRoomFor(7550)).toBe('stream:7550');
  });

  it('reveals replay messages on cue and hides them again after rewinding', () => {
    const start = Date.parse('2026-11-08T15:39:30Z');
    const lines = toChatLines([
      { id: 'later', content: 'second', createdAt: '2026-11-08T15:39:31.500Z' },
      { id: 'unknown', content: 'undated' },
      { id: 'before', content: 'early', createdAt: '2026-11-08T15:39:29Z' },
      { id: 'first', content: 'hello', createdAt: '2026-11-08T15:39:30Z' },
    ]);
    const ids = (seconds: number) => replayLinesAt(lines, start, seconds).map((line) => line.id);
    expect(ids(0)).toEqual(['first']);
    expect(ids(1.499)).toEqual(['first']);
    expect(ids(1.5)).toEqual(['first', 'later']);
    expect(ids(1)).toEqual(['first']);
  });

  it('keeps text messages, oldest first, and drops media', () => {
    const lines = toChatLines([
      {
        id: 'b',
        content: 'second',
        messageType: 'text',
        createdAt: '2026-11-08T15:39:31.000Z',
        // Earned when it cost less: kept while the balance still covers that.
        sender: { username: 'bob', badgeBalance: 120_000, badgeLock: { tier: 'King Cobra', requirement: 110_000 } },
      },
      { id: 'g', content: 'https://gif', messageType: 'gif', createdAt: '2026-11-08T15:39:32.000Z' },
      { id: 'e', content: '   ', messageType: 'text', createdAt: '2026-11-08T15:39:33.000Z' },
      {
        id: 'a',
        content: ' first ',
        messageType: 'text',
        createdAt: '2026-11-08T15:39:30.000Z',
        sender: { displayName: 'Ann', username: 'ann', isModerator: true },
      },
    ]);
    expect(lines.map((l) => l.id)).toEqual(['a', 'b']);
    expect(lines[0]).toMatchObject({ name: 'Ann', text: 'first', moderator: true, tier: null });
    expect(lines[1]).toMatchObject({ name: 'bob', tier: 'King Cobra', moderator: false });
  });
});
