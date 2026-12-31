import { HIDDEN_CARDS_KEY, HiddenListFullError, cardKey, readHiddenCards, withHiddenCards } from '../../libs/hidden-cards';

describe('hidden cards', () => {
  it('round-trips through customs and keeps other settings', () => {
    const merged = withHiddenCards({ defaultLicense: 'cc0' }, new Set([cardKey({ chainId: 56, tokenId: '12' })]));
    expect(merged.defaultLicense).toBe('cc0');
    expect(readHiddenCards(merged).has('56:12')).toBe(true);
  });

  it('writes a placeholder, never an empty value, when nothing is hidden', () => {
    const merged = withHiddenCards({ [HIDDEN_CARDS_KEY]: '56:12' }, new Set());
    expect(merged[HIDDEN_CARDS_KEY]).toBe('-');
    expect(readHiddenCards(merged).size).toBe(0);
  });

  it('carries a long list over to more values, each under the server cap', () => {
    const many = new Set(Array.from({ length: 100 }, (_, i) => `56:${100000 + i}`));
    const merged = withHiddenCards({}, many);
    for (const value of Object.values(merged)) expect(String(value).length).toBeLessThanOrEqual(480);
    expect(readHiddenCards(merged)).toEqual(many);
  });

  it('clears the extra values again when the list gets short', () => {
    const long = withHiddenCards({}, new Set(Array.from({ length: 100 }, (_, i) => `56:${100000 + i}`)));
    expect(readHiddenCards(withHiddenCards(long, new Set(['56:1'])))).toEqual(new Set(['56:1']));
    expect(Object.keys(withHiddenCards({}, new Set(['56:1'])))).toEqual([HIDDEN_CARDS_KEY]);
  });

  it('refuses a list that does not fit instead of dropping the oldest', () => {
    const tooMany = new Set(Array.from({ length: 400 }, (_, i) => `56:${100000 + i}`));
    expect(() => withHiddenCards({}, tooMany)).toThrow(HiddenListFullError);
  });
});
