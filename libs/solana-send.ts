/**
 * Plain SOL and SPL transfers, wallet to wallet.
 *
 * Nothing goes through Riftn's server and nothing is added on top: the only
 * instructions are the transfer itself and, when the other side has never held
 * the coin, the token account it needs to receive it. Kept in step with
 * src/lib/solana/send.ts on the web.
 */
import { Buffer } from 'buffer';
import * as web3 from '@solana/web3.js';
import type { Connection, PublicKey, Transaction } from '@solana/web3.js';

const ASSOCIATED_TOKEN_PROGRAM_ID = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';

/** Lamports a plain one-signature transfer costs. */
export const SOL_TRANSFER_FEE = 5000n;

export type SolanaSendProblem = 'badAddress' | 'insufficient' | 'needsSolForFee' | 'tooSmall';

/** A transfer that would fail or strand coins, caught before anything is signed. */
export class SolanaSendError extends Error {
  constructor(public problem: SolanaSendProblem) { super(problem); }
}

export interface SolanaSendInput {
  from: string;
  to: string;
  /** SPL mint, or null for SOL itself. */
  mint: string | null;
  units: bigint;
  decimals: number;
}

function littleEndian(amount: bigint): number[] {
  return Array.from({ length: 8 }, (_, i) => Number((amount >> BigInt(8 * i)) & 0xffn));
}

export async function buildSolanaSend(connection: Connection, input: SolanaSendInput): Promise<{ transaction: Transaction; lastValidBlockHeight: number }> {
  const from = new web3.PublicKey(input.from);
  let to: PublicKey;
  try { to = new web3.PublicKey(input.to); } catch { throw new SolanaSendError('badAddress'); }
  // Token accounts and mints also look like addresses, but nobody holds a key
  // for them: coins sent there are gone. Only wallets sit on the curve.
  if (!web3.PublicKey.isOnCurve(to.toBytes())) throw new SolanaSendError('badAddress');

  const transaction = new web3.Transaction();
  let cost = SOL_TRANSFER_FEE;
  const [solBalance, target, walletRent] = await Promise.all([
    connection.getBalance(from, 'confirmed').then(BigInt),
    connection.getAccountInfo(to, 'confirmed'),
    connection.getMinimumBalanceForRentExemption(0).then(BigInt),
  ]);
  // A mint can be on the curve too, and is owned by a token program.
  if (target && !target.owner.equals(web3.SystemProgram.programId)) throw new SolanaSendError('badAddress');

  if (input.mint === null) {
    if (input.units > solBalance) throw new SolanaSendError('insufficient');
    if (BigInt(target?.lamports ?? 0) + input.units < walletRent) throw new SolanaSendError('tooSmall');
    cost += input.units;
    transaction.add(web3.SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports: input.units }));
  } else {
    const mint = new web3.PublicKey(input.mint);
    const associated = new web3.PublicKey(ASSOCIATED_TOKEN_PROGRAM_ID);
    // The mint's owner tells which of the two token programs this coin uses.
    const program = (await connection.getAccountInfo(mint, 'confirmed'))?.owner;
    if (!program) throw new SolanaSendError('insufficient');
    const accountOf = (owner: PublicKey) => web3.PublicKey.findProgramAddressSync([owner.toBuffer(), program.toBuffer(), mint.toBuffer()], associated)[0];
    // Read the real accounts instead of assuming the standard one. Many public
    // nodes refuse to list them, and then the standard one is the one to read.
    const listed = await connection.getParsedTokenAccountsByOwner(from, { mint }, 'confirmed').then(found => found.value).catch(async () => {
      const pubkey = accountOf(from);
      const account = (await connection.getParsedAccountInfo(pubkey, 'confirmed')).value;
      return account && 'parsed' in account.data ? [{ pubkey, account: { data: account.data } }] : [];
    });
    const held = listed
      .map(({ pubkey, account }) => ({ pubkey, units: BigInt(account.data.parsed.info.tokenAmount.amount) }))
      .sort((a, b) => (a.units === b.units ? 0 : a.units > b.units ? -1 : 1));
    if (held.reduce((sum, account) => sum + account.units, 0n) < input.units) throw new SolanaSendError('insufficient');
    const source = held[0];
    const destination = accountOf(to);
    const exists = await connection.getAccountInfo(destination, 'confirmed');
    if (!exists) {
      const size = (await connection.getAccountInfo(source.pubkey, 'confirmed'))?.data.length ?? 165;
      cost += BigInt(await connection.getMinimumBalanceForRentExemption(size));
      transaction.add(new web3.TransactionInstruction({
        programId: associated,
        keys: [
          { pubkey: from, isSigner: true, isWritable: true },
          { pubkey: destination, isSigner: false, isWritable: true },
          { pubkey: to, isSigner: false, isWritable: false },
          { pubkey: mint, isSigner: false, isWritable: false },
          { pubkey: web3.SystemProgram.programId, isSigner: false, isWritable: false },
          { pubkey: program, isSigner: false, isWritable: false },
        ],
        // Create only if missing, so a repeat can never fail on it.
        data: Buffer.from([1]),
      }));
    }
    // A balance can sit in more than one account: take from the fullest first.
    let left = input.units;
    for (const account of held) {
      const part = account.units < left ? account.units : left;
      if (part <= 0n) break;
      transaction.add(new web3.TransactionInstruction({
        programId: program,
        keys: [
          { pubkey: account.pubkey, isSigner: false, isWritable: true },
          { pubkey: mint, isSigner: false, isWritable: false },
          { pubkey: destination, isSigner: false, isWritable: true },
          { pubkey: from, isSigner: true, isWritable: false },
        ],
        // TransferChecked: the network itself verifies the coin and its decimals.
        data: Buffer.from([12, ...littleEndian(part), input.decimals]),
      }));
      left -= part;
    }
  }

  const left = solBalance - cost;
  if (left < 0n) throw new SolanaSendError('needsSolForFee');
  // Solana refuses to leave a wallet holding a sliver of SOL.
  if (left > 0n && left < walletRent) throw new SolanaSendError('tooSmall');

  const latest = await connection.getLatestBlockhash('confirmed');
  transaction.recentBlockhash = latest.blockhash;
  transaction.feePayer = from;
  return { transaction, lastValidBlockHeight: latest.lastValidBlockHeight };
}

/** true = landed, false = failed on chain, null = still unknown. Never guesses. */
export async function solanaSendLanded(connection: Connection, signature: string, tries = 30): Promise<boolean | null> {
  for (let i = 0; i < tries; i++) {
    const status = await connection.getSignatureStatuses([signature]).then(r => r.value[0]).catch(() => null);
    if (status?.err) return false;
    if (status?.confirmationStatus === 'confirmed' || status?.confirmationStatus === 'finalized') return true;
    await new Promise(resolve => setTimeout(resolve, 1500));
  }
  return null;
}
