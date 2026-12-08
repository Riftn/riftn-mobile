jest.mock('../../libs/storage', () => {
  const store = new Map<string, string>();
  return { storage: { getString: (k: string) => store.get(k), set: (k: string, v: string) => store.set(k, v) } };
});

import {
  deviceAccountAddresses,
  getMutedAccounts,
  isAccountMuted,
  setAccountMuted,
  subscribeMutedAccounts,
  usableSavedToken,
} from '../../services/push/device-accounts';

const profile = (over: Record<string, unknown>) => ({
  id: 'p', uid: null, address: '0xAAA', name: null, username: 'a', avatarUrl: null,
  addedAt: 0, lastActiveAt: 0, badgeBalance: null, session: { tokens: {} }, ...over,
}) as any;

describe('push device accounts', () => {
  it('lists own signed-in accounts, never team rows or signed-out ones', () => {
    expect(deviceAccountAddresses([
      profile({ address: '0xBBB' }),
      profile({ address: '0xCCC', session: null }),
      profile({ address: '0xDDD', team: { owner: '0xDDD', actor: '0xAAA', actorUsername: null } }),
    ], '0xAAA')).toEqual(['0xaaa', '0xbbb']);
  });

  it('remembers mutes per account and tells listeners', () => {
    const heard = jest.fn();
    const stop = subscribeMutedAccounts(heard);
    setAccountMuted('0xBBB', true);
    expect(isAccountMuted('0xbbb')).toBe(true);
    expect(getMutedAccounts()).toEqual(['0xbbb']);
    setAccountMuted('0xbbb', false);
    expect(isAccountMuted('0xBBB')).toBe(false);
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
  });

  it('only uses a saved sign-in that is still good for a minute', () => {
    const now = 1_000_000;
    const withToken = (expiresAt: number) => profile({
      session: { tokens: { auth_token: 'jwt', auth_token_expires_at: String(expiresAt) } },
    });
    expect(usableSavedToken(withToken(now + 120_000), now)).toBe('jwt');
    expect(usableSavedToken(withToken(now + 30_000), now)).toBeNull();
    expect(usableSavedToken(profile({ session: null }), now)).toBeNull();
  });
});
