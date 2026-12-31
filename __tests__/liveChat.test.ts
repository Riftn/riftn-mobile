import { chatRoomFor, replayLinesAt, toChatLines, withCheers } from '../services/liveChat.service';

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

describe('hearts and tips between the messages', () => {
  const at = (s: number) => `2026-12-31T10:00:0${s}.000Z`;
  const mira = { displayName: 'Mira', username: 'mira', address: '0x1' };

  it('puts them on time and counts a run of hearts as one line', () => {
    const chat = toChatLines([{ id: 'm', content: 'hello', createdAt: at(3), sender: { displayName: 'Tom' } as any }]);
    const lines = withCheers(chat, [
      { _id: 't', status: 'TIP', createdAt: at(5), address: '0x1', account: mira as any, meta: { amount: 400, paidAmount: 400, tokenAddress: 'app-dhb', paymentStatus: 'confirmed' } },
      { _id: 'w', status: 'TIP', createdAt: at(6), address: '0x1', account: mira as any, meta: { amount: 9, paymentStatus: 'pending' } },
      { _id: 'h2', status: 'REACTION', createdAt: at(2), address: '0x1', account: mira as any, meta: { taps: 3 } },
      { _id: 'h1', status: 'REACTION', createdAt: at(1), address: '0x1', account: mira as any },
      { _id: 'j', status: 'JOINED', createdAt: at(4) },
    ]);
    expect(lines.map(({ name, text, hearts, tip }) => [name, text, hearts, tip])).toEqual([
      ['Mira', '', 4, undefined],
      ['Tom', 'hello', undefined, undefined],
      ['Mira', '', undefined, 400],
    ]);
  });
});
