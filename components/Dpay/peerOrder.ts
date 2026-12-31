import { ethers } from 'ethers';
const { Interface, formatEther, formatUnits, id } = ethers.utils;
import { checkIdentity, orderAuthorization, orderPayee, signer, type Platform, type Signer } from './peerIdentityApi';
import { currencies, estimatePeer, escrow, usdc } from './usePeerEstimate';

export const orchestrator = '0x74c55679268fafb493864915ad16a320ab8c40ba';
const zero = '0x' + '0'.repeat(64);
const hash = /^0x[0-9a-f]{64}$/i;
const address = /^0x[0-9a-f]{40}$/i;
const abi = new Interface([
  'function signalIntent((address escrow,uint256 depositId,uint256 amount,address to,bytes32 paymentMethod,bytes32 fiatCurrency,uint256 conversionRate,(address recipient,uint256 fee)[] referralFees,bytes gatingServiceSignature,uint256 signatureExpiration,bytes payerCommitment,bytes32 groupId) params)',
  'function getAccountIntents(address owner) view returns (bytes32[])',
  'function getDepositIntent(uint256 depositId,bytes32 intentHash) view returns ((bytes32 intentHash,uint256 amount,uint256 timestamp,uint256 expiryTime))',
  'event IntentSignaled(bytes32 indexed intentHash,address indexed escrow,uint256 indexed depositId,bytes32 paymentMethod,address owner,address to,uint256 amount,bytes32 fiatCurrency,uint256 conversionRate,uint256 timestamp,bytes32 groupId,address arbitrator)',
  'event IntentFulfilled(bytes32 indexed intentHash,address indexed fundsTransferredTo,uint256 amount,address releasedBy)',
  'event Transfer(address indexed from,address indexed to,uint256 value)',
]);
export type Choice = { platform: Platform; currency: string; cents: number };
export type Order = Choice & { owner: string; recipient: string; deposit: string; gross: string; rate: string; payeeHash: string;
  net: string; fee: string; tx: string; sent?: boolean };
export type Review = { order: Order; data: string; until: number; gas: string; price: string; cost: string };
export type Progress = { phase: 'waiting' | 'reverted' | 'expiredOrder' | 'closed' | 'released' | 'active' | 'sent';
  intent?: string; until?: number; received?: string; payee?: string };

export function requireOrder(ok: unknown, code = 'invalid'): asserts ok {
  if (!ok) throw Error(code);
}
const hex = (value: bigint) => '0x' + value.toString(16);
const same = (a: unknown, b: string) => typeof a === 'string' && a.toLowerCase() === b.toLowerCase();
async function rpc(wallet: Signer, method: string, params: unknown[] = []) {
  return wallet.provider.request({ method, params: params as string[] }) as Promise<any>;
}
async function connected(wallet: Signer) {
  await signer(wallet.provider, wallet.address);
  requireOrder(Number(await rpc(wallet, 'eth_chainId')) === 8453, 'network');
}
async function read(wallet: Signer, target: string, name: string, args: unknown[]) {
  const data = abi.encodeFunctionData(name, args);
  const output = await rpc(wallet, 'eth_call', [{ to: target, data }, 'latest']);
  return abi.decodeFunctionResult(name, output)[0];
}

export function validateAmounts(cents: number, gross: string, rate: string, net: string, fee: string) {
  requireOrder(Number.isSafeInteger(cents) && cents > 0 && cents <= 999999999);
  requireOrder([gross, rate, net, fee].every(x => typeof x === 'string' && /^\d{1,36}$/.test(x)));
  requireOrder(BigInt(net) > 0n && BigInt(gross) === BigInt(net) + BigInt(fee));
  const fiat = BigInt(gross) * BigInt(rate) / 1000000000000000000n;
  const delta = fiat - BigInt(cents) * 10000n;
  requireOrder(delta > -5000n && delta < 5000n);
}

