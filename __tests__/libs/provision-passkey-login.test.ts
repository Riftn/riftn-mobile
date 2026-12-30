import { provisionAndSignIn, type ProvisionDeps } from '../../libs/provision-and-sign-in';
import { resolveEvmWalletForIdentity, releaseWalletKeyForSignIn } from '../../libs/identity-wallet';
import { fetchWalletReliably } from '../../libs/wallet-core/store';
import { getAuthToken, getStoredSupabaseUserId } from '../../libs/auth.utils';
import { stageIncomingIdentity } from '../../libs/profiles';
import { getPendingWalletReplacement, noteReplacementFinished } from '../../libs/wallet-core/replacement';
import { AuthService } from '../../services';
import { createAndSaveEvmWalletForIdentity } from '../../libs/identity-wallet';
import { markWalletSecureOffer } from '../../libs/wallet-core/secure-offer';

const mockInvokeFunction = jest.fn();
jest.mock('../../services/supabase', () => ({
  supabase: { functions: { invoke: (...args: unknown[]) => mockInvokeFunction(...args) } },
}));
jest.mock('../../libs/wallet-core/replacement', () => ({
  getPendingWalletReplacement: jest.fn().mockResolvedValue(null),
  noteReplacementFinished: jest.fn().mockResolvedValue(undefined),
  settleFinishedReplacement: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../services', () => ({ AuthService: { rotateWalletForReplacement: jest.fn().mockResolvedValue(undefined) } }));

jest.mock('../../config/constants', () => ({ ChainId: { BASE_MAINNET: 8453 } }));
jest.mock('../../libs/logger', () => ({ createLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }) }));
jest.mock('../../libs/auth.utils', () => ({
  getPreferredChainId: jest.fn(), getAuthToken: jest.fn(), getAuthUser: jest.fn(),
  clearAuthData: jest.fn(), setStoredSupabaseUserId: jest.fn(), getStoredSupabaseUserId: jest.fn(),
}));
jest.mock('../../libs/identity-wallet', () => ({
  resolveEvmWalletForIdentity: jest.fn(), getKnownWalletAddress: jest.fn(),
  forgetLocalWalletForIdentity: jest.fn(), releaseWalletKeyForSignIn: jest.fn(),
  retryPendingResetCleanup: jest.fn().mockResolvedValue(undefined),
  createAndSaveEvmWalletForIdentity: jest.fn(),
}));
jest.mock('../../libs/wallet-core/secure-offer', () => ({ markWalletSecureOffer: jest.fn() }));
jest.mock('../../libs/profiles', () => ({ stageIncomingIdentity: jest.fn() }));
jest.mock('../../libs/wallet-core/store', () => ({ fetchWallet: jest.fn(), fetchWalletReliably: jest.fn() }));
jest.mock('../../services/auth/supabaseAuth.service', () => ({ getSupabaseUserId: jest.fn().mockResolvedValue('uid') }));

const address = '0x1111111111111111111111111111111111111111';
const locked = { status: 'needs-web-passkey-sync' as const, address };
let deps: ProvisionDeps;
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getPendingWalletReplacement).mockResolvedValue(null);
  jest.mocked(fetchWalletReliably).mockResolvedValue({ wallet: null, failed: false });
  jest.mocked(resolveEvmWalletForIdentity).mockResolvedValue(locked);
  deps = {
    getSupabaseAccessToken: jest.fn().mockResolvedValue('token'),
    signInWithSupabaseSession: jest.fn().mockResolvedValue('linked'),
    completeLocalSignIn: jest.fn(), getSupabaseAuthMeta: jest.fn(),
    provisionSolanaAddressForWallet: jest.fn(),
  };
});


