import { getOrCreateAuthSignature } from '../../libs/web3.auth.sign';
import { utils, Wallet } from 'ethers';
import { fetchWalletChallenge } from '../../libs/wallet-challenge';
jest.unmock('../../libs/web3.auth.sign');
jest.mock('../../libs/auth.utils', () => ({ getAuthUser: jest.fn().mockResolvedValue(null), setAuthUser: jest.fn() }));
jest.mock('../../libs/provider.registry', () => ({ getSigningProvider: jest.fn() }));
jest.mock('../../libs/wallet-challenge', () => ({
  fetchWalletChallenge: jest.fn(async (address: string, chainId: number, purpose: string) => ({
    address: address.toLowerCase(), chainId, purpose,
    challengeId: 'a'.repeat(64), timestamp: 1_800_000_000,
    message: 'Address: ' + address.toLowerCase() + '\nPurpose: ' + purpose,
  })),
}));

const mockGetProvider = jest.fn();
jest.mock('../../services/auth/authAdapter', () => ({ createAuthAdapter: () => ({ getProvider: mockGetProvider }) }));

describe('signing before the wallet was opened', () => {
  const address = '0x1111111111111111111111111111111111111111';
  const wallet = (account: string) => ({ request: jest.fn(async ({ method }: { method: string }) => (method === 'eth_accounts' ? [account] : '0xvalidsignature')) });
  it("asks the session's own wallet, as after a network change on a fresh start", async () => {
    mockGetProvider.mockResolvedValue(wallet(address));
    await expect(getOrCreateAuthSignature(address)).resolves.toMatchObject({ signature: '0xvalidsignature' });
  });
  it('never signs with a wallet of another account', async () => {
    mockGetProvider.mockResolvedValue(wallet('0x2222222222222222222222222222222222222222'));
    await expect(getOrCreateAuthSignature(address)).rejects.toThrow('No signing provider available');
  });
});

describe('external wallet signing recovery', () => {
  afterEach(() => jest.useRealTimers());
  const address = '0x1111111111111111111111111111111111111111';
  it('requests a new server challenge for every signing operation, including rotation', async () => {
    const getChallenge = fetchWalletChallenge as jest.Mock;
    getChallenge.mockClear();
    const request = jest.fn().mockResolvedValue('0xvalidsignature');
    await getOrCreateAuthSignature(address, { request });
    await getOrCreateAuthSignature(address, { request }, 8453, 'rotate-wallet');
    expect(getChallenge.mock.calls).toEqual([
      [address, 8453, 'login-mobile'], [address, 8453, 'rotate-wallet'],
    ]);
    expect(request).toHaveBeenCalledTimes(2);
  });
  it('does not ask again after cancellation or a broken connection', async () => {
    for (const error of [{ code: 4001, message: 'User rejected' }, new TypeError('Network request failed')]) {
      const request = jest.fn().mockRejectedValue(error);
      await expect(getOrCreateAuthSignature(address, { request })).rejects.toThrow(error.message);
      expect(request).toHaveBeenCalledTimes(1);
    }
  });
  it('uses reversed parameters only when the provider refuses their order', async () => {
    const request = jest.fn().mockRejectedValueOnce({ code: -32602, message: 'Invalid params' }).mockResolvedValueOnce('0xvalidsignature');
    await expect(getOrCreateAuthSignature(address, { request })).resolves.toMatchObject({ signature: '0xvalidsignature' });
    expect(request.mock.calls[1][0].params[0]).toBe(address);
  });
  it('reconnects before sending a signature and keeps a failed publish to one request', async () => {
    const events: string[] = [];
    const restartTransport = jest.fn(async () => { events.push('ready'); });
    const request = jest.fn(async () => { events.push('sign'); throw new Error('Failed to publish payload'); });
    await expect(getOrCreateAuthSignature(address, {
      request, signer: { client: { core: { relayer: { connected: true, restartTransport } } } },
    })).rejects.toThrow('Failed to publish payload');
    expect(events).toEqual(['ready', 'sign']);
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('encodes personal_sign data while preserving the signed login text', async () => {
    const wallet = Wallet.createRandom();
    let text = '';
    const request = jest.fn(async ({ params }) => {
      expect(params[0]).toMatch(/^0x[0-9a-f]+$/);
      text = utils.toUtf8String(params[0]);
      return wallet.signMessage(utils.arrayify(params[0]));
    });
    const result = await getOrCreateAuthSignature(wallet.address, { request });
    expect(text).toContain(`Address: ${wallet.address.toLowerCase()}`);
    expect(utils.verifyMessage(text, result.signature)).toBe(wallet.address);
  });
  it('releases a wallet that never answers and ignores a late signature', async () => {
    jest.useFakeTimers();
    let finish!: (value: string) => void;
    const request = jest.fn(() => new Promise<string>(resolve => { finish = resolve; }));
    const pending = getOrCreateAuthSignature(address, { request });
    const check = expect(pending).rejects.toThrow('Wallet signature timed out');
    await jest.advanceTimersByTimeAsync(120_000);
    await check;
    finish('0xvalidsignature');
    await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });
});
