import { apiClient } from "../libs/api.client";

/**
 * App tokens: DHB held as a balance on Riftn instead of on a chain. Everyone
 * opened with the DHB they held and staked at launch; after that only in-app
 * moves change it. Sending one never touches a chain. Mirrors web
 * src/lib/api/dehub/app-tokens.ts.
 */

export interface AppTokensConfig {
  enabled: boolean;
  symbol: string;
  deposits: boolean;
  staking?: boolean;
  /** The ads balance can be paid from the app balance. */
  adsTopup?: boolean;
  /** Subscriptions and gifted subscriptions are paid from the app balance. */
  subscriptions?: boolean;
  /** Usernames, accounts and paid groups, channels and events are paid from the app balance. */
  markets?: boolean;
  /** Texts and channel moves take a Tokens receipt; the web functions say so themselves. */
  payRiftn?: boolean;
  /** Contributing to the DAO takes Tokens, and votes count what was given that way. */
  dao?: boolean;
}

export interface AppTokenPerson {
  address: string;
  username?: string;
  displayName?: string;
  avatarImageUrl?: string;
}

export interface AppTokenEntry {
  receipt?: { contract: string; id: string };
  kind: "opening" | "send" | "receive" | "spend" | "refund" | "deposit" | "adjust" | "reward" | "stake" | "unstake";
  /** Signed decimal string: "-12.5" left, "12.5" arrived. */
  amount: string;
  purpose?: string;
  note?: string;
  counterparty?: AppTokenPerson;
  at: string;
}

export interface AppTokensAccount {
  symbol: string;
  balance: string;
  staked?: string;
  /** The team has frozen this balance: nothing can leave it for now. */
  held?: boolean;
  entries: AppTokenEntry[];
}

export interface AppTokenStakeRequest {
  direction: "stake" | "unstake";
  amount: string;
  key: string;
}

export interface AppTokenStakeResult {
  ok: true;
  balance: string;
  staked: string;
}

export function moveAppTokenStake(input: AppTokenStakeRequest): Promise<AppTokenStakeResult> {
  return apiClient.post("/app-tokens/staking", input);
}

export interface AppTokenStakingStats {
  symbol: string;
  /** Decimal string, everyone's staked tokens. */
  totalStaked: string;
  stakers: number;
}

export function getAppTokenStakingStats(): Promise<AppTokenStakingStats> {
  return apiClient.fetch<AppTokenStakingStats>("/app-tokens/staking/stats", { isAuthRequired: false, quiet: true });
}

export function getAppTokensConfig(): Promise<AppTokensConfig> {
  return apiClient.fetch<AppTokensConfig>("/app-tokens/config", { isAuthRequired: false, quiet: true });
}

/** What was contributed to the DAO in Tokens. Amounts are decimal strings. */
export interface DaoTokenContributions {
  balance: string;
  contributors: { address: string; amount: string; count: number; lastAt: string }[];
  recent: { id: string; from: string; amount: string; at: string }[];
}

export function getDaoTokenContributions(): Promise<DaoTokenContributions> {
  return apiClient.fetch<DaoTokenContributions>("/app-tokens/dao", { isAuthRequired: false, quiet: true });
}

export function getMyAppTokens(): Promise<AppTokensAccount> {
  return apiClient.get<AppTokensAccount>("/app-tokens/me");
}

/** The 30 movements before this moment, for the rest of the history. */
export async function getOlderAppTokenEntries(before: string): Promise<AppTokensAccount["entries"]> {
  return (await apiClient.get<AppTokensAccount>(`/app-tokens/me?before=${encodeURIComponent(before)}`)).entries;
}

/** What the signed-in affiliate has been paid from their invites' fees (20% direct, 5% secondary). */
export interface AffiliateTokenEarnings {
  symbol: string;
  l1: string;
  l2: string;
  total: string;
  l1UsdCents: number;
  l2UsdCents: number;
}

export function getMyAffiliateEarnings(): Promise<AffiliateTokenEarnings> {
  return apiClient.fetch<AffiliateTokenEarnings>("/app-tokens/affiliate-earnings", { quiet: true });
}

