import { Platform } from "react-native";
import { apiClient } from "./api.client";

/**
 * Buying Token packs in the App Store (StoreKit 2) and Google Play (Play
 * Billing). One shape for both stores:
 *
 *   packs from the server -> store price -> store purchase -> the store's
 *   signed receipt goes to the server -> server credits Tokens -> the app
 *   finishes (iOS) or consumes (Android) the purchase.
 *
 * A purchase is only finished once the server has accepted it, so a pack paid
 * for while offline or with the app killed is credited on the next launch
 * (`settleUnfinishedTokenPurchases`).
 *
 * Fails closed: in a build without the native purchase code (an OTA reaches
 * older binaries too), in tests and on web, `TOKEN_STORE_AVAILABLE` is false
 * and no buy button is drawn.
 */

export type TokenStoreName = "apple" | "google";

type ApplePurchase = { id: string; token: string; productId: string; signedTransaction: string; status?: string };
type GooglePurchase = { productId: string; purchaseToken: string; originalJson: string; signature: string; state: string; status?: string };

type AppleBridge = {
  tokenPackPrices(ids: string[]): Promise<Record<string, string>>;
  buyTokenPack(id: string, token: string): Promise<ApplePurchase & { status: string }>;
  unfinishedTokenPurchases(): Promise<ApplePurchase[]>;
  finishTokenPurchase(id: string): Promise<void>;
  addListener(event: "onTokenPurchase", cb: (p: ApplePurchase) => void): { remove(): void };
};
type GoogleBridge = {
  prices(ids: string[]): Promise<Record<string, string> | null>;
  buy(id: string, accountId: string): Promise<Partial<GooglePurchase> & { status: string }>;
  unfinished(): Promise<GooglePurchase[] | null>;
  consume(purchaseToken: string): Promise<boolean>;
  addListener(event: "onTokenPurchase", cb: (p: GooglePurchase) => void): { remove(): void };
};

function load<T>(name: string, fn: string): T | null {
  try {
    const mod = require("expo-modules-core").requireOptionalNativeModule(name);
    return mod && typeof mod[fn] === "function" ? (mod as T) : null;
  } catch {
    return null;
  }
}

const apple: AppleBridge | null = Platform.OS === "ios" ? load<AppleBridge>("RiftnMediaBridge", "buyTokenPack") : null;
const google: GoogleBridge | null = Platform.OS === "android" ? load<GoogleBridge>("PlayBilling", "buy") : null;

/** True when this build can sell Token packs through its store. */
export const TOKEN_STORE_AVAILABLE = Boolean(apple || google);
export const TOKEN_STORE: TokenStoreName | null = apple ? "apple" : google ? "google" : null;

export interface TokenPack {
  productId: string;
  tokens: string;
}

export interface TokenPackCatalogue {
  packs: TokenPack[];
  appleAccountToken: string;
  googleAccountId: string;
}

export function getTokenPacks(): Promise<TokenPackCatalogue> {
  return apiClient.fetch<TokenPackCatalogue>("/app-tokens/store/packs", { quiet: true });
}

/** Local store prices ("£0.99"), keyed by product id. Packs the store doesn't sell are missing. */
export async function getTokenPackPrices(ids: string[]): Promise<Record<string, string>> {
  try {
    if (apple) return (await apple.tokenPackPrices(ids)) ?? {};
    if (google) return (await google.prices(ids)) ?? {};
  } catch {
    /* store unreachable: no prices, no buy buttons */
  }
  return {};
}

export type TokenBuyResult =
  | { status: "credited"; tokens: string }
  | { status: "pending" | "cancelled" | "held" | "unavailable" | "error" };

type ServerAnswer = { ok: true; status: "credited" | "already" | "held" | "pending" | "refunded"; tokens: string };

// Never finish or consume an order on an incomplete server response.
function confirmed(answer: ServerAnswer): ServerAnswer {
  if (answer?.ok === true && typeof answer.tokens === "string") {
    if (["credited", "already"].includes(answer.status) && /^[1-9]\d*$/.test(answer.tokens)) return answer;
    if (["held", "refunded"].includes(answer.status) && answer.tokens === "0") return answer;
    if (answer.status === "already" && answer.tokens === "0") return { ...answer, status: "refunded" };
  }
  return { ok: true, status: "pending", tokens: "0" };
}

async function reportApple(p: ApplePurchase): Promise<ServerAnswer> {
  const answer = confirmed(await apiClient.post<ServerAnswer>("/app-tokens/store/apple", { signedTransaction: p.signedTransaction }));
  if (answer.status !== "pending") await apple!.finishTokenPurchase(p.id);
  return answer;
}

async function reportGoogle(p: GooglePurchase): Promise<ServerAnswer> {
  const answer = confirmed(await apiClient.post<ServerAnswer>("/app-tokens/store/google", {
    originalJson: p.originalJson, signature: p.signature,
  }));
  if (answer.status !== "pending") await google!.consume(p.purchaseToken);
  return answer;
}

function toResult(answer: ServerAnswer): TokenBuyResult {
  if (answer.status === "credited" || answer.status === "already") return { status: "credited", tokens: answer.tokens };
  if (answer.status === "held") return { status: "held" };
  if (answer.status === "pending") return { status: "pending" };
  return { status: "error" };
}

/** Buy one pack for the signed-in account. Resolves after the server has credited it. */
export async function buyTokenPack(pack: TokenPack, catalogue: TokenPackCatalogue): Promise<TokenBuyResult> {
  if (apple) {
    const result = await apple.buyTokenPack(pack.productId, catalogue.appleAccountToken);
    if (result.status === "pending") return { status: "pending" };
    if (result.status === "cancelled") return { status: "cancelled" };
    if (result.status !== "purchased") return { status: "error" };
    return toResult(await reportApple(result));
  }
  if (google) {
    const result = await google.buy(pack.productId, catalogue.googleAccountId);
    if (result.status === "cancelled") return { status: "cancelled" };
    if (result.status === "unavailable") return { status: "unavailable" };
    if (result.status === "pending") return { status: "pending" };
    if (result.status !== "purchased" || !result.originalJson) return { status: "error" };
    return toResult(await reportGoogle(result as GooglePurchase));
  }
  return { status: "unavailable" };
}

/**
 * Report every paid-but-unfinished pack that belongs to this account (the app
 * was closed mid-purchase, or a pending payment cleared later). Returns how
 * many were credited.
 */
export async function settleUnfinishedTokenPurchases(catalogue: TokenPackCatalogue): Promise<number> {
  let credited = 0;
  try {
    if (apple) {
      for (const p of await apple.unfinishedTokenPurchases()) {
        if (p.token !== catalogue.appleAccountToken) continue;
        const answer = await reportApple(p).catch(() => null);
        if (answer?.status === "credited") credited++;
      }
    }
    if (google) {
      for (const p of (await google.unfinished()) ?? []) {
        if (!p.originalJson.includes(catalogue.googleAccountId)) continue;
        const answer = await reportGoogle(p).catch(() => null);
        if (answer?.status === "credited") credited++;
      }
    }
  } catch {
    /* store unreachable: try again next time */
  }
  return credited;
}

/** Fires when the store reports a pack outside a buy call (Ask to Buy approved, pending payment cleared). */
export function onStoreTokenPurchase(cb: () => void): () => void {
  const sub = apple?.addListener("onTokenPurchase", cb) ?? google?.addListener("onTokenPurchase", cb);
  return () => sub?.remove();
}
