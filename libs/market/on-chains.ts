/**
 * The market API reads one chain or all of them. For two or more picked
 * chains, ask for each and put the answers together.
 */
export function onChains<T>(chains: number[], read: (chainId: number | undefined) => Promise<T>): Promise<T[]> {
  return Promise.all((chains.length ? chains : [undefined]).map((c) => read(c)));
}

/** True when this chain is picked, or nothing is. */
export const chainPicked = (chains: number[], chainId: number) => !chains.length || chains.includes(chainId);

/** Newest first, for lists that came back one chain at a time. */
export const newestFirst = <T extends { createdAt: string }>(items: T[]): T[] =>
  [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
