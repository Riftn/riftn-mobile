import { Connection, PublicKey, TransactionMessage } from '@solana/web3.js';
import type { AccountInfo, SimulatedTransactionAccountInfo, TransactionInstruction, VersionedTransaction } from '@solana/web3.js';
import { Buffer } from 'buffer';

const AGGREGATOR = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
const TRIGGER = 'j1o2qRpjcyUwEvwtcfhEQefh773ZgjxcVRry7LDqg5X';
const SYSTEM = '11111111111111111111111111111111';
const COMPUTE = 'ComputeBudget111111111111111111111111111111';
const ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const SOL = 'So11111111111111111111111111111111111111112';

export type TradeIntent = { trader: string } & (
  | { kind: 'swap'; inputMint: string; outputMint: string; inAmount: bigint; outAmount: bigint; minOut: bigint; slippageBps: number }
  | { kind: 'create'; inputMint: string; outputMint: string; making: bigint; taking: bigint; order: string }
  | { kind: 'cancel'; order: string }
);

function requireMatch(condition: unknown): asserts condition {
  if (!condition) throw new Error('Could not verify this transaction against the requested trade.');
}

function u64(bytes: Buffer, offset: number): bigint {
  return (BigInt(bytes.readUInt32LE(offset + 4)) << 32n) | BigInt(bytes.readUInt32LE(offset));
}

function associated(owner: string, mint: string, token: string) {
  return PublicKey.findProgramAddressSync([owner, token, mint].map(key => new PublicKey(key).toBuffer()), new PublicKey(ATA))[0].toBase58();
}

function tokenProgram(key: string) { return key === TOKEN || key === TOKEN_2022; }

function walletAccount(key: string, owner: string, mint: string) {
  return [TOKEN, TOKEN_2022].some(program => key === associated(owner, mint, program));
}

// Borsh Swap variant payload sizes from the Jupiter v6 on-chain Anchor IDL.
// Negative lengths require parsing a variable-size payload. Walk the complete
// route to locate its amounts and reject trailing or unrecognized fields.
const variantSizes = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 0, // 0-9
  0, 0, 1, 0, 0, 1, 1, 1, 1, 0, // 10-19
  0, 1, 0, 1, 1, 0, 0, 1, 1, 16, // 20-29
  0, 0, 0, 4, 0, 0, 0, 0, 0, 1, // 30-39
  0, 4, 3, 10, 5, 5, 0, -1, 0, 0, // 40-49
  0, 0, 0, 0, 0, 0, 0, 0, 1, 0, // 50-59
  1, 1, 0, 0, 1, 0, 0, 0, 0, 0, // 60-69
  0, 2, 0, 0, 0, -1, 0, 0, 0, 0, // 70-79
  0, 8, 8, 0, 0, 1, 2, 9, 0, 1, // 80-89
  0, 0, 0, 0, 1, 1, 0, 0, 0, 0, // 90-99
  0, 0, 0, -1, 1, 0, 1, 1, 0, 0, // 100-109
  1, -2, 0, 0, 0, 0, 1, 1, 9, 1, // 110-119
  -2, 1, 16, 48, 0, 1, 17, 1, 0, 1, // 120-129
  0, 0, 1, 0, 0, 10, 1, 0, 0, 0, // 130-139
  0, 1, 0, 0, 0, 1, -2, 0, 0, 0, // 140-149
  0, 1, 1, 1, 0, 2, 0, 9, 0, 8, // 150-159
  1, 5, 1, 0, 1, 1, 1, 2, 1, 0, // 160-169
  1, 1, 1, 0, 1, 0, 0, 1, 1, 0, // 170-179
  0, 1, 1, -2, 1, 57, 65, 2, 0, 1, // 180-189
  81, 2, 1, 1, 1, 0, 1, 1, 0, 1, // 190-199
  0, 0, 0, 1, 1, 1, 1, 16, 1, 1, // 200-209
  -1, 0, 0, 1, 0, 1, 0, 0, 0, 0, // 210-219
  0, // 220-220
];

function afterOptionalByte(data: Buffer, offset: number) {
  const option = data.readUInt8(offset);
  requireMatch(option <= 1);
  return offset + 1 + option;
}