it.each(['needs-unlock', 'needs-biometric-unlock', 'needs-web-passkey-sync', 'ready', 'wallet-lookup-failed'])(
  'opens the linked profile without touching wallet state (%s)', async (status) => {
    jest.mocked(resolveEvmWalletForIdentity).mockResolvedValue({ status, address } as any);
    await expect(provisionAndSignIn('uid', deps)).resolves.toEqual({ kind: 'signed-in' });
    expect(deps.signInWithSupabaseSession).toHaveBeenCalledWith('token', 8453, undefined, 'uid', { allowLocked: true });
    expect(resolveEvmWalletForIdentity).not.toHaveBeenCalled();
    expect(fetchWalletReliably).not.toHaveBeenCalled();
    expect(releaseWalletKeyForSignIn).not.toHaveBeenCalled();
    expect(deps.completeLocalSignIn).not.toHaveBeenCalled();
  },
);
it('does not unlock or sign after a failed exchange', async () => {
  jest.mocked(deps.signInWithSupabaseSession).mockResolvedValue('failed');
  expect((await provisionAndSignIn('uid', deps)).kind).toBe('error');
  expect(resolveEvmWalletForIdentity).not.toHaveBeenCalled();
  expect(releaseWalletKeyForSignIn).not.toHaveBeenCalled();
  expect(deps.completeLocalSignIn).not.toHaveBeenCalled();
});
it.each([
  ['needs-unlock', { mode: 'unlock', supabaseUserId: 'uid', address, payload: { v: 1 } }],
  ['needs-biometric-unlock', { mode: 'biometric-unlock', supabaseUserId: 'uid', address, payload: { v: 1 } }],
  ['needs-web-passkey-sync', { mode: 'web-passkey-sync', supabaseUserId: 'uid', address }],
])('resumes an unfinished sign-up through the wallet unlock (%s)', async (status, request) => {
  jest.mocked(resolveEvmWalletForIdentity).mockResolvedValue({ status, address, payload: { v: 1 } } as any);
  jest.mocked(deps.signInWithSupabaseSession).mockResolvedValue('not-linked');
  await expect(provisionAndSignIn('uid', deps)).resolves.toEqual({ kind: 'wallet-setup', request });
  expect(releaseWalletKeyForSignIn).not.toHaveBeenCalled();
  expect(deps.completeLocalSignIn).not.toHaveBeenCalled();
});
it('finishes an unfinished sign-up with the wallet already on this device', async () => {
  jest.mocked(resolveEvmWalletForIdentity).mockResolvedValue({ status: 'ready', address });
  jest.mocked(deps.signInWithSupabaseSession).mockResolvedValue('not-linked');
  jest.mocked(releaseWalletKeyForSignIn).mockResolvedValue('0xkey');
  jest.mocked(deps.getSupabaseAuthMeta).mockResolvedValue({ verifier: 'supabase' });
  await expect(provisionAndSignIn('uid', deps)).resolves.toEqual({ kind: 'signed-in' });
  expect(deps.completeLocalSignIn).toHaveBeenCalledWith(address, '0xkey', { verifier: 'supabase' }, undefined);
});
it('asks again when the device key is not released', async () => {
  jest.mocked(resolveEvmWalletForIdentity).mockResolvedValue({ status: 'ready', address });
  jest.mocked(deps.signInWithSupabaseSession).mockResolvedValue('not-linked');
  jest.mocked(releaseWalletKeyForSignIn).mockResolvedValue(null);
  expect((await provisionAndSignIn('uid', deps)).kind).toBe('error');
  expect(deps.completeLocalSignIn).not.toHaveBeenCalled();
});
it('does not sign when the wallet lookup failed', async () => {
  jest.mocked(resolveEvmWalletForIdentity).mockResolvedValue({ status: 'wallet-lookup-failed' } as any);
  jest.mocked(deps.signInWithSupabaseSession).mockResolvedValue('not-linked');
  expect((await provisionAndSignIn('uid', deps)).kind).toBe('error');
  expect(releaseWalletKeyForSignIn).not.toHaveBeenCalled();
});
it('does not authenticate or provision without an identity token', async () => {
  jest.mocked(deps.getSupabaseAccessToken).mockResolvedValue(null);
  expect((await provisionAndSignIn('uid', deps)).kind).toBe('error');
  expect(deps.signInWithSupabaseSession).not.toHaveBeenCalled();
  expect(resolveEvmWalletForIdentity).not.toHaveBeenCalled();
});

it('preserves the incoming Supabase session when replacing another cached account', async () => {
  jest.mocked(getStoredSupabaseUserId).mockResolvedValueOnce('outgoing-uid');
  jest.mocked(getAuthToken).mockResolvedValueOnce('outgoing-token');
  await expect(provisionAndSignIn('uid', deps)).resolves.toEqual({ kind: 'signed-in' });
  expect(stageIncomingIdentity).toHaveBeenCalledWith('uid');
  expect(deps.signInWithSupabaseSession).toHaveBeenCalled();
});

it('resumes a locked replacement after profile login refuses the new wallet', async () => {
  jest.mocked(deps.signInWithSupabaseSession).mockResolvedValue('failed');
  jest.mocked(fetchWalletReliably).mockResolvedValue({ wallet: { ethAddress: address, payload: null }, failed: false });
  jest.mocked(getPendingWalletReplacement).mockResolvedValue({ oldAddress: '0xold' });
  jest.mocked(resolveEvmWalletForIdentity).mockResolvedValue({ status: 'needs-unlock', address, payload: { v: 1 } } as any);
  await expect(provisionAndSignIn('uid', deps)).resolves.toMatchObject({
    kind: 'wallet-setup', request: { mode: 'unlock', address },
  });
  expect(releaseWalletKeyForSignIn).not.toHaveBeenCalled();
});

