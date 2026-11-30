/**
 * Fraction trading cards: API reads and the wallet steps of a card trade.
 * Native port of riftn-web src/lib/cards/cards.ts; the backend
 * (riftn-backend src/cards) refuses any order shaped differently.
 *
 * A trade is one card for one card with no money: the sender signs a Seaport
 * order offering their fractions of one post for the receiver's fractions of
 * another. The receiver fills it and Seaport moves both cards in the same
 * transaction, so both change hands or neither does.
 */
import { ethers } from "ethers";
import { apiClient } from "../libs/api.client";
import { getAuthToken } from "../libs/auth.utils";
import { writeContractAA } from "../libs/aa.write";
import { buildContract } from "../hooks/use-web3";
import { STREAM_COLLECTION_CONTRACT_ADDRESSES } from "../config/web3.constants";
import { ItemType, SEAPORT_ABI, SEAPORT_ADDRESS, toOrderParameters, type OrderComponents } from "../libs/market/seaport";
import { assertChain, counterOf, ensureNftApproval, sent, signOrder, type Signer } from "./nft-market.service";

export type CardRarity = "common" | "rare" | "epic" | "legendary";

export interface CardPerson {
  address: string;
  username: string | null;
  displayName: string | null;
  avatarImageUrl: string | null;
}

export interface TradingCardData {
  tokenId: string;
  chainId: number;
  balance: number;
  title: string | null;
  imageUrl: string | null;
  imageUrls: string[];
  postType: string | null;
  creator: CardPerson;
  isCreator: boolean;
  supply: number;
  /** Fractions of the post out in the world (supply minus the creator's). */
  out: number;
  rarity: CardRarity | null;
}

export interface CardSetData {
  creator: CardPerson;
  chainId: number;
  size: number;
  held: number;
  complete: boolean;
  tokenIds: string[];
  missing: { tokenId: string; title: string | null; imageUrl: string | null; imageUrls: string[]; postType: string | null }[];
}

export interface CardBadge {
  creator: CardPerson;
  chainId: number;
  size: number;
  earnedAt: string;
}

export interface CardBinder {
  address: string;
  cards: TradingCardData[];
  sets: CardSetData[];
  badges: CardBadge[];
}

export interface TradeCard {
  tokenId: string;
  amount: number;
  title: string | null;
  imageUrl: string | null;
  imageUrls: string[];
  postType: string | null;
  creator: CardPerson | null;
  gone: boolean;
}

export interface CardTrade {
  orderHash: string;
  chainId: number;
  direction: "in" | "out";
  status: "open" | "done" | "declined" | "cancelled" | "expired";
  from: CardPerson;
  to: CardPerson;
  /** What the sender gives (the receiver gets it). */
  give: TradeCard;
  /** What the sender asks for (the receiver gives it). */
  get: TradeCard;
  endTime: string;
  createdAt: string;
  fillTxHash: string | null;
  components?: OrderComponents;
  signature?: string;
}

async function asViewer() {
  const token = await getAuthToken().catch(() => null);
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  return { isAuthRequired: false, quiet: true, headers } as const;
}

export const cardsApi = {
  binder: async (address: string) => apiClient.fetch<CardBinder>(`/cards/${address.toLowerCase()}`, await asViewer()),
  /** Just how many cards someone holds, for the profile tab badge. */
  count: async (address: string) => apiClient.fetch<{ address: string; count: number }>(`/cards/${address.toLowerCase()}/count`, await asViewer()),
  trades: () => apiClient.fetch<{ items: CardTrade[] }>("/cards/trades", { quiet: true }),
  create: (body: { chainId: number; to: string; components: OrderComponents; signature: string }) =>
    apiClient.fetch<{ trade: CardTrade }>("/cards/trades", { method: "POST", body }),
  accept: (orderHash: string, txHash: string) =>
    apiClient.fetch<{ status?: string; pending?: boolean }>(`/cards/trades/${orderHash}/accept`, { method: "POST", body: { txHash }, quiet: true }),
  decline: (orderHash: string) => apiClient.fetch<{ status: string }>(`/cards/trades/${orderHash}/decline`, { method: "POST", body: {} }),
  cancel: (orderHash: string) => apiClient.fetch<{ status: string }>(`/cards/trades/${orderHash}/cancel`, { method: "POST", body: {} }),
};

