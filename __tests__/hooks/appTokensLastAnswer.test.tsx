import React from 'react';
import { act, create } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAppTokensEnabled } from '../../hooks/useAppTokens';
import { useTokenCheckout } from '../../hooks/useTokenCheckout';

const mockSaved = new Map<string, string>();
let mockAnswer: (config: unknown) => void = () => {};
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('../../config/storefront', () => ({ TOKEN_SPENDING_ENABLED: true }));
jest.mock('../../context/AuthContext', () => ({ useAuthState: () => ({ isSignedIn: true }), useUser: () => null }));
jest.mock('../../libs/storage', () => ({ storage: { getString: (k: string) => mockSaved.get(k), set: (k: string, v: string) => { mockSaved.set(k, v); } } }));
jest.mock('../../services/app-tokens.service', () => ({ getAppTokensConfig: () => new Promise((resolve) => { mockAnswer = resolve; }) }));

const open = () => {
  const seen: boolean[] = [];
  const blocked: boolean[] = [];
  const Probe = () => {
    seen.push(useAppTokensEnabled());
    blocked.push(useTokenCheckout(5000, false).unavailable);
    return null;
  };
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<QueryClientProvider client={client}><Probe /></QueryClientProvider>); });
  return { seen, blocked, close: () => { act(() => tree.unmount()); client.clear(); } };
};
const settle = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });

it("starts from the server's last answer, and still follows the new one", async () => {
  const first = open();
  expect(first.seen).toEqual([false]);
  expect(first.blocked[0]).toBe(true);
  mockAnswer({ enabled: true, subscriptions: true });
  await settle();
  expect(first.blocked.at(-1)).toBe(false);
  expect(first.seen.at(-1)).toBe(true);
  first.close();

  const second = open();
  expect(second.blocked[0]).toBe(true);
  expect(second.seen[0]).toBe(true);
  mockAnswer({ enabled: false });
  await settle();
  expect(second.seen.at(-1)).toBe(false);
  second.close();

  const third = open();
  expect(third.seen[0]).toBe(false);
  third.close();
});
