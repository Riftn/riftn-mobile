/** The same store and item always give the same listing id, so a retry can't list it twice. */
export async function stableListingId(storeId: string, item: string): Promise<string> {
  const key = (await import("ethers")).utils.id(storeId + ":" + item).slice(2, 34);
  return [key.slice(0, 8), key.slice(8, 12), key.slice(12, 16), key.slice(16, 20), key.slice(20)].join("-");
}
