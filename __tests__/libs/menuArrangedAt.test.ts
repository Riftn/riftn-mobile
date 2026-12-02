import {
  MENU_ARRANGED_AT_PREF_KEY,
  __resetMenuArrangedAtForTests,
  getDeviceMenuArrangedAt,
  sanitiseArrangedAt,
  stampMenuArrangement,
} from '../../libs/menuArrangedAt';

describe('menuArrangedAt', () => {
  beforeEach(() => __resetMenuArrangedAtForTests());

  it('stamps a menu drag and remembers it on the phone', async () => {
    const before = Date.now();
    const out = stampMenuArrangement({ menuOrder: ['nav.home', 'nav.featureRequests'] });
    expect(out[MENU_ARRANGED_AT_PREF_KEY]).toBeGreaterThanOrEqual(before);
    expect(await getDeviceMenuArrangedAt()).toBe(out[MENU_ARRANGED_AT_PREF_KEY]);
  });

  it('leaves other prefs and pre-stamped writes alone', () => {
    const plain = { feedInterests: ['music'] };
    expect(stampMenuArrangement(plain)).toBe(plain);
    const adopted = { menuOrder: ['a'], [MENU_ARRANGED_AT_PREF_KEY]: 5 };
    expect(stampMenuArrangement(adopted)).toBe(adopted);
  });

  it('reads junk as never arranged', () => {
    expect(sanitiseArrangedAt(undefined)).toBe(0);
    expect(sanitiseArrangedAt('abc')).toBe(0);
    expect(sanitiseArrangedAt(-4)).toBe(0);
    expect(sanitiseArrangedAt('1700000000000')).toBe(1700000000000);
  });
});
