/**
 * Signs a governance or DAO treasury vote with the voter's wallet, the same
 * way web does (src/lib/vote-signature.ts). Signing is free, and the server
 * refuses a vote without it.
 *
 * - Built-in wallet: opens the unlock sheet when it is locked, then signs as
 *   the account.
 * - Connected wallet (MetaMask and others): the wallet asks.
 */
import { personalSign } from './follow-graph';
import { getEoaSigningProvider, getSigningProvider, isExternalSigner } from './provider.registry';
import { prepareWalletForQueuedMint } from './wallet-signing-preflight';

export type VoteBoard = "governance" | "dao";

export interface SignedVote {
  board: VoteBoard;
  proposalId: string;
  /** 1 for, -1 against, 0 to take the vote back. */
  voteType: 1 | -1 | 0;
  /** The answer picked on a multiple choice proposal, 0-based. */
  optionIndex?: number | null;
  wallet: string;
  /** ISO time the voter signed. */
  signedAt: string;
}

/** Must match supabase/functions/_shared/vote-message.ts in the web repo byte for byte. */
export function voteMessage(vote: SignedVote): string {
  const choice = vote.voteType === 0
    ? "Take my vote back"
    : typeof vote.optionIndex === "number"
      ? `Answer ${vote.optionIndex + 1}`
      : vote.voteType === 1 ? "For" : "Against";
  return [
    vote.board === "dao" ? "Riftn DAO treasury vote" : "Riftn governance vote",
    "",
    `Proposal: ${vote.proposalId.toLowerCase()}`,
    `Vote: ${choice}`,
    `Wallet: ${vote.wallet.toLowerCase()}`,
    `Signed: ${vote.signedAt}`,
    "",
    "Signing is free and cannot move funds.",
  ].join("\n");
}

export async function signVote(vote: Omit<SignedVote, "signedAt">): Promise<{ signature: string; signedAt: string }> {
  const wallet = vote.wallet.toLowerCase();
  if (!isExternalSigner()) await prepareWalletForQueuedMint(getSigningProvider());
  const session = getSigningProvider();
  if (typeof session?.request !== "function") throw new Error("Connect your wallet to vote.");
  const signedAt = new Date().toISOString();
  const message = voteMessage({ ...vote, signedAt });
  if (isExternalSigner()) return { signature: await personalSign(session, message, wallet), signedAt };
  // The account is usually the smart account the key owns: sign as that.
  const accounts: string[] = (await session.request({ method: "eth_accounts" })) ?? [];
  if (accounts[0]?.toLowerCase() === wallet) return { signature: await personalSign(session, message, accounts[0]), signedAt };
  const eoa = getEoaSigningProvider() ?? session;
  const owner: string[] = (await eoa.request({ method: "eth_accounts" })) ?? [];
  return { signature: await personalSign(eoa, message, owner[0] ?? wallet), signedAt };
}
