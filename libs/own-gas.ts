/** Networks where a Riftn wallet pays the network fee itself, out of its own coin. */
const OWN_GAS_CHAINS: Record<number, { name: string; coin: string }> = {
  1: { name: 'Ethereum', coin: 'ETH' },
};

export function paysOwnGas(chainId: number | null | undefined): boolean {
  return chainId != null && !!OWN_GAS_CHAINS[chainId];
}

/** The network's name and the coin its fee is taken in, or null where Riftn pays. */
export const ownGasChain = (chainId: number | null | undefined) =>
  (chainId != null && OWN_GAS_CHAINS[chainId]) || null;

/** Whether a wallet's own refusal means it holds too little for the fee. */
export function isGasShortage(detail: string): boolean {
  return /aa21|prefund|insufficient funds/i.test(detail);
}

/** Whether minting at this quote takes anything from the wallet. */
export function mintTakesCoins<Q extends { ownGas?: boolean; chargeable: boolean; amount: number }>(quote: Q | null | undefined): quote is Q {
  return !!quote && (!!quote.ownGas || quote.chargeable) && quote.amount > 0;
}