const DAY = 24 * 60 * 60;
const TRADE_DAYS = 7;

function collectionFor(chainId: number): string {
  const address = (STREAM_COLLECTION_CONTRACT_ADDRESSES as Record<number, string | undefined>)[chainId];
  if (!address) throw new Error("Cards are not available on this chain yet");
  return address.toLowerCase();
}

/** The order a card trade signs: my `give` card for their `get` card, sent back to me. */
export function buildCardSwap(args: {
  from: string;
  chainId: number;
  give: { tokenId: string; amount: number };
  get: { tokenId: string; amount: number };
  counter: string;
}): OrderComponents {
  const collection = collectionFor(args.chainId);
  const now = Math.floor(Date.now() / 1000);
  const from = args.from.toLowerCase();
  return {
    offerer: from,
    zone: ethers.constants.AddressZero.toLowerCase(),
    offer: [
      { itemType: ItemType.ERC1155, token: collection, identifierOrCriteria: String(args.give.tokenId), startAmount: String(args.give.amount), endAmount: String(args.give.amount) },
    ],
    consideration: [
      {
        itemType: ItemType.ERC1155,
        token: collection,
        identifierOrCriteria: String(args.get.tokenId),
        startAmount: String(args.get.amount),
        endAmount: String(args.get.amount),
        recipient: from,
      },
    ],
    orderType: 0,
    startTime: String(now - 60),
    endTime: String(now + TRADE_DAYS * DAY),
    zoneHash: ethers.constants.HashZero,
    salt: ethers.BigNumber.from(ethers.utils.randomBytes(16)).toString(),
    conduitKey: ethers.constants.HashZero,
    counter: args.counter,
  };
}

/** Offer one of my cards for one of theirs: one-time market approval, then a signature. Nothing moves yet. */
export async function offerCardTrade(
  s: Signer,
  args: { to: string; chainId: number; give: { tokenId: string; amount: number }; get: { tokenId: string; amount: number } },
): Promise<CardTrade> {
  assertChain(s, args.chainId);
  await ensureNftApproval(s, collectionFor(args.chainId));
  const components = buildCardSwap({ from: s.account, chainId: args.chainId, give: args.give, get: args.get, counter: await counterOf(s.account, args.chainId) });
  const signature = await signOrder(s, components);
  const { trade } = await cardsApi.create({ chainId: args.chainId, to: args.to.toLowerCase(), components, signature });
  return trade;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Accept a trade offered to me: one Seaport transaction swaps both cards. */
export async function acceptCardTrade(s: Signer, trade: CardTrade): Promise<string> {
  if (!trade.components || !trade.signature) throw new Error("This trade is no longer open");
  assertChain(s, trade.chainId);
  await ensureNftApproval(s, collectionFor(trade.chainId));
  const seaport = await buildContract(s.provider, SEAPORT_ABI, SEAPORT_ADDRESS, true);
  if (!seaport) throw new Error("Wallet not ready");
  const hash = await sent(
    await writeContractAA(
      seaport,
      "fulfillOrder",
      [{ parameters: toOrderParameters(trade.components), signature: trade.signature }, ethers.constants.HashZero],
      { context: "card-trade" },
    ),
  );
  // The server reads both cards back off the receipt, then tells the sender.
  for (let i = 0; i < 8 && hash; i++) {
    const r = await cardsApi.accept(trade.orderHash, hash).catch(() => ({ pending: true }));
    if (!r?.pending) break;
    await pause(2500);
  }
  return hash;
}

/** Withdraw a trade I sent: cancelled on Seaport first so it can never be filled later. */
export async function cancelCardTrade(s: Signer, trade: CardTrade): Promise<void> {
  if (trade.components && trade.status === "open") {
    assertChain(s, trade.chainId);
    const seaport = await buildContract(s.provider, SEAPORT_ABI, SEAPORT_ADDRESS, true);
    if (!seaport) throw new Error("Wallet not ready");
    await sent(await writeContractAA(seaport, "cancel", [[trade.components]], { context: "card-trade-cancel" }));
  }
  await cardsApi.cancel(trade.orderHash);
}
