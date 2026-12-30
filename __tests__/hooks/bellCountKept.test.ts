import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { keepBellCount } from '../../libs/bellCount';

const read = (path: string) => readFileSync(resolve(__dirname, '../..', path), 'utf8');

describe('the bell number after Mark all as read', () => {
  it('stays when a profile refresh that began earlier lands', () => {
    const refreshed = { address: '0xABC', username: 'usd', notificationCount: 14 };
    expect(keepBellCount(refreshed, { address: '0xabc', notificationCount: 0 }))
      .toEqual({ address: '0xABC', username: 'usd', notificationCount: 0 });
  });

  it('is the fetched one at sign-in and for another account', () => {
    const refreshed = { address: '0xabc', notificationCount: 14 };
    expect(keepBellCount(refreshed, null)).toBe(refreshed);
    expect(keepBellCount(refreshed, { address: '0xabc' })).toBe(refreshed);
    expect(keepBellCount(refreshed, { address: '0xdef', notificationCount: 3 })).toBe(refreshed);
  });

  it('is kept before the refresh is shown or saved', () => {
    const src = read('hooks/useAuthSession.ts');
    const kept = src.indexOf('enriched = keepBellCount(enriched, liveUserRef.current);');
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(src.indexOf('setUser(enriched)'));
  });

  it('two changes in a row build on each other: the current user moves with the write', () => {
    const src = read('context/AuthContext.tsx');
    const body = src.slice(src.indexOf('const setUser = useCallback('), src.indexOf('setUserState(userRef.current)'));
    expect(body).toContain('userRef.current = typeof next === "function"');
    expect(src).not.toMatch(/userRef\.current = user;/);
  });

  it('a check that finds the same number as last time still corrects what is shown', () => {
    const src = read('services/push/PushNotificationsProvider.tsx');
    expect(src).not.toMatch(/if \(unread === lastUnreadCountRef\.current\) return/);
  });
});
