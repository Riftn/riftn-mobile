import { apiClient, RequestTimeoutError } from '../../libs/api.client';
import * as SecureStore from 'expo-secure-store';
import { forgetAuthTokenCopy } from '../../libs/auth.utils';

const mockStore = SecureStore as jest.Mocked<typeof SecureStore> & {
  __store: Record<string, string>;
  __clear: () => void;
};

const mockFetch = jest.fn();
(global as any).fetch = mockFetch;

jest.mock('../../libs/token-refresh', () => ({
  tokenRefreshManager: {
    ensureFreshToken: jest.fn().mockResolvedValue(undefined),
    attemptRefresh: jest.fn().mockResolvedValue(null),
    invalidateSession: jest.fn(async (token: string) => {
      const store = require('expo-secure-store');
      if (await store.getItemAsync('auth_token') === token) {
        await store.deleteItemAsync('auth_token');
        require('../../libs/auth.utils').forgetAuthTokenCopy();
      }
    }),
  },
}));

describe('libs/api.client', () => {
  beforeEach(() => {
    mockStore.__clear();
    // These tests write the token straight into the store.
    forgetAuthTokenCopy();
    mockFetch.mockReset();
    jest.clearAllMocks();
  });

  describe('GET requests', () => {
    it('uses the relay once after a direct network failure, preserving query parameters', async () => {
      mockFetch.mockRejectedValueOnce(new TypeError('Network request failed'));
      mockFetch.mockResolvedValueOnce({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({ ok: true }) });
      await expect(apiClient.get('/feed', { isAuthRequired: false, params: { page: 2 } })).resolves.toEqual({ ok: true });
      expect(mockFetch.mock.calls.map(call => call[0])).toEqual(['https://api.dehub.io/api/feed?page=2', 'https://dehub.io/_api/api/feed?page=2']);
    });
    it('does not replay a mutation after a transport failure', async () => {
      mockFetch.mockRejectedValue(new TypeError('Network request failed'));
      await expect(apiClient.post('/purchase', { amount: 1 }, { isAuthRequired: false })).rejects.toMatchObject({ name: 'NetworkError', message: 'Connection problem. Please check your internet and try again.' });
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
    it('makes GET request with correct headers', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: () => Promise.resolve({ data: 'test' }),
      });

      const result = await apiClient.get('/test', { isAuthRequired: false });
      expect(result).toEqual({ data: 'test' });
      expect(mockFetch).toHaveBeenCalledTimes(1);

      const [url, opts] = mockFetch.mock.calls[0];
      expect(url).toBe('https://api.dehub.io/api/test');
      expect(opts.method).toBe('GET');
      expect(opts.headers['Accept']).toBe('application/json');
      expect(opts.headers['X-Client-Type']).toBe('mobile');
    });
  });

  describe('POST requests', () => {
    it('switches a stalled wallet challenge to the relay after four seconds', async () => {
      jest.useFakeTimers();
      try {
        mockFetch.mockImplementationOnce((_, init) => new Promise((_, reject) => {
          init.signal.addEventListener('abort', () => reject(new Error('aborted')));
        })).mockResolvedValueOnce({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({ ok: true }) });
        const pending = apiClient.post('/auth/wallet-challenge', {}, { isAuthRequired: false, retrySession: true });
        await jest.advanceTimersByTimeAsync(3999);
        expect(mockFetch).toHaveBeenCalledTimes(1);
        await jest.advanceTimersByTimeAsync(1);
        await expect(pending).resolves.toEqual({ ok: true });
        expect(mockFetch.mock.calls[1][0]).toBe('https://dehub.io/_api/api/auth/wallet-challenge');
      } finally {
        jest.useRealTimers();
      }
    });

    it('recovers wallet login with the identical signed body through the relay', async () => {
      const proof = { address: '0xaccount', sig: 'signed-proof', timestamp: 123 };
      mockFetch.mockRejectedValueOnce(new TypeError('Network request failed'));
      mockFetch.mockResolvedValueOnce({ ok: true, status: 201, headers: { get: () => 'application/json' }, json: async () => ({ token: 'session' }) });
      await expect(apiClient.post('/mobile/auth', proof, { isAuthRequired: false, retrySession: true })).resolves.toEqual({ token: 'session' });
      expect(mockFetch.mock.calls.map(call => call[0])).toEqual(['https://api.dehub.io/api/mobile/auth', 'https://dehub.io/_api/api/mobile/auth']);
      expect(mockFetch.mock.calls[0][1].body).toBe(mockFetch.mock.calls[1][1].body);
    });

    it('does not retry a rejected wallet or repeat the relay failure', async () => {
      mockFetch.mockResolvedValueOnce({ ok: false, status: 403, headers: { get: () => 'application/json' }, json: async () => ({ message: 'Wallet refused' }) });
      await expect(apiClient.post('/mobile/auth', {}, { isAuthRequired: false, retrySession: true })).rejects.toThrow('Wallet refused');
      expect(mockFetch).toHaveBeenCalledTimes(1);
      mockFetch.mockReset().mockRejectedValue(new TypeError('Network request failed'));
      await expect(apiClient.post('/mobile/auth', {}, { isAuthRequired: false, retrySession: true })).rejects.toMatchObject({ name: 'NetworkError', message: 'Connection problem. Please check your internet and try again.' });
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('cannot enable session replay for purchases or refresh token rotation', async () => {
      mockFetch.mockRejectedValue(new TypeError('Network request failed'));
      for (const endpoint of ['/purchase', '/auth/refresh', '/auth/rotate-wallet']) {
        await expect(apiClient.post(endpoint, {}, { isAuthRequired: false, retrySession: true })).rejects.toMatchObject({ name: 'NetworkError', message: 'Connection problem. Please check your internet and try again.' });
      }
      expect(mockFetch).toHaveBeenCalledTimes(3);
    });
    it('sends JSON body', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: () => Promise.resolve({ success: true }),
      });

      const result = await apiClient.post('/create', { name: 'test' }, { isAuthRequired: false });
      expect(result).toEqual({ success: true });

      const [, opts] = mockFetch.mock.calls[0];
      expect(opts.method).toBe('POST');
      expect(opts.headers['Content-Type']).toBe('application/json');
      expect(JSON.parse(opts.body)).toEqual({ name: 'test' });
    });

    it('keeps multipart uploads on the direct API origin', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: () => Promise.resolve({ success: true }),
      });
      const form = {
        append: jest.fn(),
        getParts: jest.fn(),
        [Symbol.toStringTag]: 'FormData',
      } as any;

      await apiClient.post('/upload', form, { isAuthRequired: false });

      const [url, opts] = mockFetch.mock.calls[0];
      expect(url).toBe('https://api.dehub.io/api/upload');
      expect(opts.headers['Content-Type']).toBeUndefined();
    });
  });

  describe('error handling', () => {
    it('throws on non-OK response', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        headers: { get: () => 'application/json' },
        json: () => Promise.resolve({ message: 'Bad request' }),
      });

      await expect(
        apiClient.get('/fail', { isAuthRequired: false })
      ).rejects.toThrow('Bad request');
    });

    it('says the server is busy when the answer is a web page', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 502,
        headers: { get: () => 'text/html' },
        text: () => Promise.resolve('<html>502 Bad Gateway</html>'),
      });

      await expect(
        apiClient.get('/fail', { isAuthRequired: false })
      ).rejects.toMatchObject({ status: 502, message: expect.stringMatching(/busy right now/) });
    });

    it('handles 204 No Content', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 204,
        headers: { get: () => '' },
      });

      const result = await apiClient.delete('/item/1', { isAuthRequired: false });
      expect(result).toBeUndefined();
    });

    it('handles non-JSON response body', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => 'text/plain' },
        text: () => Promise.resolve('plain text response'),
      });

      const result = await apiClient.get('/plain', { isAuthRequired: false });
      expect(result).toEqual({ raw: 'plain text response' });
    });
  });

  describe('auth headers', () => {
    it('attaches Bearer token for auth-required requests', async () => {
      mockStore.__store['auth_token'] = 'my-token';

      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: () => Promise.resolve({ ok: true }),
      });

      await apiClient.get('/protected');
      const [, opts] = mockFetch.mock.calls[0];
      expect(opts.headers['Authorization']).toBe('Bearer my-token');
    });
  });

  it('does not send an account-bound reply without the expected session', async () => {
    await expect(apiClient.post('/dm/quick-reply', {}, { expectedAddress: 'alice' })).rejects.toThrow('Account changed');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('does not retry a reply with another account after refresh', async () => {
    const { tokenRefreshManager } = require('../../libs/token-refresh');
    const address = '0x' + 'a'.repeat(40);
    mockStore.__store.auth_token = `test.${btoa(JSON.stringify({ address }))}.test`;
    tokenRefreshManager.attemptRefresh.mockResolvedValueOnce('other-session');
    mockFetch.mockResolvedValueOnce({
      ok: false, status: 401, headers: { get: () => 'application/json' }, json: async () => ({}),
    });
    await expect(apiClient.post('/dm/quick-reply', {}, { expectedAddress: address })).rejects.toThrow('Account changed');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  describe('401 retry', () => {
    it('refreshes an expired session when the JSON error body is malformed', async () => {
      const { tokenRefreshManager } = require('../../libs/token-refresh');
      tokenRefreshManager.attemptRefresh.mockResolvedValueOnce('new-token');
      mockStore.__store.auth_token = 'old-token';
      const json = jest.fn().mockRejectedValue(new SyntaxError('truncated'));
      const headers = { get: () => 'application/json' };
      mockFetch.mockResolvedValueOnce({ ok: false, status: 401, headers, json })
        .mockResolvedValueOnce({ ok: true, status: 200, headers, json: async () => ({ ok: true }) });
      await expect(apiClient.get('/account_info/alice')).resolves.toEqual({ ok: true });
      expect(json).toHaveBeenCalledTimes(1);
      expect(tokenRefreshManager.attemptRefresh).toHaveBeenCalledTimes(1);
    });

    it.each([429, 403, 503])('preserves HTTP %i after token refresh instead of reporting an auth failure', async (status) => {
      const { tokenRefreshManager } = require('../../libs/token-refresh');
      tokenRefreshManager.attemptRefresh.mockResolvedValueOnce('new-token');
      mockStore.__store.auth_token = 'old-token';
      mockFetch.mockResolvedValueOnce({ ok: false, status: 401,
        headers: { get: () => 'application/json' }, json: async () => ({ message: 'Unauthorized' }) })
        .mockResolvedValueOnce({ ok: false, status,
          headers: { get: () => 'application/json' }, json: async () => ({ message: 'Try later' }) });
      await expect(apiClient.get('/account_info/alice')).rejects.toMatchObject({ status, message: 'Try later' });
      expect(mockFetch).toHaveBeenCalledTimes(2);
      expect(tokenRefreshManager.invalidateSession).not.toHaveBeenCalled();
    });

    it('invalidates the refreshed session when the retry is also rejected', async () => {
      const { tokenRefreshManager } = require('../../libs/token-refresh');
      tokenRefreshManager.attemptRefresh.mockImplementationOnce(async () => {
        mockStore.__store.auth_token = 'new-token';
        forgetAuthTokenCopy();
        return 'new-token';
      });
      mockStore.__store.auth_token = 'old-token';
      mockFetch.mockResolvedValue({ ok: false, status: 401,
        headers: { get: () => 'application/json' }, json: async () => ({ message: 'Unauthorized' }) });
      await expect(apiClient.post('/request_reaction', { streamTokenId: 1, reaction: 'love' }))
        .rejects.toMatchObject({ name: 'SessionExpiredError' });
      expect(tokenRefreshManager.invalidateSession).toHaveBeenCalledWith('new-token');
    });
    it('retries with new token on 401', async () => {
      const { tokenRefreshManager } = require('../../libs/token-refresh');
      tokenRefreshManager.attemptRefresh.mockResolvedValueOnce('new-token');

      mockStore.__store['auth_token'] = 'expired-token';

      // First call: 401
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        headers: { get: () => 'application/json' },
        json: () => Promise.resolve({ message: 'Unauthorized' }),
      });

      // Retry call: success
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: () => Promise.resolve({ data: 'retried' }),
      });

      const result = await apiClient.get('/protected');
      expect(result).toEqual({ data: 'retried' });
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('throws "Authentication required" when refresh fails', async () => {
      const { tokenRefreshManager } = require('../../libs/token-refresh');
      tokenRefreshManager.attemptRefresh.mockResolvedValueOnce(null);

      mockStore.__store['auth_token'] = 'expired';

      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        headers: { get: () => 'application/json' },
        json: () => Promise.resolve({ message: 'Unauthorized' }),
      });

      await expect(apiClient.get('/protected')).rejects.toThrow('Authentication required');
    });
  });

  describe('isAuthenticated', () => {
    it('returns false when no token', async () => {
      expect(await apiClient.isAuthenticated()).toBe(false);
    });

    it('returns true when token exists', async () => {
      mockStore.__store['auth_token'] = 'a-token';
      expect(await apiClient.isAuthenticated()).toBe(true);
    });
  });

  describe('convenience methods', () => {
    beforeEach(() => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: () => Promise.resolve({ ok: true }),
      });
    });

    it('put sends PUT method', async () => {
      await apiClient.put('/update', { a: 1 }, { isAuthRequired: false });
      expect(mockFetch.mock.calls[0][1].method).toBe('PUT');
    });

    it('patch sends PATCH method', async () => {
      await apiClient.patch('/patch', { a: 1 }, { isAuthRequired: false });
      expect(mockFetch.mock.calls[0][1].method).toBe('PATCH');
    });

    it('delete sends DELETE method', async () => {
      await apiClient.delete('/remove', { isAuthRequired: false });
      expect(mockFetch.mock.calls[0][1].method).toBe('DELETE');
    });
  });

  describe('timeouts', () => {
    it('passes an abort signal on every request', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: () => Promise.resolve({ ok: true }),
      });

      await apiClient.get('/test', { isAuthRequired: false });
      expect(mockFetch.mock.calls[0][1].signal).toBeDefined();
    });

    it('rejects with RequestTimeoutError when the socket never answers', async () => {
      // A fetch that settles only when aborted is what a dead mobile radio
      // looks like: no response, no rejection, forever. Before the signal
      // existed this promise simply never resolved, so React Query's retry
      // never fired and the caller sat on a skeleton indefinitely.
      mockFetch.mockImplementation(
        (_url: string, init: any) =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener('abort', () => {
              const err: any = new Error('Aborted');
              err.name = 'AbortError';
              reject(err);
            });
          }),
      );

      await expect(
        apiClient.get('/hangs?session=do-not-display', {
          isAuthRequired: false,
          timeoutMs: 10,
        }),
      ).rejects.toMatchObject({
        name: 'RequestTimeoutError',
        isTimeout: true,
        url: expect.stringContaining('/hangs?session=do-not-display'),
      });
    });

    it('keeps the address for us and says it plainly to the person', () => {
      const error = new RequestTimeoutError(
        'https://api.dehub.io/api/web/auth/supabase?session=do-not-display#private',
        20_000,
      );

      expect(error.message).toBe('Connection problem. Please check your internet and try again.');
      expect(error.url).toContain('session=do-not-display');
    });

    it('does not abort a request that answers in time', async () => {
      mockFetch.mockImplementationOnce(
        () =>
          new Promise((resolve) =>
            setTimeout(
              () =>
                resolve({
                  ok: true,
                  status: 200,
                  headers: { get: () => 'application/json' },
                  json: () => Promise.resolve({ ok: true }),
                }),
              5,
            ),
          ),
      );

      await expect(
        apiClient.get('/slow', { isAuthRequired: false, timeoutMs: 500 }),
      ).resolves.toEqual({ ok: true });
    });
  });
});
