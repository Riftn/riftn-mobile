const mockRpc = jest.fn();
const mockGetSession = jest.fn();
const mockPending = jest.fn();
const mockArchive: any = new Proxy({}, { get: (_t, key) => (key === 'maybeSingle' ? mockPending : () => mockArchive) });
jest.mock('../../services/supabase', () => ({ supabase: {
  auth: { getSession: (...args: unknown[]) => mockGetSession(...args) },
  rpc: (...args: unknown[]) => mockRpc(...args),
  from: () => mockArchive,
} }));
import { predictSafeAddress } from '../../libs/wallet-core/predict-safe-address';
import { replaceStoredWallet, replacementStillPending } from '../../libs/wallet-core/replacement';

const oldAddress = '0x1111111111111111111111111111111111111111';
const newAddress = '0x2222222222222222222222222222222222222222';
const payload = { ciphertext: 'new-cipher', salt: 'salt', iv: 'iv', iterations: 0 };
beforeEach(() => {
  jest.clearAllMocks();
  mockGetSession.mockResolvedValue({ data: { session: { user: { id: 'user' } } }, error: null });
  mockRpc.mockResolvedValue({ data: { eth_address: newAddress }, error: null });
});
it('refuses a stale identity before calling the replacement RPC', async () => {
  await expect(replaceStoredWallet('other-user', oldAddress, newAddress, payload)).rejects.toThrow('Sign in again');
  expect(mockRpc).not.toHaveBeenCalled();
});
it('surfaces a failed archive instead of falling back to an overwrite', async () => {
  mockRpc.mockResolvedValue({ data: null, error: { message: 'Your wallet changed' } });
  await expect(replaceStoredWallet('user', oldAddress, newAddress, payload)).rejects.toThrow('Your wallet changed');
  expect(mockRpc).toHaveBeenCalledTimes(1);
});
it('refuses a response naming another wallet', async () => {
  mockRpc.mockResolvedValue({ data: { eth_address: oldAddress }, error: null });
  await expect(replaceStoredWallet('user', oldAddress, newAddress, payload)).rejects.toThrow('not confirmed');
});
it('sends only encrypted seed material and the expected outgoing address', async () => {
  await replaceStoredWallet('user', oldAddress, newAddress, payload);
  expect(mockRpc).toHaveBeenCalledWith('replace_user_wallet', {
    p_expected_address: oldAddress, p_new_address: newAddress, p_encrypted_seed: 'new-cipher',
    p_salt: 'salt', p_iv: 'iv', p_kdf_iterations: 0,
  });
});

describe('a replacement whose app closed before it was noted as done', () => {
  it('is settled, not re-run, once the session is on the new wallet', async () => {
    mockPending.mockResolvedValue({ data: { eth_address: oldAddress }, error: null });
    const safe = (await predictSafeAddress(newAddress))!;
    expect(await replacementStillPending('user', newAddress, safe.toUpperCase().replace('0X', '0x'))).toBe(false);
    expect(mockRpc).toHaveBeenCalledWith('complete_wallet_replacement', { p_new_address: newAddress });
  });
  it('stays pending while the session is on the old wallet or unknown', async () => {
    mockPending.mockResolvedValue({ data: { eth_address: oldAddress }, error: null });
    expect(await replacementStillPending('user', newAddress, oldAddress)).toBe(true);
    expect(await replacementStillPending('user', newAddress, null)).toBe(true);
    expect(mockRpc).not.toHaveBeenCalled();
  });
  it('does not block the wallet when the note itself fails', async () => {
    mockPending.mockResolvedValue({ data: { eth_address: oldAddress }, error: null });
    mockRpc.mockResolvedValue({ data: null, error: { message: 'offline' } });
    expect(await replacementStillPending('user', newAddress, await predictSafeAddress(newAddress))).toBe(false);
  });
});
