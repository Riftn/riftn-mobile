import { ethers } from 'ethers';
const { Interface, id } = ethers.utils;
import { matchSignal, validateAmounts, inspectOrder, orchestrator, type Order } from './peerOrder';
import { escrow } from './usePeerEstimate';

const order: Order = {
  platform: 'wise', currency: 'GBP', cents: 5000, deposit: '10803', rate: '855466650045578143',
  gross: '58447632', net: '56723427', fee: '1724205', payeeHash: '0x' + 'a'.repeat(64),
  owner: '0x' + '1'.repeat(40), recipient: '0x' + '2'.repeat(40), tx: '0x' + 'b'.repeat(64),
};

it('requires the fiat amount and net proceeds to agree with the locked amount', () => {
  const { cents, gross, rate, net, fee } = order;
  validateAmounts(cents, gross, rate, net, fee);
  expect(() => validateAmounts(cents + 1, gross, rate, net, fee)).toThrow();
  expect(() => validateAmounts(cents, gross, rate, net, '0')).toThrow();
});

it('only accepts the matching Base reservation for this buyer and recipient', () => {
  const abi = new Interface(['event IntentSignaled(bytes32 indexed intentHash,address indexed escrow,uint256 indexed depositId,bytes32 paymentMethod,address owner,address to,uint256 amount,bytes32 fiatCurrency,uint256 conversionRate,uint256 timestamp,bytes32 groupId,address arbitrator)']);
  const intent = id('intent');
  const encoded = abi.encodeEventLog(abi.getEvent('IntentSignaled')!, [intent, escrow, order.deposit, id('wise'),
    order.owner, order.recipient, order.gross, id('GBP'), order.rate, 1, id('group'), order.owner]);
  const log = { ...encoded, address: orchestrator, transactionHash: order.tx };
  expect(matchSignal(order, [log])).toBe(intent);
  expect(() => matchSignal({ ...order, recipient: order.owner }, [log])).toThrow();
  expect(() => matchSignal({ ...order, platform: 'paypal' }, [log])).toThrow();
  expect(() => matchSignal(order, [{ ...log, address: order.owner }])).toThrow();
});

it('does not reveal payment details for a pending or reverted reservation', async () => {
  for (const failed of [false, true]) {
    const wallet = { address: order.owner, provider: { request: async ({ method }: { method: string }) => {
      if (method === 'eth_accounts') return [order.owner];
      if (method === 'eth_chainId') return '0x2105';
      if (method === 'eth_getTransactionReceipt') return failed
        ? { from: order.owner, to: orchestrator, transactionHash: order.tx, status: '0x0' } : null;
      throw Error('Unexpected request');
    } } };
    expect(await inspectOrder(wallet, order, new AbortController().signal, true)).toEqual({ phase: failed ? 'reverted' : 'waiting' });
  }
});
