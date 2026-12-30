/**
 * Rules for sending a coin the person already holds to anyone.
 *
 * Riftn takes nothing from these: the full amount goes to the other wallet in
 * one plain transfer. Only the network's own fee applies, and only where the
 * wallet pays it itself. Twin of src/lib/wallet/coin-send.ts on the web.
 */
import { ethers } from 'ethers';
import { isSolanaChain } from '../config/solana.constants';
import { paysOwnGas } from './own-gas';
import { walletRpc, WALLET_CHAINS, type WalletToken } from './wallet-tokens';

const ARC_CHAIN_ID = 5042;
const SOL_TRANSFER_FEE = 5000n;

export function amountUnits(amount: string, decimals: number): bigint | null {
  try {
    const units = BigInt(ethers.utils.parseUnits(amount, decimals).toString());
    return units > 0n ? units : null;
  } catch { return null; }
}

export function heldUnits(coin: WalletToken): bigint {
  return amountUnits(coin.balance ?? '0', coin.decimals) ?? 0n;
}

export type RecipientProblem = 'invalid' | 'self' | 'coin';

/** Why coins must not go to this address, or null when it is fine. */
export function recipientProblem(to: string, coin: Pick<WalletToken, 'chainId' | 'address'>, own: string | null | undefined): RecipientProblem | null {
  if (isSolanaChain(coin.chainId)) {
    // Shape only; the send itself checks that it is a wallet that can hold coins.
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(to)) return 'invalid';
    if (to === own) return 'self';
    return to === coin.address ? 'coin' : null;
  }
  // isAddress also checks the capital letters, which catches a mistyped one.
  if (!/^0x/i.test(to) || !ethers.utils.isAddress(to) || to.toLowerCase() === ethers.constants.AddressZero) return 'invalid';
  if (to.toLowerCase() === own?.toLowerCase()) return 'self';
  // The coin's own contract: the classic way to lose a balance for good.
  return to.toLowerCase() === coin.address.toLowerCase() ? 'coin' : null;
}

/** Whether Riftn's gas sponsor pays the network for this send. */
export function networkFeeCovered(chainId: number, builtInWallet: boolean): boolean {
  return builtInWallet && chainId !== ARC_CHAIN_ID && !paysOwnGas(chainId) && !isSolanaChain(chainId);
}

/** The coin a network charges its fee in. */
export function networkFeeSymbol(chainId: number): string {
  return WALLET_CHAINS.find(chain => chain.id === chainId)?.symbol ?? 'ETH';
}

/** Everything that can leave the wallet, keeping back the network fee when the coin itself pays it. */
export async function maxSendable(coin: WalletToken, builtInWallet: boolean): Promise<string> {
  let units = heldUnits(coin);
  if (coin.isNative && !networkFeeCovered(coin.chainId, builtInWallet)) {
    let fee = SOL_TRANSFER_FEE;
    if (!isSolanaChain(coin.chainId)) {
      const gasPrice = BigInt(await walletRpc(coin.chainId, 'eth_gasPrice', []));
      // A plain transfer is 21,000 gas. A smart account's own is far heavier,
      // and rollups add a data charge, so both keep a margin.
      fee = gasPrice * (builtInWallet ? 900_000n : 63_000n);
    }
    units = units > fee ? units - fee : 0n;
  }
  return ethers.utils.formatUnits(units.toString(), coin.decimals).replace(/\.0$/, '');
}
