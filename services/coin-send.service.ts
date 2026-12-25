import { Connection, SendTransactionError } from '@solana/web3.js';
import { ethers } from 'ethers';
import { ChainId } from '../config/constants';
import { getSolanaRpcUrl, isSolanaChain } from '../config/solana.constants';
import { writeBatchAA, writeContractAA } from '../libs/aa.write';
import { buildSolanaSend, solanaSendLanded } from '../libs/solana-send';
import { getLocalAccount, getLocalAccountDetails } from '../libs/wallets.local';
import { setupAAProvider } from '../libs/wallet-core/smart-account';
import type { WalletToken } from '../libs/wallet-tokens';
import { translateCopy } from '../i18n/copy';
import { getSolanaKeypair } from './solana.service';

/** true = landed, false = failed, null = still unknown. */
export interface CoinSendResult { hash: string; landed: Promise<boolean | null> }

export interface CoinSendInput {
  coin: WalletToken;
  /** The address the balance was read at. Nothing is ever sent from another one. */
  from: string;
  to: string;
  units: bigint;
  /** Signing provider of a connected outside wallet, moved to `chainId`. */
  connectedSigner: (chainId: number, unlockMessage: string) => Promise<any>;
}

const transfer = new ethers.utils.Interface(['function transfer(address to, uint256 amount) returns (bool)']);

/** Whether this address is a wallet made in Riftn, whose key lives on this phone. */
export async function isBuiltInWallet(address: string): Promise<boolean> {
  return !!(await getLocalAccount(address).catch(() => null));
}

async function sendSolana({ coin, from, to, units }: CoinSendInput): Promise<CoinSendResult> {
  const keypair = await getSolanaKeypair();
  if (keypair.publicKey.toBase58() !== from) {
    throw new Error(translateCopy('wallet.solanaOtherWallet', { defaultValue: 'This balance is in a different Solana wallet. Connect that wallet to send it.' }));
  }
  const connection = new Connection(getSolanaRpcUrl(coin.chainId), 'confirmed');
  const { transaction } = await buildSolanaSend(connection, { from, to, mint: coin.isNative ? null : coin.address, units, decimals: coin.decimals });
  transaction.sign(keypair);
  const hash = ethers.utils.base58.encode(transaction.signature!);
  try {
    await connection.sendRawTransaction(transaction.serialize(), { preflightCommitment: 'confirmed' });
  } catch (error) {
    // Refused by the network: nothing moved. A dropped connection says nothing
    // either way, so that one is looked up instead of offered as a retry.
    if (error instanceof SendTransactionError) throw error;
  }
  return { hash, landed: solanaSendLanded(connection, hash) };
}

/** Send a held coin, the full amount, to one address. No Riftn fee anywhere. */
export async function sendCoin(input: CoinSendInput): Promise<CoinSendResult> {
  const { coin, from, to, units } = input;
  if (isSolanaChain(coin.chainId)) return sendSolana(input);
  const amount = ethers.BigNumber.from(units.toString());

  if (await isBuiltInWallet(from)) {
    const notReady = translateCopy('wallet.notReady', { defaultValue: 'Your wallet is not ready. Unlock it and try again.' });
    const details = await getLocalAccountDetails(from);
    if (!details?.privateKey) throw new Error(notReady);
    // A signer for just this network, so the rest of the app stays where it is.
    const safe = await setupAAProvider(new ethers.Wallet(details.privateKey).address, details.privateKey, coin.chainId);
    const [holder] = ((await safe?.request({ method: 'eth_accounts' })) as string[] | undefined) ?? [];
    if (safe && holder?.toLowerCase() === from.toLowerCase()) {
      const call = coin.isNative
        ? { to, data: '0x' as const, value: amount }
        : { to: coin.address, data: transfer.encodeFunctionData('transfer', [to, amount]) as `0x${string}` };
      // On Arc the wallet pays its own gas in USDC; everywhere else it is on us.
      const { hash } = await writeBatchAA(safe, [call], { context: 'send', sponsored: coin.chainId !== ChainId.ARC_MAINNET });
      return { hash, landed: Promise.resolve(true) };
    }
    // An imported key holds coins at its plain address: the session signer has it.
  }

  const provider = await input.connectedSigner(coin.chainId, translateCopy('wallet.notReady', { defaultValue: 'Your wallet is not ready. Unlock it and try again.' }));
  const signer = new ethers.providers.Web3Provider(provider, 'any').getSigner();
  const holder = await signer.getAddress();
  if (holder.toLowerCase() !== from.toLowerCase()) {
    throw new Error(translateCopy('wallet.connectedWrongWallet', { defaultValue: 'Connected as {{connected}}. Switch to {{address}}.', connected: holder, address: from }));
  }
  if (Number(await provider.request({ method: 'eth_chainId' })) !== coin.chainId) {
    throw new Error(translateCopy('wallet.notReady', { defaultValue: 'Your wallet is not ready. Unlock it and try again.' }));
  }
  const sent = coin.isNative
    ? await signer.sendTransaction({ to, value: amount })
    : await writeContractAA(new ethers.Contract(coin.address, transfer, signer), 'transfer', [to, amount], { context: 'send' });
  return {
    hash: sent.hash ?? '',
    landed: sent.wait(1).then(
      (receipt: any) => (receipt?.status == null ? null : Number(receipt.status) === 1),
      (error: any) => (error?.code === 'CALL_EXCEPTION' ? false : null),
    ),
  };
}
