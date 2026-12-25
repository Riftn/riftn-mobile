/**
 * Who owns the fractions of one post, port of web's lib/api/token-holders.
 *
 * Every post is an ERC-1155 id with 1000 fractions. The addresses come from
 * the chain index's own list of owners, the creator and everyone who traded
 * it on the market. When that list can't be read, the collection's transfer
 * events over roughly the last two weeks stand in (the same as web). Then each address's current balance is read with balanceOf, so a
 * seller who has since sold out drops off.
 */
import { STREAM_COLLECTION_CONTRACT_ADDRESSES } from "../config/web3.constants";
import { rpc, rpcUrlFor } from "./dao-treasury";

export interface TokenHolder {
  address: string;
  balance: number;
  percentage: number;
}

export const TOTAL_FRACTIONS = 1000;
/** keccak256("TransferSingle(address,address,address,uint256,uint256)") */
const TRANSFER_SINGLE = "0xc3d58168c5ae7397731d063d5bbf3d657854427343f4c083240f7aacaa2d0f62";
/** keccak256("TransferBatch(address,address,address,uint256[],uint256[])") */
const TRANSFER_BATCH = "0x4a39dc06d4c0dbc64b70af90fd698a233a518aa5d07e595d983b8c0526c8f7fb";
/** balanceOf(address,uint256) */
const BALANCE_OF = "0x00fdd58e";
const RECENT_BLOCKS = BigInt(500_000);
const ZERO = "0x0000000000000000000000000000000000000000";

type Log = { topics: string[]; data: string; blockNumber?: string; transactionHash?: string };

const pad = (hex: string) => hex.replace(/^0x/, "").padStart(64, "0");
const topicAddress = (topic: string) => `0x${topic.slice(-40)}`.toLowerCase();

/** How many of `id` one transfer event moved (single or batch). */
function movedOf(log: Log, id: bigint): bigint {
  const words = (log.data || "0x").slice(2).match(/.{64}/g) || [];
  const word = (i: number) => BigInt(`0x${words[i] || "0"}`);
  if (words.length < 2) return BigInt(0);
  // The node only returns the two transfer events asked for, so anything that
  // is not a batch is a single: data = id, value.
  if (log.topics[0] !== TRANSFER_BATCH) return word(0) === id ? word(1) : BigInt(0);
  // data = offset(ids), offset(values), then each array as length + items.
  const idsAt = Number(word(0)) / 32;
  const valuesAt = Number(word(1)) / 32;
  const count = Number(word(idsAt));
  let moved = BigInt(0);
  for (let i = 0; i < count; i++) {
    if (word(idsAt + 1 + i) === id) moved += word(valuesAt + 1 + i);
  }
  return moved;
}

/**
 * Every current owner from the chain index, in one short call. Null when it
 * can"t be read in full; the caller then falls back to the transfer scan,
 * which only reaches back about two weeks and missed older owners.
 */
