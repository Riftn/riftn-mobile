import { ethers } from "ethers";
import { receiptRpcUrls, waitForSubmittedReceipt } from './transaction-receipt';
import { parseTxError, applyGasMargin } from "./web3.util";
import { createLogger } from "./logger";
import { userOperationErrorDetail } from "./user-operation-error";
import { isGasShortage, ownGasChain } from "./own-gas";
import { translateCopy } from "../i18n/copy";
import { prepareWalletRelay } from "./wallet-relay";

type Hex = `0x${string}`;

/** Too little coin for the network fee, on a network where the wallet pays it. */
function ownGasShortage(error: unknown, chainId: number): string | null {
  const chain = ownGasChain(chainId);
  if (!chain || !isGasShortage(userOperationErrorDetail(error))) return null;
  return translateCopy("mintChain.notEnoughFee", { defaultValue: "Not enough {{coin}} for the network fee on {{chain}}", coin: chain.coin, chain: chain.name });
}

export const SELF_FUNDED_GAS_INSUFFICIENT = "SELF_FUNDED_GAS_INSUFFICIENT";

export function isSelfFundedGasInsufficientError(error: unknown): boolean {
  return error instanceof Error && error.message === SELF_FUNDED_GAS_INSUFFICIENT;
}

function toHex(value?: string | number | ethers.BigNumber | null): Hex | undefined {
  if (value === undefined || value === null) return undefined;
  try {
    if (typeof value === "string") {
      if (value.startsWith("0x")) return value as Hex;
      return ethers.utils.hexlify(ethers.BigNumber.from(value)) as Hex;
    }
    if (typeof value === "number") return ethers.utils.hexlify(value) as Hex;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return ethers.utils.hexlify(value as any) as Hex;
  } catch {
    return undefined;
  }
}

function ensureSigner(signerOrProvider: any): any {
  if (!signerOrProvider) throw new Error("No signer or provider");
  if ((signerOrProvider as any)?._isSigner) return signerOrProvider;
  if (typeof signerOrProvider.getSigner === "function") return signerOrProvider.getSigner();
  return signerOrProvider; // may be eip1193 with request
}

/** Generic AA-aware write helper using an ethers.Contract instance */
export async function writeContractAA(
  contract: any,
  functionName: string,
  args: any[],
  options?: {
    value?: string | number | ethers.BigNumber;
    gasLimit?: string | number | ethers.BigNumber;
    context?: string;
    beforeSubmit?: () => Promise<void>;
  }
): Promise<{ hash?: string; wait: (confirmations?: number) => Promise<any> }> {
  if (!contract) throw new Error("Contract instance is required");
  if (!contract.address) throw new Error("Contract address missing on instance");
  const context = options?.context || "send";

  // Ethers wraps the EIP-1193 provider one level down. Restore a persisted
  // WalletConnect socket before preflight or sending can hand off to the wallet.
  const provider = contract.signer?.provider ?? contract.provider;
  await prepareWalletRelay(provider?.provider ?? provider);

  // Pass value into preflight calls so payable functions (e.g. native-ETH swaps)
  // simulate/estimate correctly instead of reverting on the static call.
  const preflightOverrides =
    options?.value != null ? [{ value: options.value }] : [];

  // 1) Static call to surface revert reasons early
  try {
    if (contract?.callStatic && contract.callStatic[functionName]) {
      await contract.callStatic[functionName](...args, ...preflightOverrides);
    }
  } catch (staticErr: any) {
    // TEMP DEBUG (remove once Pimlico sponsorship issue is diagnosed)
    console.error("[TipDebug] callStatic raw error:", staticErr?.message, staticErr?.error?.message, staticErr?.data?.message, staticErr);
    const friendly = parseTxError(staticErr, context);
    throw new Error(friendly);
  }

  // 2) Estimate gas with safety margin
  let gasLimitBN: ethers.BigNumber | undefined = undefined;
  try {
    if (contract?.estimateGas && contract.estimateGas[functionName]) {
      const est = await contract.estimateGas[functionName](...args, ...preflightOverrides);
      gasLimitBN = applyGasMargin(est);
    }
  } catch (egErr) {
    // fall back to a conservative value depending on common patterns
    gasLimitBN = ethers.BigNumber.from(200_000);
  }

  const valueHex = toHex(options?.value ?? 0);

  // EOA path: call through ethers Contract with overrides

  try {
    const overrides: any = {};
    if (valueHex) overrides.value = valueHex;
    if (gasLimitBN) overrides.gasLimit = gasLimitBN;
    if (options?.beforeSubmit) await options.beforeSubmit();
    const resp = await contract[functionName](...args, overrides);
    const hash: string | undefined = resp?.hash;
    let badgeRefresh: Promise<void> | undefined;
    const wait = async (confirmations = 1) => {
      if (!hash) return resp.wait?.(confirmations);
      const { NETWORK_URLS } = await import('../config/web3.constants');
      const chainId = resp.chainId || (await provider?.getNetwork?.())?.chainId;
      const readers = receiptRpcUrls(chainId, NETWORK_URLS[chainId]).map(url => async () => {
        const rpc = new ethers.providers.StaticJsonRpcProvider({ url, timeout: 8000, throttleLimit: 1 }, chainId);
        const receipt = await rpc.getTransactionReceipt(hash);
        if (receipt && confirmations > 1 && await rpc.getBlockNumber() < receipt.blockNumber + confirmations - 1) return null;
        return receipt;
      });
      const receipt = await waitForSubmittedReceipt(hash, () => resp.wait?.(confirmations), readers);
      if (functionName === 'sendTip' && receipt?.status === 1) {
        badgeRefresh ??= import('../services/staking.service')
          .then(({ refreshTipBadges }) => refreshTipBadges(chainId, receipt.transactionHash || hash))
          .catch(error => { console.warn('[Tip] Badge refresh unavailable', error); });
        await badgeRefresh;
      }
      return receipt;
    };
    return { hash, wait };
  } catch (eoaErr: any) {
    // TEMP DEBUG (remove once Pimlico sponsorship issue is diagnosed)
    console.error("[TipDebug] send raw error:", eoaErr?.message, eoaErr?.error?.message, eoaErr?.data?.message, eoaErr);
    const friendly = ownGasShortage(eoaErr, Number(provider?.network?.chainId)) ?? parseTxError(eoaErr, context);
    throw Object.assign(new Error(friendly), { code: eoaErr?.code });
  }
}

