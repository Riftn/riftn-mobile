jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('expo-application', () => ({ nativeApplicationVersion: '1.18.0' }));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('../../config/env', () => ({
  __esModule: true,
  default: { SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'anon' },
}));
jest.mock('../../libs/auth.utils', () => ({ getAuthToken: jest.fn().mockResolvedValue('dehub-token'), getAuthUser: jest.fn().mockResolvedValue({ walletAddress: '0x' + 'a'.repeat(40) }) }));
jest.mock('../../libs/errorReporter', () => ({ reportError: jest.fn() }));
jest.mock('../../libs/token-refresh', () => ({ tokenRefreshManager: { ensureFreshToken: jest.fn().mockResolvedValue(undefined) } }));

const WALLET = '0x' + 'a'.repeat(40);
const REST = 'https://proj.supabase.co/rest/v1/ai_conversations?select=*';

function makeBase(mintBody: unknown, ok = true) {
  return jest.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    if (String(input).includes('/functions/v1/wallet-session')) {
      return { ok, json: async () => mintBody } as unknown as Response;
    }
    return { ok: true } as unknown as Response;
  });
}

const restCalls = (base: jest.Mock) => base.mock.calls.filter(([u]) => String(u).includes('/rest/v1/'));

describe('wallet session fetch', () => {
  beforeEach(() => jest.resetModules());

  it('backs off repeated empty replies and resumes signed requests after recovery', async () => {
    jest.useFakeTimers();
    try {
      const { createWalletSessionFetch } = require('../../libs/wallet-session');
      const base = makeBase({});
      const request = createWalletSessionFetch(base);
      const init = { headers: { 'x-wallet-address': WALLET } };
      await request(REST, init);
      jest.advanceTimersByTime(60_001);
      await request(REST, init);
      jest.advanceTimersByTime(60_001);
      await request(REST, init);
      expect(base).toHaveBeenCalledTimes(2);
      expect(restCalls(base)).toHaveLength(0);
      jest.advanceTimersByTime(60_000);
      base.mockResolvedValueOnce({ ok: true, json: async () => ({
        wallet: WALLET, token: 'signed', expiresAt: new Date(Date.now() + 12 * 3600e3).toISOString(),
      }) } as Response);
      await request(REST, init);
      expect(restCalls(base)).toHaveLength(1);
      expect(new Headers(restCalls(base)[0][1].headers).get('x-wallet-session')).toBe('signed');
    } finally {
      jest.useRealTimers();
    }
  });

  it('lets a call ring with the signed insert session while refresh stalls', async () => {
    jest.useFakeTimers();
    try {
      const storage = require('@react-native-async-storage/async-storage');
      storage.getItem.mockResolvedValueOnce(JSON.stringify({
        [WALLET]: { token: 'signed', expiresAt: Date.now() + 600_000 },
      }));
      const { createWalletSessionFetch, ensureWalletSession } = require('../../libs/wallet-session');
      const base = jest.fn(async (input: RequestInfo | URL) => String(input).includes('/functions/v1/wallet-session')
        ? new Promise<Response>(() => {}) : new Response());
      const request = createWalletSessionFetch(base);
      await request(REST.replace('ai_conversations', 'call_sessions'), {
        method: 'POST', headers: { 'x-wallet-address': WALLET },
      });
      const ring = jest.fn();
      void ensureWalletSession(WALLET, { preferCached: true }).then(ring);
      await jest.advanceTimersByTimeAsync(0);
      expect(ring).toHaveBeenCalledWith(expect.objectContaining({ token: 'signed' }));
      jest.setSystemTime(Date.now() + 570_000);
      const expiring = ensureWalletSession(WALLET, { preferCached: true });
      await jest.advanceTimersByTimeAsync(8000);
      await expect(expiring).resolves.toBeNull();
      expect(ring).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not leak signed sessions to a hostname that extends the project URL', async () => {
    const { createWalletSessionFetch } = require('../../libs/wallet-session');
    const base = makeBase({ wallet: WALLET, token: 'signed', expiresAt: new Date(Date.now() + 12 * 3600e3).toISOString() });
    await createWalletSessionFetch(base)('https://proj.supabase.co.attacker.invalid/rest/v1/items', { headers: { 'x-wallet-address': WALLET } });
    expect(base).toHaveBeenCalledTimes(1);
    expect(new Headers(base.mock.calls[0][1]?.headers).get('x-wallet-session')).toBeNull();
  });

  it('signs shared-client storage uploads using the current account', async () => {
    const { createWalletSessionFetch } = require('../../libs/wallet-session');
    const base = makeBase({ wallet: WALLET, token: 'signed', expiresAt: new Date(Date.now() + 12 * 3600e3).toISOString() });
    await createWalletSessionFetch(base)('https://proj.supabase.co/storage/v1/object/community-media/a.png', { method: 'POST', body: 'fixture' });
    const sent = base.mock.calls.find(([url]) => String(url).includes('/storage/v1/'));
    expect(new Headers(sent?.[1]?.headers).get('x-wallet-session')).toBe('signed');
  });

  it('releases stalled session requests and allows a fresh signed retry', async () => {
    jest.useFakeTimers();
    try {
      const { createWalletSessionFetch } = require('../../libs/wallet-session');
      const base = makeBase({ wallet: WALLET, token: 'signed', expiresAt: new Date(Date.now() + 3600e3).toISOString() });
      base.mockImplementationOnce(() => new Promise<Response>(() => {}));
      const request = createWalletSessionFetch(base);
      const init = { headers: { 'x-wallet-address': WALLET } };
      const pending = request(REST, init);
      await jest.advanceTimersByTimeAsync(8000);
      expect((await pending).status).toBe(401);
      expect(restCalls(base)).toHaveLength(0);
      await jest.advanceTimersByTimeAsync(3000);
      await request(REST, init);
      expect(new Headers(restCalls(base)[0][1].headers).get('x-wallet-session')).toBe('signed');
    } finally {
      jest.useRealTimers();
    }
  });

  it('attaches the minted session and reuses it', async () => {
    const { createWalletSessionFetch } = require('../../libs/wallet-session');
    const base = makeBase({ wallet: WALLET, token: 'signed', expiresAt: new Date(Date.now() + 12 * 3600e3).toISOString() });
    const f = createWalletSessionFetch(base);
    await f(REST, { headers: { 'x-wallet-address': WALLET } });
    await f(REST, { headers: { 'x-wallet-address': WALLET } });
    const mints = base.mock.calls.filter(([u]) => String(u).includes('wallet-session'));
    expect(mints).toHaveLength(1);
    expect(JSON.parse(String(mints[0][1]?.body))).toEqual({ client: 'android', appVersion: '1.18.0' });
    for (const [, init] of restCalls(base)) expect(new Headers(init?.headers).get('x-wallet-session')).toBe('signed');
  });

  it('blocks the request when no session can be minted', async () => {
    const { createWalletSessionFetch } = require('../../libs/wallet-session');
    const base = makeBase(null, false);
    const f = createWalletSessionFetch(base);
    await f(REST, { headers: { 'x-wallet-address': WALLET } });
    expect(restCalls(base)).toHaveLength(0);
  });

  it('leaves requests without a wallet untouched', async () => {
    const { createWalletSessionFetch } = require('../../libs/wallet-session');
    const base = makeBase({});
    const f = createWalletSessionFetch(base);
    await f(REST);
    expect(base).toHaveBeenCalledTimes(1);
  });

  it.each(['call_sessions', 'callback_requests', 'audio_spaces', 'space_participants', 'raise_hand_requests', 'stage_reminders'])('never sends an unsigned %s request after mint failure', async (table) => {
    const { createWalletSessionFetch } = require('../../libs/wallet-session');
    const base = makeBase(null, false);
    const response = await createWalletSessionFetch(base)(`https://proj.supabase.co/rest/v1/${table}?select=*`, { headers: { 'x-wallet-address': WALLET } });
    expect(response.status).toBe(401);
    expect(restCalls(base)).toHaveLength(0);
  });

  it('reports the first unsigned request once, with the server refusal', async () => {
    const { createWalletSessionFetch } = require('../../libs/wallet-session');
    const { reportError } = require('../../libs/errorReporter');
    const base = jest.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/functions/v1/wallet-session')) {
        return { ok: false, status: 403, json: async () => ({ error: 'Token does not belong to the supplied wallet.' }) } as unknown as Response;
      }
      return { ok: true } as unknown as Response;
    });
    const f = createWalletSessionFetch(base);
    await f(REST, { headers: { 'x-wallet-address': WALLET } });
    await f(REST, { headers: { 'x-wallet-address': WALLET } });
    expect(reportError).toHaveBeenCalledTimes(1);
    expect(reportError).toHaveBeenCalledWith('WalletSession', [
      'Unsigned wallet request (mint_error)',
      expect.objectContaining({
        reason: 'mint_error',
        detail: '403 Token does not belong to the supplied wallet.',
        path: '/rest/v1/ai_conversations',
        client: 'android',
      }),
    ]);
  });

  it('reports a dead Riftn token as no_token', async () => {
    const { createWalletSessionFetch } = require('../../libs/wallet-session');
    const { reportError } = require('../../libs/errorReporter');
    const base = jest.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('/functions/v1/wallet-session')) {
        return { ok: false, status: 401, json: async () => ({ error: 'Invalid or expired Riftn token.' }) } as unknown as Response;
      }
      return { ok: true } as unknown as Response;
    });
    await createWalletSessionFetch(base)(REST, { headers: { 'x-wallet-address': WALLET } });
    expect(reportError).toHaveBeenCalledWith('WalletSession', [
      'Unsigned wallet request (no_token)',
      expect.objectContaining({ detail: '401 Invalid or expired Riftn token.' }),
    ]);
  });

  it('reports nothing when the request is signed', async () => {
    const { createWalletSessionFetch } = require('../../libs/wallet-session');
    const { reportError } = require('../../libs/errorReporter');
    const base = makeBase({ wallet: WALLET, token: 'signed', expiresAt: new Date(Date.now() + 12 * 3600e3).toISOString() });
    await createWalletSessionFetch(base)(REST, { headers: { 'x-wallet-address': WALLET } });
    expect(reportError).not.toHaveBeenCalled();
  });
});