it('rotates a resumed replacement before authenticating and completing its archive', async () => {
  jest.mocked(deps.signInWithSupabaseSession).mockResolvedValue('failed');
  jest.mocked(fetchWalletReliably).mockResolvedValue({ wallet: { ethAddress: address, payload: null }, failed: false });
  jest.mocked(getPendingWalletReplacement).mockResolvedValue({ oldAddress: '0xold' });
  jest.mocked(resolveEvmWalletForIdentity).mockResolvedValue({ status: 'ready', address });
  jest.mocked(releaseWalletKeyForSignIn).mockResolvedValue('key');
  jest.mocked(deps.completeLocalSignIn).mockImplementation(async (_address, _key, _meta, opts) => {
    expect(noteReplacementFinished).not.toHaveBeenCalled();
    await opts?.beforeSignIn?.('0xsafe', 8453);
  });
  await expect(provisionAndSignIn('uid', deps)).resolves.toEqual({ kind: 'signed-in' });
  expect(AuthService.rotateWalletForReplacement).toHaveBeenCalledWith('0xsafe', 8453);
  expect(noteReplacementFinished).toHaveBeenCalledWith(address);
});

it('keeps the replacement pending when profile rotation fails', async () => {
  jest.mocked(deps.signInWithSupabaseSession).mockResolvedValue('failed');
  jest.mocked(fetchWalletReliably).mockResolvedValue({ wallet: { ethAddress: address, payload: null }, failed: false });
  jest.mocked(getPendingWalletReplacement).mockResolvedValue({ oldAddress: '0xold' });
  jest.mocked(resolveEvmWalletForIdentity).mockResolvedValue({ status: 'ready', address });
  jest.mocked(releaseWalletKeyForSignIn).mockResolvedValue('key');
  jest.mocked(deps.completeLocalSignIn).mockRejectedValue(new Error('rotation failed'));
  await expect(provisionAndSignIn('uid', deps)).resolves.toEqual({ kind: 'error', message: 'rotation failed' });
  expect(noteReplacementFinished).not.toHaveBeenCalled();
});

it('signs a brand-new account straight in with a wallet kept on this device', async () => {
  jest.mocked(resolveEvmWalletForIdentity).mockResolvedValue({ status: 'needs-create-password' } as any);
  jest.mocked(deps.signInWithSupabaseSession).mockResolvedValue('not-linked');
  jest.mocked(createAndSaveEvmWalletForIdentity).mockResolvedValue({ address, privateKey: '0xnew', secret: 'words' });
  jest.mocked(deps.getSupabaseAuthMeta).mockResolvedValue({ verifier: 'supabase' });
  await expect(provisionAndSignIn('uid', deps)).resolves.toEqual({ kind: 'signed-in' });
  expect(createAndSaveEvmWalletForIdentity).toHaveBeenCalledWith('uid', { kind: 'biometric' });
  expect(markWalletSecureOffer).toHaveBeenCalledWith('uid', address);
  expect(deps.completeLocalSignIn).toHaveBeenCalledWith(address, '0xnew', { verifier: 'supabase' });
});

// An email that an old account was once registered under used to stop here on
// a recovery sheet for that account. A login the server has not linked, with
// no wallet row of its own, is a new account: nothing is looked up by email,
// and no sheet stands between the code and the app.
it('never asks about an older account before making the new one', async () => {
  jest.mocked(resolveEvmWalletForIdentity).mockResolvedValue({ status: 'needs-create-password' } as any);
  jest.mocked(deps.signInWithSupabaseSession).mockResolvedValue('not-linked');
  jest.mocked(createAndSaveEvmWalletForIdentity).mockResolvedValue({ address, privateKey: '0xnew', secret: 'words' });
  const outcome = await provisionAndSignIn('uid', deps);
  expect(outcome).toEqual({ kind: 'signed-in' });
  expect(mockInvokeFunction).not.toHaveBeenCalled();
  expect(fetchWalletReliably).toHaveBeenCalledWith('uid');
  expect(createAndSaveEvmWalletForIdentity).toHaveBeenCalledTimes(1);
  expect(deps.completeLocalSignIn).toHaveBeenCalledTimes(1);
  expect(jest.mocked(deps.completeLocalSignIn).mock.calls[0][0]).toBe(address);
});

it('does not make a new wallet over a row that appeared or could not be read', async () => {
  jest.mocked(resolveEvmWalletForIdentity).mockResolvedValue({ status: 'needs-create-password' } as any);
  jest.mocked(deps.signInWithSupabaseSession).mockResolvedValue('not-linked');
  for (const lookup of [
    { wallet: { ethAddress: address, payload: null }, failed: false },
    { wallet: null, failed: true },
  ]) {
    jest.mocked(fetchWalletReliably).mockResolvedValueOnce(lookup as any);
    expect((await provisionAndSignIn('uid', deps)).kind).toBe('error');
  }
  expect(createAndSaveEvmWalletForIdentity).not.toHaveBeenCalled();
  expect(deps.completeLocalSignIn).not.toHaveBeenCalled();
});
