jest.mock('../../libs/storage', () => ({ storage: {} }));
import { aboveTarget, createReactionIndex } from '../../libs/global-chat-reactions';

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
});