export function findAppTokenRecipient(to: string): Promise<AppTokenPerson> {
  return apiClient.fetch<AppTokenPerson>("/app-tokens/recipient", { params: { to }, quiet: true });
}

/** `key` is made once per attempt and reused on a retry, so a retry never sends twice. */
export function sendAppTokens(input: {
  to: string; amount: string; key: string; purpose?: string; ref?: string; note?: string;
}): Promise<{ ok: true; balance: string; to: AppTokenPerson }> {
  return apiClient.post("/app-tokens/send", input);
}

/**
 * Tip a post, a comment, a Build request or a comment under one, a Public Chat line or a profile from
 * the app balance. The server picks who is paid (post creator, comment author,
 * the request's poster, the line's writer); `to` only counts for a profile tip. Same `key` on a retry, so a tip is never paid twice.
 */
export function tipWithAppTokens(input: {
  tokenId?: string; commentId?: string; requestId?: string; requestCommentId?: string; chatMessageId?: string; to?: string; amount: string; key: string;
  /** A live gift: what it plays and the line read out, if the API records it in the room. */
  selectedTier?: string; message?: string;
  /** The sender's own recording of that line, from uploadTipVoice. */
  voice?: string;
  /** The stage its host is tipped in: everyone in it sees the gift. */
  stageId?: string;
}): Promise<{ ok: true; balance: string; amount: string; to: string; receipt: string }> {
  return apiClient.post("/app-tokens/tip", input);
}

/** One Build request's tips, as the server sees them. */
export interface RequestTips {
  /** The poster has enough Shipped builds, and takes tips. */
  open: boolean;
  /** Tokens it has received. */
  total: number;
  /** The viewer has tipped it. */
  mine: boolean;
  /** Only on the viewer's own requests. */
  shipped?: number;
}

export function getRequestTips(ids: string[], signedIn: boolean): Promise<{ needed: number; requests: Record<string, RequestTips> }> {
  return apiClient.fetch("/app-tokens/request-tips", { params: { ids: ids.join(",") }, isAuthRequired: signedIn, quiet: true });
}

/** What the comments under one Build request have received. Comments nobody tipped are left out. */
export function getRequestCommentTips(request: string, signedIn: boolean): Promise<{ comments: Record<string, { total: number; mine: boolean }> }> {
  return apiClient.fetch("/app-tokens/request-comment-tips", { params: { request }, isAuthRequired: signedIn, quiet: true });
}

export type TokenEntryKind = "community" | "event";

/** Pay the one-off price to get into a group, channel or event. A repeat never pays twice. */
export function payTokenEntry(input: { kind: TokenEntryKind; id: string; expected: string }): Promise<{ ok: true; receipt: string; amount: string; balance: string }> {
  return apiClient.post("/app-tokens/entry", input);
}

/**
 * Unlock a pay-per-view post with RIFT from the app balance. The server reads
 * the price and creator from the post and charges one viewer once per post.
 */
export function payPpvWithAppTokens(tokenId: string | number): Promise<{
  ok: true; unlocked: true; tokenId: number; balance: string; amount?: string; already?: boolean;
}> {
  return apiClient.post("/app-tokens/ppv", { tokenId: String(tokenId) });
}


/**
 * Hold a post's bounty from the app balance. The server reads the reward and
 * the number of viewers and commenters from the post and charges once.
 */
export function fundBountyWithAppTokens(tokenId: string | number): Promise<{
  ok: true; tokenId: number; already: boolean; perPerson: string; viewers: number; commenters: number; amount: string; balance: string;
}> {
  return apiClient.post("/app-tokens/bounty", { tokenId: String(tokenId) });
}

/**
 * Fractions market. Before a seller sends fractions for an offer, the buyer's
 * tokens are held, so an accepted offer can always be paid. Refused when the
 * buyer is short (code BUYER_SHORT) or the caller doesn't hold the fractions.
 */
export function holdFractionOffer(offerId: string): Promise<{
  ok: true; state: "held" | "free"; micros: number; amount: string; already?: boolean;
}> {
  return apiClient.post("/app-tokens/fraction-trade/hold", { offerId });
}