function afterSlices(data: Buffer, offset: number, optional: boolean) {
  if (optional) {
    offset++; // swap direction
    const option = data.readUInt8(offset++);
    requireMatch(option <= 1);
    if (!option) return offset;
  }
  return offset + 4 + 2 * data.readUInt32LE(offset);
}

function afterVariableSwap(data: Buffer, offset: number, variant: number) {
  if (variant === 47 || variant === 103) return afterSlices(data, offset, true);
  if (variant === 75 || variant === 210) return afterSlices(data, offset, false);
  if (variant === 120) return offset + 5 + data.readUInt32LE(offset + 1); // RFQ side and fill data
  if (variant === 183) return afterOptionalByte(data, offset + 1); // tranche and liquidity source
  requireMatch(variant === 111 || variant === 146);
  const count = data.readUInt32LE(offset);
  offset += 4;
  requireMatch(count <= data.length);
  // CandidateSwap, in the order defined by the aggregator IDL.
  const sizes = [9, 1, 9, 0, 0, 1, 0, 1, 1, 1, -1, 0, 1, 0, 1, 57, 65, 81, 0, 1, 1, 1, 1];
  for (let i = 0; i < count; i++) {
    const size = sizes[data.readUInt8(offset++)];
    requireMatch(size !== undefined);
    offset = size < 0 ? afterSlices(data, offset, true) : offset + size;
    if (variant === 146) offset += 4; // candidate bps
  }
  return variant === 111 ? afterOptionalByte(data, offset) : offset + 2;
}

function routeAmountsOffset(data: Buffer, shared: boolean) {
  let cursor = shared ? 9 : 8;
  const count = data.readUInt32LE(cursor);
  cursor += 4;
  requireMatch(count > 0 && count <= data.length / 4);
  for (let step = 0; step < count; step++) {
    const variant = data[cursor++];
    const size = variantSizes[variant];
    requireMatch(size !== undefined);
    cursor = size < 0 ? afterVariableSwap(data, cursor, variant) : cursor + size;
    cursor += 3; // percent, input_index, output_index
  }
  requireMatch(cursor + 19 === data.length);
  return cursor;
}

function validateCore(ix: TransactionInstruction, intent: TradeIntent) {
  const keys = ix.keys.map(key => key.pubkey.toBase58());
  const data = Buffer.from(ix.data);
  const tag = data.slice(0, 8).toString('hex');
  const owner = intent.trader;
  if (intent.kind === 'swap') {
    const shared = tag === 'c1209b3341d69c81';
    requireMatch(shared || tag === 'e517cb977ae3ad2a');
    const offset = routeAmountsOffset(data, shared);
    requireMatch(u64(data, offset) === intent.inAmount && u64(data, offset + 8) === intent.outAmount);
    const bps = data.readUInt16LE(offset + 16);
    requireMatch(bps <= intent.slippageBps && (intent.outAmount - intent.outAmount * BigInt(bps) / 10000n) >= intent.minOut && data[offset + 18] === 0);
    requireMatch(tokenProgram(keys[0]) && keys[shared ? 2 : 1] === owner);
    requireMatch(walletAccount(keys[shared ? 3 : 2], owner, intent.inputMint));
    const destination = keys[shared ? 6 : 3];
    requireMatch(walletAccount(destination, owner, intent.outputMint));
    requireMatch(shared ? keys[7] === intent.inputMint : keys[4] === AGGREGATOR || keys[4] === destination);
    requireMatch(keys[shared ? 8 : 5] === intent.outputMint && keys[shared ? 9 : 6] === AGGREGATOR);
    return [intent.inputMint, intent.outputMint];
  }

  const triggerProgram = new PublicKey(TRIGGER);
  const eventAuthority = PublicKey.findProgramAddressSync([Buffer.from('__event_authority')], triggerProgram)[0];
  requireMatch(keys[keys.length - 1] === TRIGGER && keys[keys.length - 2] === eventAuthority.toBase58());
  requireMatch(keys[0] === owner && keys[1] === owner && keys[2] === intent.order);
  if (intent.kind === 'cancel') {
    requireMatch(tag === '5f81edf00831df84' && data.length === 8 && keys.length === 9);
    const mint = keys[5];
    requireMatch(tokenProgram(keys[6]) && keys[3] === associated(intent.order, mint, keys[6]));
    requireMatch(keys[4] === associated(owner, mint, keys[6]) || (mint === SOL && keys[4] === TRIGGER));
    return [mint];
  }

  requireMatch(tag === '856e4aaf709ff59f' && keys.length === 15);
  requireMatch(u64(data, 16) === intent.making && u64(data, 24) === intent.taking);
  requireMatch(data[32] === 0); // no expiry requested
  let cursor = 33;
  // Optional referral fee, slippage and the newer third option slot the
  // builder emits. Each must be absent or zero.
  for (let i = 0; i < 3; i++) {
    const option = data[cursor++];
    if (option === 0) continue;
    requireMatch(option === 1 && data.readUInt16LE(cursor) === 0);
    cursor += 2;
  }
  // Trigger also emits a fixed-width buffer with zero-filled unused option space.
  requireMatch((cursor === data.length || (data.length === 46 && data.slice(cursor).every(byte => byte === 0))) && keys[6] === TRIGGER);
  requireMatch(keys[7] === intent.inputMint && keys[8] === intent.outputMint && tokenProgram(keys[9]) && tokenProgram(keys[10]));
  requireMatch(keys[5] === PublicKey.findProgramAddressSync([Buffer.from('fee')], triggerProgram)[0].toBase58());
  const order = PublicKey.findProgramAddressSync([Buffer.from('order'), new PublicKey(owner).toBuffer(), data.slice(8, 16)], new PublicKey(TRIGGER))[0];
  requireMatch(order.toBase58() === intent.order && keys[3] === associated(intent.order, intent.inputMint, keys[9]));
  requireMatch(keys[4] === associated(owner, intent.inputMint, keys[9]) && keys[11] === SYSTEM && keys[12] === ATA);
  return [intent.inputMint, intent.outputMint];
}

