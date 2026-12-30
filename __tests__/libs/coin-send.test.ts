const mockRpc = jest.fn();
jest.mock('../../config/solana.constants', () => ({ isSolanaChain: (id: number) => id === 101 }));
jest.mock('../../libs/wallet-tokens', () => ({
  walletRpc: (...args: unknown[]) => mockRpc(...args),
  WALLET_CHAINS: [{ id: 8453, symbol: 'ETH' }, { id: 5042, symbol: 'USDC' }, { id: 101, symbol: 'SOL' }],
}));
import { amountUnits, heldUnits, maxSendable, networkFeeCovered, networkFeeSymbol, recipientProblem } from '../../libs/coin-send';
import type { WalletToken } from '../../libs/wallet-tokens';

const ME = '0x1111111111111111111111111111111111111111';
const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const coin = (over: Partial<WalletToken> = {}): WalletToken => ({ address: USDC, symbol: 'USDC', name: '', decimals: 6, balance: '1.5', chainId: 8453, ...over });
const native = (chainId: number, balance: string, decimals = 18) => coin({ address: '0x0', isNative: true, chainId, balance, decimals });

it('refuses the addresses that lose money', () => {
  expect(recipientProblem('0x2222222222222222222222222222222222222222', coin(), ME)).toBeNull();
  expect(recipientProblem('0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02914', coin(), ME)).toBe('invalid');
  expect(recipientProblem(`0x${'0'.repeat(40)}`, coin(), ME)).toBe('invalid');
  expect(recipientProblem(ME, coin(), ME)).toBe('self');
  expect(recipientProblem(USDC, coin(), ME)).toBe('coin');
  expect(recipientProblem(ME, native(101, '1', 9), null)).toBe('invalid');
});

it('sends everything when the fee is on us and keeps the fee back when it is not', async () => {
  mockRpc.mockResolvedValue('0x3b9aca00');
  expect(amountUnits('0', 6)).toBeNull();
  expect(heldUnits(coin({ balance: null }))).toBe(0n);
  expect([networkFeeCovered(8453, true), networkFeeCovered(8453, false), networkFeeCovered(5042, true), networkFeeCovered(1, true), networkFeeCovered(101, true)]).toEqual([true, false, false, false, false]);
  expect(await maxSendable(coin(), false)).toBe('1.5');
  expect(await maxSendable(native(8453, '1'), true)).toBe('1');
  expect(await maxSendable(native(8453, '1'), false)).toBe('0.999937');
  expect(await maxSendable(native(5042, '1'), true)).toBe('0.9991');
  expect(await maxSendable(native(101, '0.000005', 9), true)).toBe('0');
  expect(networkFeeSymbol(5042)).toBe('USDC');
});
