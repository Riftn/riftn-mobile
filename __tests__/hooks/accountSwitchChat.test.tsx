import React from 'react';
import { act, render } from '@testing-library/react-native';

jest.mock('nativewind/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('nativewind/jsx-dev-runtime', () => jest.requireActual('react/jsx-dev-runtime'));
type FakeSocket = { url: string; auth: any; connected: boolean; connects: number; fire: (event: string, data?: any) => void };
const mockSockets: FakeSocket[] = [];
jest.mock('socket.io-client', () => ({
  io: (url: string, opts: any) => {
    const on = new Map<string, any[]>();
    const socket: any = {
      url, auth: opts.auth, connected: false, connects: 0, io: { on: () => {} },
      on: (event: string, cb: any) => { on.set(event, [...(on.get(event) || []), cb]); },
      onAny: () => {}, emit: jest.fn(),
      removeAllListeners: () => on.clear(),
      connect: () => { socket.connects += 1; }, disconnect: () => { socket.connected = false; },
      fire: (event: string, data?: any) => {
        if (event === 'connect') socket.connected = true;
        if (event === 'disconnect') socket.connected = false;
        (on.get(event) || []).forEach((cb: any) => cb(data));
      },
    };
    mockSockets.push(socket);
    return socket;
  },
}));
let mockUser: any = null;
let mockToken: string | null = null;
jest.mock('../../context/AuthContext', () => ({ useUser: () => mockUser }));
jest.mock('../../libs/auth.utils', () => ({ getAuthToken: async () => mockToken }));
jest.mock('../../libs/token-refresh', () => ({
  tokenRefreshManager: { onTokenRefreshed: () => () => {}, ensureFreshToken: async () => {} },
}));
jest.mock('../../config/env', () => ({ __esModule: true, default: { WEBSOCKET_URL: 'https://chat.test' } }));

import { useWebSocketApi, WebSocketProvider, type WebSocketApi } from '../../context/WebSocketContext';

let api: WebSocketApi;
const Grab = () => { api = useWebSocketApi(); return null; };
const tree = () => <WebSocketProvider><Grab /></WebSocketProvider>;
const live = () => mockSockets.filter(s => s.url.endsWith('/dm')).pop()!;
const settle = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); });

beforeEach(() => { mockSockets.length = 0; mockUser = null; mockToken = null; });

async function signIn(view: ReturnType<typeof render> | null, address: string, token: string) {
  mockUser = { address }; mockToken = token;
  const next = view ?? render(tree());
  if (view) view.rerender(tree());
  await settle();
  return next;
}

it('opens chat with the saved sign-in on a cold start', async () => {
  await signIn(null, '0xearly', 'early-token');
  expect(live().auth).toMatchObject({ address: '0xearly', token: 'early-token' });
  expect(live().connects).toBeGreaterThan(0);
});

it('moves chat to the new account on a straight switch', async () => {
  const view = await signIn(null, '0xearly', 'early-token');
  act(() => live().fire('connect'));
  await signIn(view, '0xfrank', 'frank-token');
  expect(live().auth).toMatchObject({ address: '0xfrank', token: 'frank-token' });
});

it('moves chat to the new account after signing out first', async () => {
  const view = await signIn(null, '0xearly', 'early-token');
  act(() => live().fire('connect'));
  mockUser = null; mockToken = null; view.rerender(tree()); await settle();
  await signIn(view, '0xfrank', 'frank-token');
  expect(live().auth).toMatchObject({ address: '0xfrank', token: 'frank-token' });
});

it('holds a message until chat is back, and only for the account that wrote it', async () => {
  const view = await signIn(null, '0xfrank', 'frank-token');
  let sent = false;
  const ready = api.whenDmReady('0xFrank').then(() => { sent = true; });
  await settle();
  expect(sent).toBe(false);
  await act(async () => { live().fire('connect'); await ready; });
  expect(sent).toBe(true);
  await signIn(view, '0xearly', 'early-token');
  await expect(api.whenDmReady('0xfrank')).rejects.toThrow();
});

it('gives up on a message when chat stays down', async () => {
  await signIn(null, '0xfrank', 'frank-token');
  await expect(api.whenDmReady('0xfrank', 20)).rejects.toThrow(/Not connected/);
});

it('opens again on the next message after the server closed chat', async () => {
  await signIn(null, '0xfrank', 'frank-token');
  act(() => { live().fire('connect'); live().fire('disconnect', 'io server disconnect'); });
  const before = live().connects;
  const ready = api.whenDmReady('0xfrank');
  expect(live().connects).toBe(before + 1);
  await act(async () => { live().fire('connect'); await ready; });
});
