/** @jest-environment node */
// Node resolution gives web3.js's CommonJS build (the react-native one is ESM
// jest won't parse). Its websocket client is never used here, and pulls in an
// ESM-only uuid, so it is stubbed.
jest.mock('rpc-websockets', () => ({ CommonClient: class {}, WebSocket: class {} }));
import { PublicKey, TransactionInstruction } from '@solana/web3.js';
import { Buffer } from 'buffer';
import { validateInstructions, validateSwapBalances } from './solana-trade-validation';

const trader = 'BYsBPuvponWdkbg2dDU3hV7DgGJwmxQZ6vrucRLhN6mG';
const sol = 'So11111111111111111111111111111111111111112';
const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const order = '7YKwV37j3aV3cGNWvHfZUfWiCyCAPrUuiYxb5uovFju4';
const reserve = '3LwStevoL16iAMwB3wT6kPPyf6qx3jgxrJAxT2iNJCmr';
const walletUsdc = 'JCLeGxJmSF616Xxht3ePTNYm9AdFqeVGyTap48BDzc9D';
const walletSol = '9FrFpi74G3hzVgXkqEm7F8NBPaZncBbVisNo1seh257';
const token = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const trigger = 'j1o2qRpjcyUwEvwtcfhEQefh773ZgjxcVRry7LDqg5X';
const aggregator = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
const system = '11111111111111111111111111111111';
const associated = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const triggerEvent = 'ArsDfE54RTkC3zhtzPdtvTtKw9XSV5w1PCTBFVGiLd52';
function instruction(program: string, data: string, accounts: string[]) {
  return new TransactionInstruction({
    programId: new PublicKey(program), data: Buffer.from(data, 'hex'),
    keys: accounts.map(key => ({ pubkey: new PublicKey(key), isSigner: key === trader, isWritable: true })),
  });
}

const swap = { kind: 'swap', trader, inputMint: sol, outputMint: usdc, inAmount: 10000000n, outAmount: 706330n, minOut: 699267n, slippageBps: 100 } as const;
const create = { kind: 'create', trader, order, inputMint: usdc, outputMint: sol, making: 10000000n, taking: 100000000n } as const;
const cancel = { kind: 'cancel', trader, order } as const;
const route = instruction(aggregator, 'e517cb977ae3ad2a01000000cd0164000180969800000000001ac70a0000000000640000', [
  token, trader, walletSol, walletUsdc, aggregator, usdc, aggregator, 'D8cy77BBepLMngZx6ZukaTff5hCt1HrWyKk3Hnd9oitf', aggregator,
]);
const initialize = instruction(trigger, '856e4aaf709ff59f460eefc4dd6f0de9809698000000000000e1f505000000000000010000010000000000000000', [
  trader, trader, order, reserve, walletUsdc, '27ZASRjinQgXKsrijKqb9xyRnH6W5KWgLSDveRghvHqc', trigger, usdc, sol, token, token, system, associated, triggerEvent, trigger,
]);
const revoke = instruction(trigger, '5f81edf00831df84', [trader, trader, order, reserve, walletUsdc, usdc, token, triggerEvent, trigger]);

test('matches exact-in swaps, including the actual input and minimum output', () => {
  expect(() => validateInstructions([route], swap)).not.toThrow();
  expect(() => validateInstructions([route], { ...swap, inAmount: 1n })).toThrow();
  expect(() => validateInstructions([route], { ...swap, minOut: swap.outAmount })).toThrow();
  expect(() => validateInstructions([route], { ...swap, outputMint: sol })).toThrow();
  expect(() => validateInstructions([route, route], swap)).toThrow();
});

test('accepts the builder order encoding only for the requested maker, mints and amounts', () => {
  expect(() => validateInstructions([initialize], create)).not.toThrow();
  expect(() => validateInstructions([initialize], { ...create, taking: 1n })).toThrow();
  expect(() => validateInstructions([initialize], { ...create, trader: order })).toThrow();
  expect(() => validateInstructions([initialize], { ...create, outputMint: usdc })).toThrow();
});

test('cancellation is bound to the selected order and refund account', () => {
  expect(() => validateInstructions([revoke], cancel)).not.toThrow();
  expect(() => validateInstructions([revoke], { ...cancel, order: reserve })).toThrow();
  expect(() => validateInstructions([revoke, initialize], cancel)).toThrow();
  const differentRefund = instruction(trigger, '5f81edf00831df84', [trader, trader, order, reserve, walletSol, usdc, token, triggerEvent, trigger]);
  expect(() => validateInstructions([differentRefund], cancel)).toThrow();
});

test('checks simulated wallet effects including new account rent and network fees', () => {
  const fee = 5000;
  const rent = 2039280;
  const lamports = 20000000;
  const credited = Buffer.alloc(165);
  new PublicKey(usdc).toBuffer().copy(credited, 0);
  new PublicKey(trader).toBuffer().copy(credited, 32);
  credited.writeUInt32LE(Number(swap.outAmount), 64);
  const keys = [new PublicKey(trader), new PublicKey(walletUsdc)];
  const before = [{ executable: false, owner: new PublicKey(system), lamports, data: Buffer.alloc(0) }, null];
  const after = [
    { owner: system, executable: false, lamports: lamports - fee - rent - Number(swap.inAmount), data: ['', 'base64'] },
    { owner: token, executable: false, lamports: rent, data: [credited.toString('base64'), 'base64'] },
  ];
  expect(() => validateSwapBalances(swap, fee, keys, before, after)).not.toThrow();
  after[0].lamports--;
  expect(() => validateSwapBalances(swap, fee, keys, before, after)).toThrow();
  after[0].lamports++;
  credited.writeUInt32LE(1, 64);
  after[1].data[0] = credited.toString('base64');
  expect(() => validateSwapBalances(swap, fee, keys, before, after)).toThrow();
});