/**
 * Send several calls as ONE sponsored user operation.
 *
 * A Safe smart account executes a list of calls atomically, which is what lets
 * a mint fee ride along with the mint itself: one signature, one sponsored
 * transaction, and no fee-aware `mint` on the collection contract. Transferring
 * the account's own tokens needs no `approve` either.
 *
 * The EIP-1193 surface cannot express this — eth_sendTransaction takes a single
 * transaction, which the SDK wraps in a one-entry `calls` array — so this uses
 * the bundler client carried on AAProviderLike.
 *
 * Throws BATCH_UNSUPPORTED when the session has no bundler (the plain-EOA
 * fallback). Callers must treat that as "send the calls separately", never as
 * a failed mint.
 */
export async function writeBatchAA(
  provider: any,
  calls: { to: string; data: Hex; value?: ethers.BigNumber }[],
  options?: { context?: string; sponsored?: boolean },
): Promise<{ hash: string }> {
  if (!calls?.length) throw new Error("writeBatchAA called with no calls");

  const bundlerClient = options?.sponsored === false
    ? provider?.selfFundedBundlerClient
    : provider?.bundlerClient;
  const smartAccount = options?.sponsored === false
    ? provider?.selfFundedSmartAccount
    : provider?.smartAccount;
  if (!bundlerClient || !smartAccount) throw new Error("BATCH_UNSUPPORTED");

  let phase = 'submission';
  try {
    const userOpHash = await bundlerClient.sendUserOperation({
      account: smartAccount,
      calls: calls.map((c) => ({
        to: c.to,
        // The SDK's own path converts explicitly for the same reason: a hex
        // string here is passed straight through and read as the wrong value.
        value: BigInt(c.value ? c.value.toString() : 0),
        data: c.data,
      })),
    });

    phase = 'receipt';
    const receipt = await bundlerClient.waitForUserOperationReceipt({ hash: userOpHash });
    phase = 'result';
    if (!receipt?.success) {
      throw new Error(receipt?.reason || "User operation reverted");
    }
    return { hash: receipt.receipt.transactionHash as string };
  } catch (err: any) {
    if (err?.message === "BATCH_UNSUPPORTED") throw err;
    createLogger('AABatch').error('Batched user operation failed', {
      context: options?.context, sponsored: options?.sponsored !== false,
      phase, detail: userOperationErrorDetail(err),
    });
    if (options?.sponsored === false && phase === 'submission') {
      const lower = userOperationErrorDetail(err).toLowerCase();
      if (
        lower.includes("aa21") ||
        lower.includes("prefund") ||
        lower.includes("insufficient funds") ||
        lower.includes("insufficient balance")
      ) {
        throw new Error(SELF_FUNDED_GAS_INSUFFICIENT);
      }
    }
    const failure = new Error(
      (phase === 'submission' && ownGasShortage(err, Number(provider?.chainConfig?.chainId))) || parseTxError(err, options?.context || "send"),
    );
    // Already on its way when the wait gave up: it may still land, so a caller
    // moving money must not offer to send it again.
    if (phase === 'receipt') Object.assign(failure, { code: 'TRANSACTION_CONFIRMATION_PENDING' });
    throw failure;
  }
}

/** Convenience: ERC20 transfer via AA-aware path */
export async function erc20TransferAA(
  tokenContract: any,
  to: string,
  amount: ethers.BigNumber,
  options?: { context?: string }
) {
  const res = await writeContractAA(tokenContract, "transfer", [to, amount], { context: options?.context || "send" });
  return res.wait?.(1);
}
