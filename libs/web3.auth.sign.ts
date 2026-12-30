import { getSigningProvider } from "./provider.registry";
import { fetchWalletChallenge, type WalletProofPurpose } from './wallet-challenge';
import { prepareWalletRelay, waitForWalletSignature, whenAppActive } from './wallet-relay';
import { utils } from 'ethers';

export interface StoredSignatureMeta {
  address: string;
  signature: string;
  timestamp: number; // epoch seconds
  challengeId?: string;
}

/**
 * The session's own wallet when nothing has been opened yet. It is kept out of
 * the registry until it signs once, so a network change right after opening the
 * app found no wallet at all and failed. It asks for the unlock by itself.
 */
async function sessionWallet(address: string): Promise<any | null> {
  try {
    // Loaded when needed: the adapter's own imports lead back here.
    const { createAuthAdapter } = require('../services/auth/authAdapter') as typeof import('../services/auth/authAdapter');
    const wallet = await createAuthAdapter().getProvider();
    const accounts = await wallet?.request?.({ method: 'eth_accounts' });
    return String(accounts?.[0] ?? '').toLowerCase() === address.toLowerCase() ? wallet : null;
  } catch {
    return null;
  }
}

export async function getOrCreateAuthSignature(
  address: string,
  provider?: any,
  chainId: number = 8453,
  purpose: WalletProofPurpose = 'login-mobile',
): Promise<StoredSignatureMeta> {
  // Never reuse persisted signatures: each login and recovery operation has
  // its own server-issued nonce. Wallet key storage is unchanged.
  const { timestamp, message, challengeId } = await fetchWalletChallenge(address, chainId, purpose);
  const encodedMessage = utils.hexlify(utils.toUtf8Bytes(message));
  // Prefer an injected EIP-1193 provider if available
  const injected = provider || getSigningProvider() || await sessionWallet(address);
  if (!injected || typeof injected.request !== "function") {
    throw new Error("No signing provider available");
  }

  let signature: string;
  await whenAppActive();
  await prepareWalletRelay(injected);
  try {
    try {
      signature = await waitForWalletSignature<string>(() => injected.request({
        method: "personal_sign",
        params: [encodedMessage, address],
      }), injected);
    } catch (error: any) {
      // Changing parameter order only fixes an invalid-params response. A
      // cancellation or broken WalletConnect transport must not prompt twice.
      if (error?.code !== -32602 && !/invalid params|invalid parameters/i.test(error?.message ?? '')) throw error;
      signature = await waitForWalletSignature<string>(() => injected.request({
        method: "personal_sign",
        params: [address, encodedMessage],
      }), injected);
    }
  } catch (e: any) {
    throw new Error(e?.message || "Signing message failed");
  }

  // Basic sanity: ensure a signature string was returned.
  // All real validation is done server-side via ecrecover.
  if (!signature || typeof signature !== "string" || signature.length < 10) {
    throw new Error("Invalid signature produced");
  }

  return { address, signature, timestamp, challengeId };
}

export function buildAuthRequestPayload(
  address: string,
  meta: StoredSignatureMeta
) {
  return {
    address: address.toLowerCase(),
    sig: meta.signature,
    timestamp: meta.timestamp,
    isMobile: true,
    ...(meta.challengeId ? { challengeId: meta.challengeId } : {}),
  };
}