export async function prepareOrder(wallet: Signer, recipient: string, choice: Choice, signal: AbortSignal): Promise<Review> {
  const { platform, currency, cents } = choice;
  requireOrder(address.test(recipient) && !/^0x0+$/i.test(recipient) && currencies.includes(currency));
  await connected(wallet);
  requireOrder(await checkIdentity(wallet, platform, signal), 'verifyFirst');
  const open = await read(wallet, orchestrator, 'getAccountIntents', [wallet.address]);
  requireOrder(open.length === 0, 'existing');
  const result = await estimatePeer(currency, cents, signal, fetch, { user: wallet.address, recipient });
  requireOrder(result !== 'empty', 'empty');
  const q = result.rows.find(row => row.platform === platform)?.offer?.binding;
  requireOrder(q && q.disputeProtectionRequiresStake === false && q.sellerAutomatedReleaseAvailable === true, 'unavailableOrder');
  const intent = q.intent;
  requireOrder(same(result.orchestrator, orchestrator) && same(intent.toAddress, recipient) &&
    same(intent.escrowAddress, escrow) && intent.processorName === platform && q.paymentMethod === platform &&
    Number(intent.chainId) === 8453 && hash.test(intent.payeeDetails) && same(intent.fiatCurrencyCode, id(currency)) &&
    /^\d{1,32}$/.test(String(intent.depositId)) && q.signalIntentAmount === intent.amount);
  validateAmounts(cents, intent.amount, q.conversionRate, q.tokenAmount, q.totalFeeAmount);
  const order: Order = { ...choice, owner: wallet.address, recipient, deposit: String(intent.depositId),
    gross: intent.amount, rate: q.conversionRate, payeeHash: intent.payeeDetails, net: q.tokenAmount, fee: q.totalFeeAmount, tx: '' };
  const request = {
    processorName: platform, payeeDetails: order.payeeHash, depositId: order.deposit,
    amount: order.gross, toAddress: recipient, paymentMethod: id(platform), fiatCurrency: id(currency),
    conversionRate: order.rate, chainId: '8453', orchestratorAddress: orchestrator, escrowAddress: escrow,
    callerAddress: wallet.address, referralFees: [],
  };
  const auth = await orderAuthorization(wallet, request, signal);
  const info = auth?.intentData;
  requireOrder(String(info?.depositId) === order.deposit && String(info.amount) === order.gross &&
     same(info.recipientAddress, recipient) && same(info.fiatCurrency, id(currency)) &&
     String(info.conversionRate) === order.rate && same(info.escrowAddress, escrow));
   const expiry = info?.signatureExpiration ?? auth?.signatureExpiration;
  const fees = info?.referralFees ?? auth?.referralFees;
  requireOrder(Array.isArray(fees) && fees.length <= 10 && /^0x(?:[a-f0-9]{2})+$/i.test(auth?.signedIntent) &&
    /^0x(?:[a-f0-9]{2})*$/i.test(info?.payerCommitment) && /^\d+$/.test(String(expiry)), 'unavailableOrder');
  let total = 0n;
  for (const entry of fees) {
    requireOrder(address.test(entry?.recipient) && !/^0x0+$/i.test(entry.recipient) && /^\d{1,18}$/.test(String(entry.fee)));
    total += BigInt(entry.fee);
  }
  requireOrder(total * BigInt(order.gross) / 1000000000000000000n <= BigInt(order.fee));
  const until = Math.min(result.expires, Number(expiry) * 1000);
  requireOrder(until > Date.now() + 10000, 'expired');
  const data = abi.encodeFunctionData('signalIntent', [[escrow, order.deposit, order.gross, recipient, id(platform),
    id(currency), order.rate, fees, auth.signedIntent, expiry, info.payerCommitment, zero]]);
  const tx = { from: wallet.address, to: orchestrator, data, value: '0x0' };
  const estimate = BigInt(await rpc(wallet, 'eth_estimateGas', [tx]));
  const price = BigInt(await rpc(wallet, 'eth_gasPrice')) * 12n / 10n;
  const gas = estimate * 12n / 10n;
  requireOrder(gas > 0n && gas < 5000000n && price > 0n && gas * price <= 1000000000000000n, 'gasLimit');
  requireOrder(BigInt(await rpc(wallet, 'eth_getBalance', [wallet.address, 'latest'])) > gas * price, 'gasFunds');
  return { order, until, data, price: hex(price), gas: hex(gas), cost: formatEther(gas * price) };
}

export async function submitOrder(wallet: Signer, review: Review, signal: AbortSignal): Promise<Order> {
  const { order, data, price, gas, until } = review;
  await connected(wallet);
  requireOrder(same(wallet.address, order.owner));
  const open = await read(wallet, orchestrator, 'getAccountIntents', [wallet.address]);
  requireOrder(open.length === 0, 'existing');
  const tx = { from: wallet.address, to: orchestrator, value: '0x0', data, gas, gasPrice: price };
  await rpc(wallet, 'eth_call', [tx, 'latest']);
  requireOrder(!signal.aborted && until > Date.now() + 5000, 'expired');
  const nonce = await rpc(wallet, 'eth_getTransactionCount', [wallet.address, 'latest']);
  requireOrder(nonce === await rpc(wallet, 'eth_getTransactionCount', [wallet.address, 'pending']), 'existing');
  requireOrder(!signal.aborted && until > Date.now() + 5000, 'expired');
  const txHash = await rpc(wallet, 'eth_sendTransaction', [{ ...tx, nonce }]);
  requireOrder(hash.test(txHash));
  return { ...order, tx: txHash };
}