export function validateInstructions(instructions: TransactionInstruction[], intent: TradeIntent) {
  const program = intent.kind === 'swap' ? AGGREGATOR : TRIGGER;
  const core = instructions.filter(ix => ix.programId.toBase58() === program);
  requireMatch(core.length === 1);
  const mints = validateCore(core[0], intent);
  const nativeAccount = associated(intent.trader, SOL, TOKEN);
  let wrapped = 0n;
  for (const ix of instructions) {
    if (ix === core[0]) continue;
    const id = ix.programId.toBase58();
    const keys = ix.keys.map(key => key.pubkey.toBase58());
    const data = Buffer.from(ix.data);
    if (id === COMPUTE) {
      requireMatch(keys.length === 0 && ((data[0] === 2 && data.length === 5) || (data[0] === 3 && data.length === 9)));
    } else if (id === ATA) {
      requireMatch((data.length === 0 || (data.length === 1 && (data[0] === 0 || data[0] === 1))) && keys.length === 6);
      requireMatch(keys[0] === intent.trader && keys[2] === intent.trader && mints.includes(keys[3]));
      requireMatch(keys[4] === SYSTEM && tokenProgram(keys[5]) && keys[1] === associated(intent.trader, keys[3], keys[5]));
    } else if (id === SYSTEM) {
      requireMatch(intent.kind !== 'cancel' && intent.inputMint === SOL && keys.length === 2 && keys[0] === intent.trader && keys[1] === nativeAccount);
      requireMatch(data.length === 12 && data.readUInt32LE(0) === 2);
      wrapped += u64(data, 4);
      requireMatch(wrapped <= (intent.kind === 'swap' ? intent.inAmount : intent.making));
    } else {
      requireMatch(id === TOKEN && mints.includes(SOL) && keys[0] === nativeAccount && data.length === 1);
      const syncNative = data[0] === 17 && keys.length === 1;
      const closeToOwner = data[0] === 9 && keys.length === 3 && keys[1] === intent.trader && keys[2] === intent.trader;
      requireMatch(syncNative || closeToOwner);
    }
  }
}

