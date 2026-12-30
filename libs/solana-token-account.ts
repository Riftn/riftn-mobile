/**
 * The standard account a Solana wallet holds a coin in.
 *
 * Listing every coin a wallet holds is a paid request on most public nodes and
 * comes back refused. The accounts of the coins we know by name can be worked
 * out instead and read like any other account. Worked out here rather than with
 * @solana/web3.js, which is too heavy to load just to show a balance.
 */
import { sha256 } from '@noble/hashes/sha2';
import { ed25519 } from '@noble/curves/ed25519';
import { BASE58_ALPHABET, base58Encode } from './base58';

const ASSOCIATED_TOKEN_PROGRAM_ID = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';

function keyBytes(address: string): Uint8Array {
  let value = 0n;
  for (const letter of address) {
    const digit = BASE58_ALPHABET.indexOf(letter);
    if (digit < 0) throw new Error('Not a Solana address');
    value = value * 58n + BigInt(digit);
  }
  const bytes = new Uint8Array(32);
  for (let i = 31; i >= 0; i--) { bytes[i] = Number(value & 0xffn); value >>= 8n; }
  if (value > 0n) throw new Error('Not a Solana address');
  return bytes;
}

function onCurve(bytes: Uint8Array): boolean {
  try { ed25519.ExtendedPoint.fromHex(bytes); return true; } catch { return false; }
}

export function tokenAccountAddress(owner: string, mint: string, tokenProgram: string): string {
  const seeds = [owner, tokenProgram, mint].flatMap(key => [...keyBytes(key)]);
  const tail = [...keyBytes(ASSOCIATED_TOKEN_PROGRAM_ID), ...new TextEncoder().encode('ProgramDerivedAddress')];
  for (let bump = 255; bump >= 0; bump--) {
    const hash = sha256(Uint8Array.from([...seeds, bump, ...tail]));
    if (!onCurve(hash)) return base58Encode(hash);
  }
  throw new Error('No token account address');
}
