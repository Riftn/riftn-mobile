import { useSyncExternalStore } from "react";
/**
 * What the App Store build leaves out.
 *
 * One codebase ships to both stores, and Apple's rules are the stricter set:
 * the iOS listing is declared as carrying no sexual content or nudity, and
 * guideline 3.1.1 forbids buying an in-app digital unlock with anything but
 * Apple's own purchase flow. Rather than fork the app, the iOS build hides
 * those surfaces behind the flags below. Android and the website are
 * untouched.
 *
 * Hiding is only half of it. The API clamps mature content out of every
 * response to an iOS client on its own (it reads the `X-Platform` header
 * `libs/api.client.ts` sends), so a reviewer probing the network sees the
 * same thing the screen shows. These flags cover what the client alone
 * decides: the composer switch, the settings toggle, and the DHB purchase
 * buttons.
 *
 * `Platform.OS` rather than a build-time env var, deliberately: an OTA update
 * reaches both stores from one bundle, so the split has to be decided on the
 * device, not at build time.
 */
import { Platform } from "react-native";

/** True in the build that goes through Apple review. */
export const IS_APP_STORE_BUILD = Platform.OS === "ios";

/**
 * Whether the viewer may mark a post mature, or opt in to seeing mature
 * posts. Off on iOS: the API never serves one there anyway, so a switch that
 * says otherwise would be lying.
 */
export const MATURE_CONTENT_ENABLED = !IS_APP_STORE_BUILD;

/**
 * Whether any crypto-backed commerce or reward action is available in the
 * App Store build. Off on iOS: that includes purchases of creator plans, AI
 * generation, ad credit, paid posting, PPV, bounties, tips, staking, token
 * purchases and marketplace checkout. Previously acquired access may still
 * be rendered by read-only content APIs, but iOS never offers a purchase,
 * claim, earn or outbound web-buy action. Free gameplay and the use of
 * server-granted badge allowances must not be gated by this purchase flag.
 */
export const DIGITAL_PURCHASES_ENABLED = !IS_APP_STORE_BUILD;

/**
 * The iOS build that sells Token packs through Apple's own In-App Purchase
 * (StoreKit `buyTokenPack`, native code from 1.21.0). There, Tokens are an
 * in-app currency bought through Apple, so features paid in Tokens (tips,
 * unlocks, shop, staking, bounties...) are allowed under guideline 3.1.1.
 * Older iOS binaries reached by an OTA lack the function and stay gated.
 */
export const IOS_TOKEN_STORE: boolean = IS_APP_STORE_BUILD && (() => {
  try {
    const bridge = require("expo-modules-core").requireOptionalNativeModule("RiftnMediaBridge");
    return typeof bridge?.buyTokenPack === "function";
  } catch {
    return false;
  }
})();

/**
 * Whether features paid in in-app Tokens are offered: everywhere but iOS, and
 * on iOS once Tokens can be bought through Apple. Crypto (on-chain buying,
 * trading, bridging, NFT minting) and paying on the website stay behind
 * DIGITAL_PURCHASES_ENABLED.
 */
export const TOKEN_SPENDING_ENABLED = !IS_APP_STORE_BUILD || IOS_TOKEN_STORE;

/**
 * Whether the App Store build may point at the website to pay. Apple allows
 * that link-out on the United States storefront only; everywhere else an iOS
 * screen must not offer an outside purchase at all, not even as a button.
 * Android and web never ask.
 */
export function iosWebPurchaseLinkAllowed(): boolean {
  if (!IS_APP_STORE_BUILD) return false;
  try {
    return storefrontModule()?.storefrontCountry?.() === "USA";
  } catch {
    return false;
  }
}

/**
 * Whether a buy button may be drawn at all: the real flow everywhere but
 * iOS, a link to the website on the US App Store, nothing elsewhere.
 */
export function purchaseOfferVisible(): boolean {
  return DIGITAL_PURCHASES_ENABLED || iosWebPurchaseLinkAllowed();
}


type StorefrontBridge = {
  storefrontCountry?: () => string | null;
  addListener: (name: string, callback: () => void) => { remove(): void };
};

function storefrontModule(): StorefrontBridge | null {
  if (!IS_APP_STORE_BUILD) return null;
  return require("expo-modules-core").requireOptionalNativeModule("RiftnMediaBridge");
}

function watchStorefront(refresh: () => void) {
  const bridge = storefrontModule();
  if (!bridge?.storefrontCountry) return () => {};
  const sub = bridge.addListener("onStorefrontChange", refresh);
  return () => sub.remove();
}

export function usePurchaseOfferVisible(): boolean {
  return useSyncExternalStore(watchStorefront, purchaseOfferVisible, purchaseOfferVisible);
}

export function useWebPurchaseLinkAllowed(): boolean {
  return useSyncExternalStore(watchStorefront, iosWebPurchaseLinkAllowed, iosWebPurchaseLinkAllowed);
}
