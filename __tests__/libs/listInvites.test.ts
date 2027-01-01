import { applyListAnswers } from "../../hooks/useListInvites";

const NOW = 1_800_000_000_000;
const list = (id: string, ...members: string[]) => ({ id, name: id, members });
const answer = (id: string, listId: string, address: string, joined: boolean, at = NOW - 1000) => ({ id, listId, address, joined, at });

describe('people who answered an invite link', () => {
  it('puts a yes on its list once and takes a goodbye off', () => {
    const { next, done, joined } = applyListAnswers([list('a', '0x1'), list('b', '0x1', '0x2')], [
      answer('1', 'a', '0x1', true), answer('2', 'a', '0x3', true), answer('3', 'b', '0x2', false),
    ], NOW);
    expect(next.map(g => g.members)).toEqual([['0x1', '0x3'], ['0x1']]);
    expect(done).toHaveLength(3);
    expect(joined).toBe(1);
  });

  it('waits a day for a list it does not know yet', () => {
    const fresh = answer('1', 'new', '0x1', true);
    const old = answer('2', 'gone', '0x1', true, NOW - 2 * 24 * 60 * 60 * 1000);
    expect(applyListAnswers([list('a')], [fresh, old], NOW).done).toEqual([old]);
  });
});
