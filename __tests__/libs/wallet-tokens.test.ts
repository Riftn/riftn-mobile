import { ethers } from 'ethers';
jest.mock('../../config/web3.constants', () => ({ NETWORK_URLS: { 8453: 'base-rpc', 1: 'ethereum-rpc' } }));
jest.mock('../../config/solana.constants', () => ({ SOLANA_MAINNET_CHAIN_ID: 101, SOLANA_SPL_TOKENS: [{ address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC', name: 'USD Coin', decimals: 6 }], getSolanaRpcUrl: () => 'solana-rpc' }));
import { groupWalletTokens, readWalletTokens, walletRpc, type WalletToken } from '../../libs/wallet-tokens';

afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });
const owner = '0x1111111111111111111111111111111111111111';
const rpcResult = (result: string) => ({ ok: true, json: async () => ({ result }) }) as Response;

it('reads Ethereum through public RPC without a signing provider', async () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => rpcResult(ethers.utils.hexZeroPad('0x00', 32)));
  const tokens = await readWalletTokens(owner, 1);
  expect(tokens.find(token => token.isNative)).toMatchObject({ symbol: 'ETH', balance: '0.0', chainId: 1 });
  expect(fetchMock.mock.calls.every(([url]) => url === 'ethereum-rpc')).toBe(true);
});

it('preserves known balances and marks an individual failure as unknown', async () => {
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    const request = JSON.parse(String(init?.body));
    if (request.method === 'eth_call') throw new Error('offline');
    return rpcResult('0xde0b6b3a7640000');
  });
  const tokens = await readWalletTokens(owner, 8453);
  expect(tokens.find(token => token.isNative)?.balance).toBe('1.0');
  expect(tokens.filter(token => !token.isNative).every(token => token.balance === null)).toBe(true);
});

it('rejects an unavailable chain instead of succeeding with zero balances', async () => {
  jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
  await expect(readWalletTokens(owner, 8453)).rejects.toThrow('Balance unavailable');
});

it('recovers Ethereum balances when the configured endpoint rejects requests', async () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    if (url === 'ethereum-rpc') return { ok: false, json: async () => ({ error: { code: 403 } }) } as Response;
    const request = JSON.parse(String(init?.body));
    return rpcResult(request.method === 'eth_getBalance' ? '0xde0b6b3a7640000' : ethers.utils.hexZeroPad('0x00', 32));
  });
  const tokens = await readWalletTokens(owner, 1);
  expect(tokens.find(token => token.isNative)?.balance).toBe('1.0');
  expect(tokens.every(token => token.balance !== null)).toBe(true);
  expect(fetchMock.mock.calls.some(([url]) => url === 'https://ethereum-rpc.publicnode.com')).toBe(true);
  expect(fetchMock.mock.calls.some(([url]) => url === 'https://eth.drpc.org')).toBe(false);
});

it('aborts a stalled Ethereum endpoint and completes through its fallback', async () => {
  jest.useFakeTimers();
  jest.spyOn(globalThis, 'fetch').mockImplementation((url, init) => url === 'ethereum-rpc'
    ? new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('timeout'))))
    : Promise.resolve(rpcResult('0x1')));
  const read = walletRpc(1, 'eth_getBalance', [owner, 'latest']);
  await jest.advanceTimersByTimeAsync(4000);
  await expect(read).resolves.toBe('0x1');
});

it('groups decimal amounts across chains without mixing raw precisions', () => {
  const token = { address: owner, symbol: 'USDT', name: 'Tether' };
  const tokens: WalletToken[] = [
    { ...token, chainId: 8453, decimals: 6, balance: '1.25' },
    { ...token, chainId: 56, decimals: 18, balance: '2.75' },
    { ...token, chainId: 1, decimals: 6, balance: null },
  ];
  expect(groupWalletTokens(tokens)[0]).toMatchObject({ amount: 4, unknown: true, tokens });
});

it('reads the known Solana coins one by one when the node refuses to list them', async () => {
  const { readWalletTokens: read } = require('../../libs/wallet-tokens');
  const owner = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';
  const mint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  const usdc = { data: { parsed: { info: { mint, tokenAmount: { amount: '1500000', decimals: 6 } } } } };
  const before = global.fetch;
  let asked = 0;
  global.fetch = jest.fn(async (_url: string, init: any) => {
    const { method } = JSON.parse(init.body);
    const body = method === 'getBalance' ? { result: { value: 2e9 } }
      : method === 'getTokenAccountsByOwner' ? { error: { message: 'Indexed requests require a personal token' } }
      : { result: { value: asked++ ? [null] : [null, usdc] } };
    return { ok: true, json: async () => body };
  }) as any;
  try {
    const tokens = await read(owner, 101);
    expect(tokens.find((token: any) => token.symbol === 'SOL')).toMatchObject({ balance: '2.0', incomplete: false });
    expect(tokens.find((token: any) => token.address === mint)?.balance).toBe('1.5');
  } finally { global.fetch = before; }
});
