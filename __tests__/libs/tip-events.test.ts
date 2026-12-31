import { emitPostTipped, getSentTips, noteSentTipBase, subscribePostTipped, tipTotalWithSent } from '../../libs/tip-events';

describe('tip total after sending a tip', () => {
  it('adds what was sent on top of the total shown when it went out', () => {
    expect(tipTotalWithSent(0, { added: 1000, base: 0 })).toBe(1000);
    expect(tipTotalWithSent(2500, { added: 1000, base: 2500 })).toBe(3500);
  });

  it('does not count a tip twice once the feed total already holds it', () => {
    expect(tipTotalWithSent(1000, { added: 1000, base: 0 })).toBe(1000);
    expect(tipTotalWithSent(4000, { added: 1000, base: 0 })).toBe(4000);
  });

  it('leaves the total alone with nothing sent or no starting point', () => {
    expect(tipTotalWithSent(700)).toBe(700);
    expect(tipTotalWithSent(700, { added: 1000, base: null })).toBe(700);
  });

  it('tallies a post tip and lets the card on screen set the starting point', () => {
    const seen: string[] = [];
    const off = subscribePostTipped((id) => { seen.push(id); noteSentTipBase(id, 200); });
    emitPostTipped(9101, 1000);
    emitPostTipped(9101, 500);
    off();
    expect(seen).toEqual(['9101', '9101']);
    expect(tipTotalWithSent(200, getSentTips(9101))).toBe(1700);
  });

  it('keeps comment tips and tips without an amount out of the post total', () => {
    emitPostTipped('comment:55', 1000);
    emitPostTipped(9102);
    expect(getSentTips('comment:55')).toBeUndefined();
    expect(getSentTips(9102)).toBeUndefined();
  });
});
