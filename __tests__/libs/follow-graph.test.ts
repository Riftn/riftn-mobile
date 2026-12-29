import { Wallet, utils } from 'ethers';

const mockPost = jest.fn(async (path: string) => (path === '/follow_graph/keys' ? { data: { status: true } } : { data: { status: true } }));
const mockGet = jest.fn(async () => ({ data: { result: ['0x' + 'b'.repeat(40)] } }));
jest.mock('../../libs/api.client', () => ({ apiClient: { post: (...a: any[]) => mockPost(...(a as [string])), get: () => mockGet() } }));
const mockSecure: Record<string, string> = {};
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSecure[k] ?? null,
  setItemAsync: async (k: string, v: string) => { mockSecure[k] = v; },
  deleteItemAsync: async (k: string) => { delete mockSecure[k]; },
}));

import { __setFollowSignDelayForTests, keyMessage, proofMessage, signFollow, turnOffFollowSigning, turnOnFollowSigning } from '../../libs/follow-graph';

__setFollowSignDelayForTests(0);

const proofPosts = () => mockPost.mock.calls.filter((c: any[]) => c[0] === '/follow_graph/proofs');
/** Signing is slow on a busy CI runner: wait for the posts, not a fixed time. */
async function waitForProofs(count: number, settleMs = 600) {
  const until = Date.now() + 20_000;
  while (proofPosts().length < count && Date.now() < until) await new Promise((r) => setTimeout(r, 50));
  await new Promise((r) => setTimeout(r, settleMs));
}
import { setEoaSigningProvider, setSigningProvider } from '../../libs/provider.registry';

const owner = Wallet.createRandom();
const W = owner.address.toLowerCase();
const A = '0x' + 'a'.repeat(40);
const provider = {
  request: async ({ method, params }: { method: string; params: any[] }) => {
    if (method === 'eth_accounts') return [owner.address];
    if (method === 'personal_sign') return owner.signMessage(utils.arrayify(params[0]));
    return null;
  },
};

it('formats match the backend', () => {
  expect(proofMessage('follow', W, A, 5)).toBe(`riftn-follow:v1:follow:${W}:${A}:5`);
  expect(keyMessage(W, A, new Date('2026-11-12T00:00:00Z'))).toContain(`${A}\n\nWallet: ${W}\nIssued: 2026-11-12T00:00:00.000Z`);
});

it('built-in wallet: OKs a key silently, then signs the follow and the backlog with it', async () => {
  setSigningProvider(provider);
  setEoaSigningProvider(provider);
  signFollow('follow', W, A);
  await waitForProofs(2);
  const keyCall = mockPost.mock.calls.find((c: any[]) => c[0] === '/follow_graph/keys') as any[];
  const body = keyCall[1];
  expect(utils.verifyMessage(keyMessage(W, body.key.toLowerCase(), new Date(body.issuedAt)), body.signature).toLowerCase()).toBe(W);
  const proofs = mockPost.mock.calls.filter((c: any[]) => c[0] === '/follow_graph/proofs').map((c: any[]) => c[1].proofs[0]);
  expect(proofs).toHaveLength(2);
  expect(utils.verifyMessage(proofMessage('follow', W, A, proofs[0].at), proofs[0].signature).toLowerCase()).toBe(body.key.toLowerCase());
  expect(proofs[1].target).toBe('0x' + 'b'.repeat(40));
}, 30_000);

it('signs a big backlog a few at a time, never hundreds in one go', async () => {
  // A new day: the backlog is due again, with 60 follows never signed.
  const now = Date.now;
  Date.now = () => now() + 2 * 24 * 60 * 60_000;
  try {
    const backlog = Array.from({ length: 60 }, (_, i) => '0x' + i.toString(16).padStart(40, 'c'));
    mockGet.mockImplementationOnce(async () => ({ data: { result: backlog } }));
    mockPost.mockClear();
    signFollow('follow', W, '0x' + 'd'.repeat(40));
    await waitForProofs(3, 1_500);
    const posts = mockPost.mock.calls.filter((c: any[]) => c[0] === '/follow_graph/proofs').map((c: any[]) => c[1].proofs);
    const signed = posts.flat();
    // The follow just made goes first, and one run stops well short of 60.
    expect(signed[0].target).toBe('0x' + 'd'.repeat(40));
    expect(signed.length).toBeLessThanOrEqual(24);
    expect(signed.length).toBeGreaterThan(1);
    expect(Math.max(...posts.map((p: any[]) => p.length))).toBeLessThanOrEqual(8);
  } finally {
    Date.now = now;
  }
}, 30_000);

it('turning it back on after a restart opens the locked wallet through the session', async () => {
  await turnOffFollowSigning(W);
  setSigningProvider(null);
  setEoaSigningProvider(null);
  const asked: string[] = [];
  const locked = { request: async ({ method }: { method: string }) => { asked.push(method); setEoaSigningProvider(provider); return true; } };
  expect(await turnOnFollowSigning(W, locked)).toBe(true);
  expect(asked[0]).toBe('dehub_openWallet');
});