export async function validateTrade(tx: VersionedTransaction, intent: TradeIntent, rpcUrl: string) {
  requireMatch(tx.message.header.numRequiredSignatures === 1 && tx.message.staticAccountKeys[0].toBase58() === intent.trader);
  const rpc = new Connection(rpcUrl, { commitment: 'confirmed', disableRetryOnRateLimit: true });
  const tables = await Promise.all(tx.message.addressTableLookups.map(async lookup => {
    const result = await rpc.getAddressLookupTable(lookup.accountKey);
    requireMatch(result.value);
    return result.value;
  }));
  validateInstructions(TransactionMessage.decompile(tx.message, { addressLookupTableAccounts: tables }).instructions, intent);
  const fee = (await rpc.getFeeForMessage(tx.message)).value;
  requireMatch(fee !== null && fee <= 1000000);
  if (intent.kind !== 'swap') {
    const simulation = await rpc.simulateTransaction(tx, { sigVerify: false, commitment: 'confirmed' });
    requireMatch(simulation.value.err === null);
    return;
  }

  // Include rent held by the wallet's token accounts so wrapping, unwrapping,
  // and creating a destination account do not look like extra SOL spending.
  const keys = tx.message.getAccountKeys({ addressLookupTableAccounts: tables });
  const writable: PublicKey[] = [];
  for (let i = 0; i < keys.length; i++) {
    if (tx.message.isAccountWritable(i)) writable.push(keys.get(i)!);
  }
  const before = await rpc.getMultipleAccountsInfoAndContext(writable);
  const simulation = await rpc.simulateTransaction(tx, {
    sigVerify: false, commitment: 'confirmed', minContextSlot: before.context.slot,
    accounts: { encoding: 'base64', addresses: writable.map(key => key.toBase58()) },
  });
  const after = simulation.value.accounts;
  requireMatch(simulation.value.err === null && after && after.length === writable.length);
  validateSwapBalances(intent, fee, writable, before.value, after);
}

function lamports(amount: number) {
  requireMatch(Number.isSafeInteger(amount) && amount >= 0);
  return BigInt(amount);
}

export function validateSwapBalances(
  intent: Extract<TradeIntent, { kind: 'swap' }>, fee: number, writable: PublicKey[],
  before: (AccountInfo<Buffer> | null)[], after: (SimulatedTransactionAccountInfo | null)[],
) {
  requireMatch(before.length === writable.length && after.length === writable.length);
  let solChange = 0n;
  const tokenChanges = new Map<string, bigint>();
  for (let i = 0; i < writable.length; i++) {
    const pre = before[i];
    const post = after[i];
    const address = writable[i].toBase58();
    if (address === intent.trader) {
      requireMatch(pre?.owner.toBase58() === SYSTEM && post?.owner === SYSTEM && post.data[0] === '');
      solChange += lamports(post.lamports) - lamports(pre.lamports);
      continue;
    }
    const preToken = pre && tokenProgram(pre.owner.toBase58()) ? Buffer.from(pre.data) : null;
    const postToken = post && tokenProgram(post.owner) ? Buffer.from(post.data[0], 'base64') : null;
    const owned = (data: Buffer | null) => data && data.length >= 165 && new PublicKey(data.slice(32, 64)).toBase58() === intent.trader;
    if (!owned(preToken) && !owned(postToken)) continue;
    const data = postToken ?? preToken!;
    const mint = new PublicKey(data.slice(0, 32)).toBase58();
    if (preToken && postToken) {
      // Preserve mint, authority, delegates, state, close authority and extensions.
      requireMatch(preToken.slice(0, 64).equals(postToken.slice(0, 64)) && preToken.slice(72).equals(postToken.slice(72)));
    } else {
      requireMatch(walletAccount(address, intent.trader, mint));
      requireMatch(postToken ? !pre && owned(postToken) && postToken.readUInt32LE(72) === 0 && postToken.readUInt32LE(129) === 0 : !post && mint === SOL);
    }
    solChange += lamports(post?.lamports ?? 0) - lamports(pre?.lamports ?? 0);
    const delta = (postToken ? u64(postToken, 64) : 0n) - (preToken ? u64(preToken, 64) : 0n);
    if (mint !== SOL) tokenChanges.set(mint, (tokenChanges.get(mint) ?? 0n) + delta);
  }
  tokenChanges.set(SOL, solChange + BigInt(fee));
  requireMatch(tokenChanges.get(intent.inputMint) === -intent.inAmount && (tokenChanges.get(intent.outputMint) ?? 0n) >= intent.minOut);
  for (const [mint, delta] of tokenChanges) {
    if (mint !== intent.inputMint && mint !== intent.outputMint) requireMatch(delta === 0n);
  }
}