export async function getAllOwners(rpcUrl: string, contract: string, tokenId: number | string): Promise<string[] | null> {
  if (!/\.alchemy\.com\/v2\//.test(rpcUrl)) return null;
  const base = `${rpcUrl.replace("/v2/", "/nft/v3/")}/getOwnersForNFT?contractAddress=${contract}&tokenId=${tokenId}`;
  const owners: string[] = [];
  let pageKey = "";
  try {
    for (let page = 0; page < 5; page++) {
      const res = await fetch(pageKey ? `${base}&pageKey=${encodeURIComponent(pageKey)}` : base);
      if (!res.ok) return null;
      const body = await res.json() as { owners?: unknown; pageKey?: string | null };
      if (!Array.isArray(body.owners)) return null;
      owners.push(...body.owners.map(String));
      pageKey = body.pageKey || "";
      if (!pageKey) return owners;
    }
  } catch {
    // Offline or refused: use the scan.
  }
  return null;
}

/**
 * `known`: addresses that hold or have held it (the creator, everyone who
 * traded it on the market). The transfer scan only reaches back about two
 * weeks, so an older buyer, or the creator whose mint is older, fell off the
 * owner list while still holding. Each is checked with balanceOf like the
 * rest, so someone who sold out still drops off.
 */
export async function getTokenHolders(
  tokenId: number | string,
  chainId = 8453,
  known: (string | null | undefined)[] = [],
): Promise<TokenHolder[]> {
  const contract = (STREAM_COLLECTION_CONTRACT_ADDRESSES as Record<number, string>)[chainId];
  if (!contract) return [];
  const id = BigInt(tokenId);
  const url = await rpcUrlFor(chainId);

  const addresses = new Set<string>();
  for (const a of known) {
    const addr = String(a || "").toLowerCase();
    if (/^0x[0-9a-f]{40}$/.test(addr) && addr !== ZERO) addresses.add(addr);
  }

  // A claim can settle between wallet reads. Use one block for the entire owner list.
  const block = await rpc<string>(url, "eth_blockNumber", []);
  const latest = BigInt(block);

  const owners = await getAllOwners(url, contract, tokenId);
  for (const a of owners ?? []) {
    const addr = a.toLowerCase();
    if (/^0x[0-9a-f]{40}$/.test(addr) && addr !== ZERO) addresses.add(addr);
  }

  // Best effort: a node that refuses the range still leaves the known list.
  let logs: Log[] = [];
  if (!owners) try {
    const from = latest > RECENT_BLOCKS ? latest - RECENT_BLOCKS : BigInt(0);
    logs = await rpc<Log[]>(url, "eth_getLogs", [
      { address: contract, topics: [[TRANSFER_SINGLE, TRANSFER_BATCH]], fromBlock: `0x${from.toString(16)}`, toBlock: block },
    ]);
  } catch {
    if (!addresses.size) throw new Error("holders unavailable");
  }

  for (const log of logs || []) {
    // ids live in data, not topics, for both event kinds.
    if (movedOf(log, id) === BigInt(0)) continue;
    for (const topic of [log.topics[2], log.topics[3]]) {
      if (!topic) continue;
      const addr = topicAddress(topic);
      if (addr !== ZERO) addresses.add(addr);
    }
  }

  const holders: TokenHolder[] = [];
  const list = [...addresses];
  for (let i = 0; i < list.length; i += 10) {
    const batch = await Promise.all(
      list.slice(i, i + 10).map(async (addr) => {
        try {
          const data = `${BALANCE_OF}${pad(addr)}${pad(id.toString(16))}`;
          const result = await rpc<string>(url, "eth_call", [{ to: contract, data }, block]);
          return { addr, balance: Number(BigInt(result && result !== "0x" ? result : "0x0")) };
        } catch {
          return { addr, balance: 0 };
        }
      }),
    );
    for (const { addr, balance } of batch) {
      if (balance > 0) {
        holders.push({ address: addr, balance, percentage: Math.round((balance / TOTAL_FRACTIONS) * 1000) / 10 });
      }
    }
  }
  return holders.sort((a, b) => b.balance - a.balance);
}

/**
 * A send of these fractions from `from` to `to` that already happened, newest
 * first. Approving a claim or delivering a sale is the transfer, then the
 * server reading it back; when the read-back fails the fractions have moved
 * but the trade still waits, and sending again fails on an empty balance.
 * This finds the earlier send so it can be confirmed instead.
 */
export async function findEarlierSend(
  tokenId: number | string,
  from: string,
  to: string,
  quantity: number,
  chainId = 8453,
  /** Only sends made after this moment (the trade's start), and never these hashes (other trades' deliveries). */
  opts: { after?: string; exclude?: string[] } = {},
): Promise<string | null> {
  const contract = (STREAM_COLLECTION_CONTRACT_ADDRESSES as Record<number, string>)[chainId];
  if (!contract) return null;
  try {
    const id = BigInt(tokenId);
    const url = await rpcUrlFor(chainId);
    const latest = BigInt(await rpc<string>(url, "eth_blockNumber", []));
    const fromBlock = latest > RECENT_BLOCKS ? latest - RECENT_BLOCKS : BigInt(0);
    const logs = await rpc<Log[]>(url, "eth_getLogs", [
      {
        address: contract,
        topics: [[TRANSFER_SINGLE, TRANSFER_BATCH], null, `0x${pad(from.toLowerCase())}`, `0x${pad(to.toLowerCase())}`],
        fromBlock: `0x${fromBlock.toString(16)}`,
        toBlock: "latest",
      },
    ]);
    const skip = new Set((opts.exclude || []).filter(Boolean).map((h) => h.toLowerCase()));
    const hits = (logs || [])
      .filter((log) => log.transactionHash && movedOf(log, id) >= BigInt(quantity) && !skip.has(log.transactionHash.toLowerCase()))
      .sort((a, b) => Number(BigInt(b.blockNumber || "0x0") - BigInt(a.blockNumber || "0x0")));
    const hit = hits[0];
    if (!hit) return null;
    if (opts.after) {
      const block = await rpc<{ timestamp: string }>(url, "eth_getBlockByNumber", [hit.blockNumber, false]);
      if (Number(BigInt(block?.timestamp || "0x0")) * 1000 < new Date(opts.after).getTime() - 120_000) return null;
    }
    return hit.transactionHash ?? null;
  } catch {
    return null;
  }
}
