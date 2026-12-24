import { ECOSYSTEM_DAYS, checkService, releaseNote, shippedPerDay, topMakers, windowStart } from '../../libs/dev-ecosystem';

const now = new Date(2026, 11, 23, 16).getTime();
const row = (day: number, wallet: string | null = '0xA') => ({ shipped_at: new Date(2026, 11, day, 12).toISOString(), wallet });

describe('shipped per day', () => {
  it('has every day of the window, today last', () => {
    const days = shippedPerDay([row(23), row(23), row(20)], now);
    expect(days).toHaveLength(ECOSYSTEM_DAYS);
    expect(days[29]).toEqual({ day: new Date(2026, 11, 23).getTime(), shipped: 2 });
    expect(days[26].shipped).toBe(1);
    expect(days[28].shipped).toBe(0);
    expect(days[0].day).toBe(windowStart(now).getTime());
  });
  it('leaves out anything older', () => {
    expect(shippedPerDay([{ shipped_at: new Date(2026, 9, 1).toISOString(), wallet: null }], now).every(d => d.shipped === 0)).toBe(true);
  });
});

it('ranks people by wallet and leaves the team out', () => {
  const rows = [row(1, '0xA'), row(2, '0xa'), row(3, '0xB'), row(3, '0xteam'), row(3, '0xteam'), row(3, '0xteam'), row(4, null)];
  expect(topMakers(rows, new Set(['0xteam']), 5)).toEqual([{ wallet: '0xa', shipped: 2 }, { wallet: '0xb', shipped: 1 }]);
});

it('tidies a release note', () => {
  expect(releaseNote('Fix the bell (#6501)')).toBe('Fix the bell');
});

describe('service check', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; });
  it.each([[200, true], [405, true], [503, false]])('reads %i as %s', async (status, ok) => {
    global.fetch = jest.fn().mockResolvedValue({ status }) as unknown as typeof fetch;
    expect((await checkService('x')).ok).toBe(ok);
  });
  it('counts no answer as down', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('offline')) as unknown as typeof fetch;
    expect((await checkService('x')).ok).toBe(false);
  });
});
