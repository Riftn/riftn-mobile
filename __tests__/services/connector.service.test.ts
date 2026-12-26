jest.mock('../../libs/auth.utils', () => ({ getAuthToken: jest.fn(async () => 'token') }));
jest.mock('../../libs/token-refresh', () => ({ tokenRefreshManager: { ensureFreshToken: jest.fn(async () => undefined) } }));

import { answerConnection, callbackOrigin, connectorPayment, paysWithTokens, type ConnectionRequest } from '../../services/connector.service';

const request: ConnectionRequest = { client_name: 'Assistant', callback_origin: 'https://assistant.example', scopes: ['dehub:read'] };
const answer = { request_id: 'abc', approve: true, scopes: ['dehub:read'], daily_tokens: 0 };
const reply = (body: object, status = 200) => ((global as any).fetch = jest.fn(async () => ({ ok: status < 400, status, json: async () => body })));

describe('apps connected to an account', () => {
  it('sends the person back only to the app that asked', async () => {
    reply({ redirect: 'https://assistant.example/callback?code=1' });
    await expect(answerConnection(request, '0xABC', answer)).resolves.toBe('https://assistant.example/callback?code=1');
    reply({ redirect: 'https://assistant.example.evil.test/callback?code=1' });
    await expect(answerConnection(request, '0xABC', answer)).rejects.toThrow();
  });

  it('reads where an app lives the way the server writes it', () => {
    expect(callbackOrigin('http://127.0.0.1:4100/callback?code=1')).toBe('http://127.0.0.1:4100');
    expect(callbackOrigin('cursor://anysphere.cursor/callback')).toBe('cursor://anysphere.cursor');
    expect(callbackOrigin('com.example.app:/callback')).toBe('com.example.app:');
  });

  it('looks at a payment without answering it, and says why a call failed', async () => {
    const fetcher = reply({ id: 'xyz', status: 'needs_approval' });
    await connectorPayment('0xABC', 'xyz');
    expect(JSON.parse((fetcher.mock.calls as any)[0][1].body)).toEqual({ id: 'xyz' });
    reply({ error_description: 'This request has run out.' }, 400);
    await expect(connectorPayment('0xABC', 'xyz', true)).rejects.toThrow('This request has run out.');
  });

  it('asks for a daily limit only when the app may pay', () => {
    expect(paysWithTokens(['dehub:read', 'dehub:money'])).toBe(false);
    expect(paysWithTokens(['dehub:read', 'dehub:spend'])).toBe(true);
  });
});
