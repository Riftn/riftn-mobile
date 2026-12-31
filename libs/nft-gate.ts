/**
 * Holders-only posts and lives (same contract as web src/lib/nft-gate.ts)
 * =======================================================================
 * A post or live can be locked to the holders of ONE Riftn NFT (the whole
 * post NFT or some of its fractions). The server reads balanceOf on-chain at
 * every view, so selling or sending the NFT takes access away.
 *
 * streamInfo carries lockContentNftTokenId + the NFT's chain and collection,
 * and lockContentTokenSymbol "NFT #<id>", which is how readers on every
 * client tell an NFT lock from a coin lock.
 */
import { useSyncExternalStore } from "react";
import { ethers } from "ethers";
import { STREAM_COLLECTION_CONTRACT_ADDRESSES } from "../config/web3.constants";

const LABEL = /^NFT #(\d{1,20})$/;

export const nftGateLabel = (tokenId: string | number) => `NFT #${tokenId}`;

/** The NFT id a post is locked to, or null for a coin lock. */
export function nftGateIdOf(info: any): string | null {
  const raw = info?.lockContentNftTokenId;
  if (raw != null && /^\d{1,20}$/.test(String(raw).trim())) return String(raw).trim();
  const m = LABEL.exec(String(info?.lockContentTokenSymbol ?? "").trim());
  return m ? m[1] : null;
}

/** Reads a post number out of "9679", "#9679", riftn.com/app/post/9679(-slug), ?post=9679. */
export function parseNftGateInput(input: string): string | null {
  const text = String(input ?? "").trim();
  if (!text) return null;
  const bare = /^#?(\d{1,20})$/.exec(text);
  if (bare) return bare[1];
  const path = /\/post\/(\d{1,20})(?:[-/?#]|$)/.exec(text);
  if (path) return path[1];
  const query = /[?&](?:post|tokenId|id)=(\d{1,20})(?:&|$)/.exec(text);
  return query ? query[1] : null;
}

/** Copies needed, as a whole number of at least 1. */
export function nftGateCopies(amount: unknown): number {
  const n = Math.ceil(Number(amount));
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

/** The collection a Riftn post NFT lives on, for its chain. */
export function nftGateCollection(chainId: number, contractAddress?: string | null): string | null {
  if (contractAddress && /^0x[0-9a-fA-F]{40}$/.test(contractAddress)) return contractAddress;
  const known = (STREAM_COLLECTION_CONTRACT_ADDRESSES as Record<number, string | undefined>)[chainId];
  return known && /^0x[0-9a-fA-F]{40}$/.test(known) ? known : null;
}

// Unlocks the viewer proved on this device (Verify & Unlock read the chain).
// Only hides the lock card; the server still decides what it serves.
const proven = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;
const key = (wallet: string, postTokenId: string | number) => `${wallet.toLowerCase()}:${postTokenId}`;

export function markNftGateUnlocked(wallet: string, postTokenId: string | number) {
  proven.add(key(wallet, postTokenId));
  version += 1;
  listeners.forEach((l) => l());
}

export function isNftGateUnlocked(wallet: string | undefined | null, postTokenId: string | number | undefined | null) {
  return !!wallet && postTokenId != null && proven.has(key(wallet, postTokenId));
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
/** Re-renders when a gate is proven, so cards drop the lock straight away. */
export const useNftGateVersion = () => useSyncExternalStore(subscribe, () => version, () => version);

/** Copies of the NFT the wallet holds, or null if the chain can't be read. */
export async function readNftGateBalance(
  provider: ethers.providers.Provider,
  contract: string,
  wallet: string,
  nftId: string,
): Promise<number | null> {
  try {
    const nft = new ethers.Contract(contract, ["function balanceOf(address account, uint256 id) view returns (uint256)"], provider);
    const held: ethers.BigNumber = await nft.balanceOf(wallet, nftId);
    return held.gt(1_000_000_000) ? 1_000_000_000 : held.toNumber();
  } catch {
    return null;
  }
}