type Log = { address: string; data: string; topics: string[]; transactionHash: string };
function event(log: Log, contract: string, name: string) {
  if (!same(log.address, contract)) return;
  try {
    const parsed = abi.parseLog(log);
    return parsed?.name === name ? parsed.args : undefined;
  } catch { return; }
}

export function matchSignal(order: Order, logs: Log[]): string {
  validateAmounts(order.cents, order.gross, order.rate, order.net, order.fee);
  const args = logs.map(log => event(log, orchestrator, 'IntentSignaled')).find(Boolean);
  requireOrder(args && same(args.owner, order.owner) && same(args.to, order.recipient) &&
    same(args.escrow, escrow) && String(args.depositId) === order.deposit &&
    String(args.amount) === order.gross && String(args.conversionRate) === order.rate &&
    same(args.paymentMethod, id(order.platform)) && same(args.fiatCurrency, id(order.currency)) &&
    hash.test(args.intentHash));
  return args.intentHash;
}

async function lockExpiry(wallet: Signer, order: Order, intent: string) {
  const lock = await read(wallet, escrow, 'getDepositIntent', [order.deposit, intent]);
  if (!same(lock.intentHash, intent) || String(lock.amount) !== order.gross) return 0;
  return Number(lock.expiryTime) * 1000;
}

async function settlement(wallet: Signer, order: Order, intent: string, start: string): Promise<Progress> {
  const logs: Log[] = await rpc(wallet, 'eth_getLogs', [{
    address: orchestrator, fromBlock: start, toBlock: 'latest',
    topics: [id('IntentFulfilled(bytes32,address,uint256,address)'), intent],
  }]);
  for (const log of logs) {
    const release = event(log, orchestrator, 'IntentFulfilled');
    if (!release || !same(release.intentHash, intent) || !same(release.fundsTransferredTo, order.recipient)) continue;
    const receipt = await rpc(wallet, 'eth_getTransactionReceipt', [log.transactionHash]);
    requireOrder(Number(receipt?.status) === 1);
    const transfers = (receipt.logs as Log[]).map(item => event(item, usdc, 'Transfer'));
    const credit = transfers.find(item => item && same(item.to, order.recipient) && BigInt(item.value.toString()) > 0n);
    if (credit) return { phase: 'released', intent, received: formatUnits(credit.value, 6) };
  }
  return { phase: 'closed', intent };
}

export async function inspectOrder(wallet: Signer, order: Order, signal: AbortSignal, reveal: boolean): Promise<Progress> {
  requireOrder(hash.test(order.tx) && same(wallet.address, order.owner));
  await connected(wallet);
  const receipt = await rpc(wallet, 'eth_getTransactionReceipt', [order.tx]);
  if (!receipt) return { phase: 'waiting' };
  requireOrder(same(receipt.from, order.owner) && same(receipt.to, orchestrator) && same(receipt.transactionHash, order.tx));
  if (Number(receipt.status) === 0) return { phase: 'reverted' };
  requireOrder(Number(receipt.status) === 1);
  const intent = matchSignal(order, receipt.logs);
  const current = await read(wallet, orchestrator, 'getAccountIntents', [wallet.address]);
  if (!current.includes(intent)) return settlement(wallet, order, intent, receipt.blockNumber);
  const until = await lockExpiry(wallet, order, intent);
  if (!Number.isFinite(until) || until <= Date.now() + 60000) return { phase: 'expiredOrder', intent };
  if (order.sent) return { phase: 'sent', until, intent };
  if (!reveal) return { phase: 'active', until, intent };
  const target = await orderPayee(wallet, intent, signal);
  const payee = target?.offchainId;
  requireOrder(target?.processorName === order.platform && same(target.hashedOnchainId, order.payeeHash) &&
    typeof payee === 'string' && payee.trim() && payee.length < 256 && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(payee));
  requireOrder(await lockExpiry(wallet, order, intent) > Date.now() + 60000, 'expiredOrder');
  return { phase: 'active', intent, until, payee };
}
