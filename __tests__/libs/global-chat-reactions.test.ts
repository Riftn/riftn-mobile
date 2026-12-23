jest.mock('../../libs/storage', () => ({ storage: {} }));
import { aboveTarget, createReactionIndex, outsidePosition } from '../../libs/global-chat-reactions';

function fixture() {
  const values = new Map<string, string>();
  const open = () => createReactionIndex({
    read: key => values.get(key),
    write: (key, value) => { values.set(key, value); },
  });
  const index = open()('Me', 'global')!;
  return { index, open, values };
}

const above = () => 'above' as const;
const allow = () => false;
const visible = () => 'visible' as const;
const hidden = new Set<string>();

describe('Global Chat reaction jumps', () => {
  it('recovers changes across a reopen without replaying old reactions or storing bodies', () => {
    const { index, open, values } = fixture();
    const row = { id: 'm', content: 'private body', reactions: { heart: ['old'] } };
    index.observe(row.id, 'ME', row.reactions);
    expect(aboveTarget(index.snapshot(), hidden, allow, above, index.seen)).toBeNull();
    index.reaction('m', { heart: ['old', 'other'] });
    const reopened = open()('me', 'global')!;
    expect(aboveTarget(reopened.snapshot(), hidden, allow, above, reopened.seen)).toBe('m');
    expect([...values.values()].join('')).not.toContain(row.content);
    expect(aboveTarget(reopened.snapshot(), hidden, allow, visible, reopened.seen)).toBeNull();
    reopened.reaction('m', { heart: ['other', 'old'] });
    expect(open()('me', 'global')!.snapshot()[0].pending).toEqual([]);
  });

  it('compares history after an offline gap and ignores self, counts, strangers and removals', () => {
    const { index, open } = fixture();
    index.observe('m', 'me', {});
    const next = open()('me', 'global')!;
    next.observe('counts', 'me', { heart: 5 });
    next.observe('counts', 'me', { heart: ['one', 'two'] });
    next.observe('stranger', 'someone', {});
    next.reaction('stranger', { heart: ['other'] });
    next.observe('m', 'me', { heart: ['Me', 'unknown-0'], smile: 3 });
    expect(aboveTarget(next.snapshot(), hidden, allow, above, next.seen)).toBeNull();
    next.observe('m', 'me', { heart: ['other'] });
    expect(aboveTarget(next.snapshot(), hidden, allow, above, next.seen)).toBe('m');
    next.reaction('m', {});
    expect(aboveTarget(next.snapshot(), hidden, allow, above, next.seen)).toBeNull();
  });

  it('isolates accounts and rooms and rejects stale or inaccessible targets', () => {
    const { index, open } = fixture();
    index.observe('m', 'me', {});
    const reactions = { heart: ['other'] };
    index.reaction('m', reactions);
    expect(open()('second', 'global')!.snapshot()).toEqual([]);
    expect(open()('me', 'stream:1')).toBeNull();
    expect(open()(null, 'global')).toBeNull();
    expect(index.valid('m', 'me', reactions, allow)).toBe(true);
    expect(index.valid('m', 'other', reactions, allow)).toBe(false);
    expect(index.valid('m', 'me', {}, allow)).toBe(false);
    expect(index.valid('m', 'me', reactions, () => true)).toBe(false);
    index.observe('m', 'me', reactions, true);
    expect(index.valid('m', 'me', reactions, allow)).toBe(false);
    expect(open()('me', 'global')!.snapshot()).toEqual([]);
  });

  it('skips muted and hidden lines, and defers rows below the fold', () => {
    const { index } = fixture();
    for (const id of ['older', 'hidden', 'muted']) {
      index.observe(id, 'me', {});
      index.reaction(id, { smile: [id] });
    }
    const excluded = (actor: string) => actor === 'muted';
    expect(aboveTarget(index.snapshot(), new Set(['hidden']), excluded, () => 'below', index.seen)).toBeNull();
    expect(aboveTarget(index.snapshot(), hidden, allow, above, index.seen)).toBe('older');
    index.seen('older');
    expect(aboveTarget(index.snapshot(), hidden, allow, above, index.seen)).toBeNull();
  });

  it('recovers a missed reaction beyond the opening window and persists only reaction data', () => {
    const { index, open, values } = fixture();
    index.observe('older', 'me', {});
    index.observe('latest', 'me', {});
    const reopened = open()('ME', 'global')!;
    const receive = reopened.historyReceiver(id => id === 'latest');
    const history = { id: 'older', roomId: 'global', sender: { address: 'Me' },
      content: 'never persist this', reactions: { heart: ['other'] } };
    receive!([history, { ...history, id: 'latest' }, { ...history, id: 'unknown' }]);
    const next = open()('me', 'global')!;
    expect(aboveTarget(next.snapshot(), hidden, allow, above, next.seen)).toBe('older');
    expect([...values.values()].join('')).not.toContain(history.content);
    next.seen('older');
    next.historyReceiver(allow)!([history]);
    expect(aboveTarget(next.snapshot(), hidden, allow, above, next.seen)).toBeNull();
    expect(next.snapshot()).toHaveLength(2);
    expect(next.historyReceiver(() => true)).toBeNull();
  });

  it('ignores stale history after a live update, a dismissal or a deletion', () => {
    const { index } = fixture();
    for (const id of ['changed', 'seen', 'deleted']) index.observe(id, 'me', {});
    index.reaction('seen', { heart: ['a'] });
    const receive = index.historyReceiver(allow)!;
    index.reaction('changed', { smile: ['b'] });
    index.seen('seen');
    index.forget('deleted');
    receive(['changed', 'seen', 'deleted'].map(_id => ({ _id, senderAddress: 'me', reactions: { heart: ['c'] } })));
    expect(index.valid('changed', 'me', { smile: ['b'] }, allow)).toBe(true);
    expect(index.valid('seen', 'me', { heart: ['c'] }, allow)).toBe(false);
    expect(index.snapshot().some(r => r.id === 'deleted')).toBe(false);
  });

  it('keeps pending targets on partial pages and rejects other authors, rooms and hidden lines', () => {
    const { index } = fixture();
    for (const id of ['pending', 'gone', 'outside', 'wrong', 'hidden', 'absent']) {
      index.observe(id, 'me', {});
      index.reaction(id, { heart: ['other'] });
    }
    const receive = index.historyReceiver(id => id === 'hidden')!;
    const row = { senderAddress: 'me', reactions: {} };
    receive([
      { id: 'pending', senderAddress: 'me' },
      { ...row, id: 'gone', isDeleted: true },
      { ...row, id: 'outside', roomId: 'other' },
      { ...row, id: 'wrong', senderAddress: 'another' },
      { ...row, id: 'hidden' },
    ]);
    expect(index.snapshot().some(r => r.id === 'gone')).toBe(false);
    for (const id of ['pending', 'outside', 'wrong', 'hidden', 'absent'])
      expect(index.valid(id, 'me', { heart: ['other'] }, allow)).toBe(true);
  });

  it('steps up through every reaction, nearest first, including lines sharing a screen', () => {
    const { index } = fixture();
    const id = (n: number) => n.toString(16).padStart(24, '0');
    // Reacted to in a different order than they were written.
    for (const n of [2, 9, 5, 8]) {
      index.observe(id(n), 'me', {});
      index.reaction(id(n), { heart: ['other'] });
    }
    let from: string | null = null;
    const visited: string[] = [];
    const onScreen = () => (from === id(9) || from === id(8) ? [id(9), id(8)] : from ? [from] : []);
    const next = () => aboveTarget(index.snapshot(), hidden, allow,
      line => onScreen().includes(line) ? 'visible' : 'above', index.seen, from);
    for (let target = next(); target; target = next()) {
      from = target;
      visited.push(target);
      index.seen(target);
    }
    expect(visited).toEqual([9, 8, 5, 2].map(id));
    expect(index.snapshot().every(row => !row.pending.length)).toBe(true);
  });

  it('places lines outside the loaded stretch by when they were written', () => {
    const [a, b, c, d] = [1, 2, 3, 4].map(n => String(n).repeat(24));
    expect(outsidePosition(a, b, c, true)).toBe('above');
    expect(outsidePosition(d, b, c, true)).toBe('below');
    expect(outsidePosition(a, b, c, false)).toBe('above');
    expect(outsidePosition('temp-1', b, c, true)).toBe('unknown');
  });
});
