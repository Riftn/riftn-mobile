/**
 * Talking to an outside wallet WITHOUT signing in as it.
 *
 * The app's own wallet connection (AppKit) belongs to the session: connecting
 * there signs the person in as that wallet. So the outside wallet gets a
 * WalletConnect session of its own, stored under its own name.
 * Twin of web's src/lib/wallet/cold-wallet.ts.
 */
import { Linking } from 'react-native';
import { ethers } from 'ethers';
import { Buffer } from 'buffer';
import { keepRelayAwake, prepareWalletRelay, waitForWalletSignature, whenAppActive } from './wallet-relay';
import { readWalletTokens, walletRpc, type WalletToken } from './wallet-tokens';

const BASE_CHAIN_ID = 8453;
const BASE_HEX = '0x2105';
/** With no link after this long the pairing service can't be reached. */
const PAIR_LINK_MS = 40_000;
/** Hardware wallets take a while to read a message out and sign it. */
const SIGN_MS = 5 * 60_000;

export interface OutsideProvider {
  request: (args: { method: string; params?: unknown[] }) => Promise<any>;
}

const toHex = (text: string) => `0x${Buffer.from(text, 'utf8').toString('hex')}`;

let session: any = null;

/** Bring the linked wallet app forward: requests wait inside it. */
export function openOutsideWallet(): boolean {
  const redirect = session?.session?.peer?.metadata?.redirect;
  const link = redirect?.native || redirect?.universal;
  if (link) void Linking.openURL(link).catch(() => {});
  return !!link;
}

/** `onLink` gets the pairing link: to open in a wallet app, or show as a QR code. */
export async function connectOutsideWallet(onLink: (uri: string) => void): Promise<OutsideProvider> {
  const [{ default: EthereumProvider }, { projectId, metadata }] = await Promise.all([
    import('@walletconnect/ethereum-provider'), import('../config/reown.runtime'),
  ]);
  await forgetOutsideWallet();
  const mine: any = await EthereumProvider.init({
    projectId: projectId as string,
    optionalChains: [BASE_CHAIN_ID, 1],
    showQrModal: false,
    customStoragePrefix: 'riftn-cold',
    metadata,
  } as any);
  session = mine;
  let stuck: ReturnType<typeof setTimeout> | undefined;
  const noLink = new Promise<never>((_, reject) => { stuck = setTimeout(() => reject(new Error('no-link')), PAIR_LINK_MS); });
  const linked = new Promise<void>(resolve => mine.on('display_uri', (uri: string) => { clearTimeout(stuck); onLink(uri); resolve(); }));
  const paired = mine.connect();
  const sleep = keepRelayAwake(mine);
  try {
    await Promise.race([linked, paired, noLink]).finally(() => clearTimeout(stuck));
    await paired;
  } finally { sleep(); }
  return {
    request: async args => {
      if (!/^(personal_sign|eth_sendTransaction)$/.test(args.method)) return mine.request(args);
      await whenAppActive();
      await prepareWalletRelay(mine);
      // Leave for the wallet only once the request is on its way to it.
      mine.signer?.client?.once?.('session_request_sent', openOutsideWallet);
      if (args.method === 'personal_sign') return waitForWalletSignature(() => mine.request(args), mine, SIGN_MS);
      // A payment never times out here: it may still go through.
      const sleep = keepRelayAwake(mine);
      return mine.request(args).finally(sleep);
    },
  };
}

export async function forgetOutsideWallet(): Promise<void> {
  const old = session;
  session = null;
  await old?.disconnect?.()?.catch?.(() => {});
}

export async function outsideAddress(provider: OutsideProvider): Promise<string> {
  const accounts = await provider.request({ method: 'eth_accounts' }) as string[];
  if (!accounts?.[0]) throw new Error('no-account');
  return accounts[0].toLowerCase();
}

export const signOutside = (provider: OutsideProvider, address: string, message: string): Promise<string> =>
  provider.request({ method: 'personal_sign', params: [toHex(message), address] });

/** Sign with the account's own wallet, whichever kind it is. */
export async function signAsAccount(message: string, address: string, session?: OutsideProvider | null): Promise<string> {
  const { getSigningProvider } = await import('./provider.registry');
  const provider = getSigningProvider() || session;
  if (!provider) throw new Error('no-account');
  return provider.request({ method: 'personal_sign', params: [toHex(message), address] });
}

/** paused() on a token that can be switched off; anything without it can move. */
export async function coinPaused(token: string): Promise<boolean> {
  try {
    return BigInt(await walletRpc(BASE_CHAIN_ID, 'eth_call', [{ to: token, data: '0x5c975abb' }, 'latest'])) === 1n;
  } catch { return false; }
}

export interface ColdCoin extends WalletToken { paused: boolean }

/** What a wallet holds on Base: ETH and our own token always, the rest when there is some. */
export async function readBaseCoins(address: string): Promise<ColdCoin[]> {
  const shown = (await readWalletTokens(address, BASE_CHAIN_ID))
    .filter(coin => coin.isNative || coin.symbol === 'DHB' || Number(coin.balance) > 0)
    .sort((a, b) => Number(!!b.isNative) - Number(!!a.isNative));
  return Promise.all(shown.map(async coin => ({
    ...coin, paused: !coin.isNative && coin.symbol === 'DHB' ? await coinPaused(coin.address) : false,
  })));
}

const erc20 = new ethers.utils.Interface(['function transfer(address to, uint256 amount) returns (bool)']);

/** Move coins from the outside wallet. It asks its owner, and pays its own network fee. */
export async function sendFromOutside(provider: OutsideProvider, from: string, to: string, coin: WalletToken, amount: string): Promise<string> {
  if (Number(await provider.request({ method: 'eth_chainId' })) !== BASE_CHAIN_ID) {
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: BASE_HEX }] });
    if (Number(await provider.request({ method: 'eth_chainId' })) !== BASE_CHAIN_ID) throw new Error('wrong-network');
  }
  const units = ethers.utils.parseUnits(amount, coin.decimals);
  const tx = coin.isNative
    ? { from, to, value: ethers.utils.hexValue(units) }
    : { from, to: coin.address, data: erc20.encodeFunctionData('transfer', [to, units]) };
  return provider.request({ method: 'eth_sendTransaction', params: [{ ...tx, chainId: BASE_HEX }] });
}