/** Pay a fractions trade waiting on payment, from the offer's hold or the buyer's balance. Once per trade. */
export function payFractionTradeWithAppTokens(tradeId: string): Promise<{
  ok: true; tradeId: string; already: boolean; amount: string; receipt: string; balance: string;
}> {
  return apiClient.post("/app-tokens/fraction-trade/pay", { tradeId });
}

/** Where an order goes, field by field. Items made to order need it this way. */
export interface ShopRecipient {
  name: string; address1: string; address2: string; city: string; state: string; zip: string; country: string;
}

/**
 * Buy a Shop item with the app balance. The server prices it the same way the
 * checkout quote does; `tokens` is what the buyer was shown, and a different
 * price now is refused rather than charged. `key` makes a double tap one order.
 * `pending` = tokens held, the order is still being written (or handed back).
 */
export function buyShopItemWithAppTokens(body: {
  listingId: string; variantId?: string | null; tokenId?: string | null; shippingAddress?: string; recipient?: ShopRecipient; notes?: string;
  tokens: number; key: string;
}): Promise<{ ok: true; state: "paid" | "pending"; orderId?: string; amount: string; balance: string; already?: boolean }> {
  return apiClient.post("/app-tokens/shop/buy", {
    ...body,
    variantId: body.variantId ?? undefined,
    tokenId: body.tokenId ?? undefined,
  });
}

/** Which of these fractions trades are paid in tokens (public). */
export function getPaidFractionTrades(ids: string[]): Promise<{ paid: Record<string, { amount: string; paidAt?: string }> }> {
  if (!ids.length) return Promise.resolve({ paid: {} });
  return apiClient.fetch("/app-tokens/fraction-trade/paid", {
    params: { ids: ids.slice(0, 100).join(",") }, isAuthRequired: false, quiet: true,
  });
}

export interface AppBountySlot { seats: number; paid: number; mine: boolean }
/** Likes and follows wait out a 24 h hold before paying; `held` counts those waiting. */
export interface AppBountyHeldSlot extends AppBountySlot { held: number; myReleaseAt?: string }
export interface AppBountyStatus {
  tokenId: number; perPerson: number; endsAt: string; ended: boolean; viewer: AppBountySlot; commentor: AppBountySlot;
  /** Absent from servers older than like/follow bounties. */
  liker?: AppBountyHeldSlot; follower?: AppBountyHeldSlot;
}

/** How much of a post's in-app bounty is paid out, and whether the signed-in person got theirs. */
export function getAppBountyStatus(tokenId: string | number, signedIn: boolean): Promise<AppBountyStatus> {
  const id = encodeURIComponent(String(tokenId));
  return apiClient.get(signedIn ? `/app-tokens/bounty/${id}/me` : `/app-tokens/bounty/${id}`);
}

/** A DHB number as the exact decimal string the server reads (up to 6 decimals). */
/**
 * Turn in-app tokens into Studio credits for one AI job (1 token = $0.001,
 * the paywall's price). Keyed, so a retry never charges twice.
 */
export function appTokensToAiCredits(tokens: number, key: string): Promise<{ ok: true; tokens: number; usdMicros: number }> {
  return apiClient.post("/subscription-credits/from-app-tokens", { tokens, key });
}

/**
 * Add to the ads balance from the app balance: 1,000 tokens = $1. `key` makes a
 * double tap one payment. `pending` = tokens held, the balance follows shortly.
 */
export function topUpAdsWithAppTokens(body: { usd: number; key: string }): Promise<{
  ok: true; state: "paid" | "pending"; usd: number; amount: string; balance: string; already?: boolean;
}> {
  return apiClient.post("/app-tokens/ads/topup", body);
}

/** Buy one lot of subtitle time for lives. The same `key` never pays twice. */
export function payLiveCaptions(body: { streamId: string; tokens: number; key: string }): Promise<{ leftSec: number }> {
  return apiClient.post("/live-captions/pay", body, { isAuthRequired: true });
}

export function toTokenAmount(value: number): string {
  return (Math.floor(value * 1e6) / 1e6).toFixed(6).replace(/\.?0+$/, "");
}

export function newAppTokenKey(): string {
  return `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
