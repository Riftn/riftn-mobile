import { ethers } from 'ethers';

jest.mock('../../libs/wallet-tokens', () => ({ readWalletTokens: jest.fn(), coinPaused: jest.fn() }));

import { coinPaused, readWalletTokens } from '../../libs/wallet-tokens';
import { outsideAddress, outsideProvider, readBaseCoins, sendFromOutside, signOutside } from '../../libs/cold-wallet';

const asked: any[] = [];
const linked: any = {
  // What the real one does once the wallet shows a network it did not approve.
  request: async ({ method }: { method: string }) => {
    if (method === 'eth_accounts') return [];
    throw new Error('Missing or invalid. request() chainId: eip155:137');
  },
  session: { topic: 'topic', namespaces: { eip155: { accounts: [`eip155:56:0x${'A'.repeat(40)}`] } } },
  signer: { client: { once: () => undefined, request: async (ask: any) => { asked.push(ask); return '0xsigned'; } } },
};

const from = `0x${'1'.repeat(40)}`;
const to = `0x${'2'.repeat(40)}`;
const eth: any = { address: 'native', symbol: 'ETH', decimals: 18, isNative: true, balance: '0' };
const usdc: any = { address: `0x${'3'.repeat(40)}`, symbol: 'USDC', decimals: 6, balance: '5' };

function wallet(chain: string, follows = true) {
  const calls: [string, any][] = [];
  return {
    calls,
    request: async ({ method, params }: { method: string; params?: any }) => {
      calls.push([method, params]);
      if (method === 'eth_chainId') return chain;
      if (method === 'wallet_switchEthereumChain' && follows) chain = params[0].chainId;
      return method === 'eth_sendTransaction' ? '0xhash' : null;
    },
  };
}
const sent = (w: ReturnType<typeof wallet>) => w.calls.find(([method]) => method === 'eth_sendTransaction')?.[1][0];

describe('cold wallet', () => {
  it('links a wallet that shows another network than the one it approved', async () => {
    const provider = outsideProvider(linked);
    const address = await outsideAddress(provider);
    expect(address).toBe(`0x${'a'.repeat(40)}`);
    expect(await signOutside(provider, address, 'Hi')).toBe('0xsigned');
    expect(asked[0]).toMatchObject({ topic: 'topic', chainId: 'eip155:56', request: { method: 'personal_sign', params: ['0x4869', address] } });
  });

  it('moves ETH on Base, switching the network first', async () => {
    const w = wallet('0x1');
    await sendFromOutside(w, from, to, eth, '0.05');
    expect(sent(w)).toEqual({ from, to, value: '0xb1a2bc2ec50000', chainId: '0x2105' });
  });

  it('sends nothing when the wallet stays on another network', async () => {
    const w = wallet('0x1', false);
    await expect(sendFromOutside(w, from, to, eth, '0.05')).rejects.toThrow('wrong-network');
    expect(sent(w)).toBeUndefined();
  });

  it('moves a token by its own decimals', async () => {
    const w = wallet('0x2105');
    await sendFromOutside(w, from, to, usdc, '1.5');
    const [target, units] = new ethers.utils.Interface(['function transfer(address,uint256)']).decodeFunctionData('transfer', sent(w).data);
    expect(sent(w).to).toBe(usdc.address);
    expect([target.toLowerCase(), units.toString()]).toEqual([to, '1500000']);
  });

  it('signs the exact text, accents included', async () => {
    const w = wallet('0x2105');
    await signOutside(w, from, 'Link @josé\nNow');
    const [hex, address] = w.calls[0][1];
    expect(Buffer.from(hex.slice(2), 'hex').toString('utf8')).toBe('Link @josé\nNow');
    expect(address).toBe(from);
  });

  it('lists ETH first, keeps empty coins out, and marks a token that is switched off', async () => {
    (readWalletTokens as jest.Mock).mockResolvedValue([{ ...usdc, symbol: 'DHB', balance: '0' }, { ...usdc, balance: '0' }, eth]);
    (coinPaused as jest.Mock).mockResolvedValue(true);
    expect((await readBaseCoins(from)).map(coin => [coin.symbol, coin.paused])).toEqual([['ETH', false], ['DHB', true]]);
  });
});
