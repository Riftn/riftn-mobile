import { actionMatcher, logDate, logLabels, shortWallet } from '../libs/moderation-search';

const now = new Date(2026, 0, 3, 10);
const entry = {
  action: 'ban_member',
  actor_wallet_address: '0xABC123',
  target_wallet_address: '0xdef456',
  created_at: now.toISOString(),
  detail: { reason: 'sensitive' },
};

describe('moderation search', () => {
  it('combines local dates with localized actions and addresses', () => {
    const matches = actionMatcher('  0xDeF   2026-01-03 BLOQUÉ ', '0xabc123', 'today', now);
    expect(matches(entry, 'a bloqué')).toBe(true);
    expect(matches(entry, 'banned')).toBe(false);
    expect(actionMatcher('ban member', '0xDEF456', 'all')(entry, '')).toBe(true);
    expect(actionMatcher('ban_member', '', 'all')(entry, '')).toBe(true);
    expect(actionMatcher('ban_member', '', 'all')({ ...entry, action: 'unban_member' }, '')).toBe(false);
    expect(actionMatcher('sensitive', '', 'all')(entry, '')).toBe(false);
  });

  it('matches either participant exactly when selected, even without a target', () => {
    const matches = actionMatcher('', '0xabc123', 'all');
    expect(matches({ ...entry, target_wallet_address: null }, '')).toBe(true);
    expect(matches({ ...entry, actor_wallet_address: '0xabc1234' }, '')).toBe(false);
    expect(matches({ ...entry, actor_wallet_address: null, target_wallet_address: '0xABC123' }, '')).toBe(true);
  });

  it('uses seven local days including today across year boundaries', () => {
    const matches = actionMatcher('', '', 'week', now);
    const onDay = (day: number) => ({ ...entry, created_at: new Date(2025, 11, day, 23, 59).toISOString() });
    expect(matches(onDay(27), '')).toBe(false);
    expect(matches(onDay(28), '')).toBe(true);
    expect(matches(onDay(34), '')).toBe(true);
    expect(matches(onDay(35), '')).toBe(false);
    expect(actionMatcher('', '', 'today', now)(onDay(33), '')).toBe(false);
    expect(matches({ ...entry, created_at: 'unknown' }, '')).toBe(false);
    expect(logDate(new Date(NaN))).toBe('');
  });

  it('keeps selection separate from display and handles regional language codes', () => {
    expect(shortWallet('short')).toBe('short');
    expect(shortWallet('01234567890123456789')).toBe('012345…56789');
    expect(logLabels('es-MX').today).toBe('Hoy');
    expect(logLabels('xx').week).toBe('Last 7 days');
  });
});
