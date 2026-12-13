import { useTranslation as _useCopy } from 'react-i18next';
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
/**
 * Stream Shop Overlay
 * ===================
 * Viewer-facing shopping for a live stream, mirroring the web rail:
 *
 *  - a card for whatever the host has put "on air", floating above the chat
 *  - a bag button opening the full list
 *  - a checkout sheet that quotes server-side and pays in DHB
 *
 * Rendered inside the player rather than routed to. A `transparentModal` screen
 * leaves the surface below visible but NOT interactive (CardStack gives it
 * `activityState = 1`), which would freeze the stream's chat and reactions
 * behind an open shop. RN's own `<Modal>` is fine — it is in-screen.
 *
 * Prices shown here are display only; the amount actually signed for comes from
 * the live-checkout quote taken when the sheet opens.
 */

import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import React, { memo, useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  ScrollView,
  ActivityIndicator,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import SmartImage from "../common/SmartImage";
import { storageImage } from "../../libs/cdnImage";
import ShoppingBag from "lucide-react-native/dist/esm/icons/shopping-bag";
import { X } from "../ui/cut-icons";
import Package from "lucide-react-native/dist/esm/icons/package";
import {
  useStreamProducts,
  useLiveCheckout,
  effectivePrice,
  PaidButUnconfirmedError,
} from "../../hooks/useStreamShopping";
import type { StreamProduct, StreamProductListing, LiveQuote } from "../../hooks/useStreamShopping";
import { useERC20Contract } from "../../hooks/use-web3";
import { useYieldToWalletUnlock } from "../../hooks/useYieldToWalletUnlock";
import useKeyboard from "../../hooks/useKeyboard";
import { writeContractAA } from "../../libs/aa.write";
import { DHB_ADDRESSESS, ChainId } from "../../config/constants";
import { useUser } from "../../context/AuthContext";
import { storefrontSheet } from "../common/StorefrontGate";
import WhenOpened from "../ui/WhenOpened";
import { TokenAmount } from "../common/TokenAmount";
import { useAppTokens } from "../../hooks/useAppTokens";

/** Below this, say how many are left — urgency is only fair when it's true. */
const LOW_STOCK_THRESHOLD = 10;

/**
 * Prices are never compacted. formatCompactNumber turns 1200 into "1.2K",
 * which is right for viewer counts and wrong for something someone is about to
 * pay — a shopper needs the exact figure.
 */
function money(value: number): string {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  const [intPart, decPart] = (Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2)).split(".");
  // Group the integer part only — grouping the decimals turns 1234.50 into
  // "1,234.5,0".
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return decPart ? `${grouped}.${decPart}` : grouped;
}

function stockLabel(product: StreamProduct, t: TFunction): string | null {
  const stock = product.store_listings?.stock_quantity;
  if (stock === null || stock === undefined) return null;
  if (stock > LOW_STOCK_THRESHOLD) return null;
  return stock === 1 ? t("liveShop.lastOne") : t("liveShop.stockLeft", { count: stock });
}

const Thumb = memo(function Thumb({
  uri,
  size,
  radius = 10,
}: {
  uri?: string;
  size: number;
  radius?: number;
}) {
  return (
    <View
      style={{ width: size, height: size, borderRadius: radius }}
      className="bg-white/10 overflow-hidden items-center justify-center"
    >
      {uri ? (
        <SmartImage source={{ uri: storageImage(uri, size) }} recyclingKey={uri} style={{ width: size, height: size }} contentFit="cover" />
      ) : (
        <Package size={size * 0.4} color="#808089" />
      )}
    </View>
  );
});

function PriceText({ product, className }: { product: StreamProduct; className?: string }) {
  const usd = effectivePrice(product);
  const list = Number(product.store_listings?.price ?? 0);
  const discounted = product.live_price != null && product.live_price < list;
  return (
    <View className="flex-row items-baseline">
      <Text className={className || "text-white font-semibold text-sm"}>
        ${money(usd)}
      </Text>
      {discounted ? (
        <Text className="text-zinc-500 text-[11px] line-through ml-1.5">
          ${money(list)}
        </Text>
      ) : null}
    </View>
  );
}

/** Quote → pay → confirm, in a sheet. */
/**
 * The buy sheet. Exported so the Shop board can reuse it — the quote, the
 * transfer and the confirm are all one path, and a second copy of it is how
 * two surfaces end up disagreeing about what somebody was charged.
 */
function CheckoutSheetInner({
  tokenId,
  listing,
  visible,
  onClose,
  variantId,
}: {
  tokenId: string | number | null | undefined;
  listing: StreamProductListing | null;
  visible: boolean;
  onClose: () => void;
  /** The option (size, colour...) picked on the product screen, if it has options. */
  variantId?: string | null;
}) {
  const { t } = useTranslation();
  const yielded = useYieldToWalletUnlock(visible);
  // Both sheets are edge-to-edge Modals, so Buy now has to clear the nav bar
  // itself. Not while typing an address: the keyboard already lifts it clear.
  const insets = useSafeAreaInsets();
  const { isVisible: kbUp } = useKeyboard();
  const user = useUser() as any;
  const wallet = (user?.walletAddress || user?.address || null) as string | null;
  const dhbAddress = DHB_ADDRESSESS[ChainId.BASE_MAINNET];
  const dhbContract = useERC20Contract(dhbAddress);

  const [quote, setQuote] = useState<LiveQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [shipping, setShipping] = useSurfaceDraft("components/LiveViewer/StreamShopOverlay.tsx:shipping", "", tokenId);
  const [notes, setNotes] = useSurfaceDraft("components/LiveViewer/StreamShopOverlay.tsx:notes", "", tokenId);
  // A transfer that already left the wallet for the quote on screen. While
  // this is set, Buy re-confirms that payment instead of sending another.
  const [paidHash, setPaidHash] = useState<string | null>(null);

  const sendTransfer = useCallback(
    async (to: string, amountWholeTokens: number): Promise<string> => {
      if (!dhbContract) throw new Error(t("liveShop.walletNotReady"));
      // The quote is always a whole number of DHB, and DHB has 18 decimals, so
      // the wei string is the integer with 18 zeros after it. Built as a string
      // rather than with BigInt because nothing else in this app uses BigInt —
      // Hermes support for it depends on the RN version and the Babel target,
      // and this is not the code path to find that out on.
      const units = `${Math.ceil(amountWholeTokens)}${"0".repeat(18)}`;
      const res = await writeContractAA(dhbContract, "transfer", [to, units], {
        context: "live-purchase",
      });
      return res?.hash || "";
    },
    [dhbContract],
  );

  const { getQuote, buy } = useLiveCheckout(tokenId, sendTransfer);
  // Paying from the app balance: show it, and how many more tokens are needed.
  const { data: appTokens } = useAppTokens(!!quote?.payWithTokens);
  const tokenBalance = quote?.payWithTokens && appTokens ? Number(appTokens.balance) : null;
  const tokensShort =
    tokenBalance !== null && Number.isFinite(tokenBalance) && quote
      ? Math.max(0, Math.ceil(quote.dhbAmount - tokenBalance))
      : 0;

  // Re-quote on every open: a stream runs for hours and the host can re-price
  // or sell out mid-broadcast, so a stale quote is not one to charge against.
  useEffect(() => {
    if (!visible || !listing) return;
    let cancelled = false;
    setQuote(null);
    setQuoteError(null);
    setShipping.initialize("");
    setNotes.initialize("");
    // A new quote is a new purchase; any hash held for the old one is spent.
    setPaidHash(null);
    getQuote
      .mutateAsync({ listingId: listing.id, variantId: variantId ?? null })
      .then((q) => {
        if (!cancelled) setQuote(q);
      })
      .catch((err: Error) => {
        if (!cancelled) setQuoteError(err.message);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, listing?.id, variantId, setNotes, setShipping]);

  if (!listing) return null;

  const isSelf = wallet?.toLowerCase() === listing.wallet_address?.toLowerCase();
  const needsShipping = !listing.is_digital;
  const canBuy =
    !!quote &&
    // A freeze must not strand a buyer who has already paid: confirming an
    // existing transfer moves no money, so it stays available.
    (!quote.paymentsFrozen || !!paidHash) &&
    tokensShort === 0 &&
    !isSelf &&
    (!needsShipping || shipping.trim().length > 0) &&
    !buy.isPending;

  const handleBuy = async () => {
    if (!quote) return;
    try {
      await buy.mutateAsync({
        quote,
        shippingAddress: shipping.trim() || undefined,
        notes: notes.trim() || undefined,
        paidTxHash: paidHash ?? undefined,
      });
      setPaidHash(null);
      onClose();
    } catch (err) {
      // useLiveCheckout toasts the reason; the sheet stays open so the buyer
      // can read it and retry without retyping their address.
      //
      // If the DHB already moved, hold the hash. Retrying then re-confirms
      // that payment rather than sending a second full transfer, which is
      // what pressing Buy again used to do.
      if (err instanceof PaidButUnconfirmedError) setPaidHash(err.txHash);
    }
  };

  return (
    <Modal visible={visible && !yielded} transparent animationType="slide" onRequestClose={onClose}>
      {/* The shipping and note inputs sit near the bottom of the sheet; without
          this the keyboard covered them on both platforms (edge-to-edge Android
          ignores adjustResize, iOS never resizes a modal window). */}
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        className="flex-1 justify-end dark-surface bg-black/60"
      >
        <View
          className="bg-zinc-900 rounded-t-3xl border-t border-white/10 px-4 pt-4"
          style={{ paddingBottom: kbUp ? 32 : Math.max(32, insets.bottom + 16) }}
        >
          <View className="flex-row items-center justify-between mb-4">
            <Text className="text-white font-semibold text-base flex-1 mr-3" numberOfLines={1}>
              {quote?.variantLabel ? `${listing.title} · ${quote.variantLabel}` : listing.title}
            </Text>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <X size={20} color="#a1a1aa" />
            </TouchableOpacity>
          </View>

          <ScrollView className="max-h-[420px]" keyboardShouldPersistTaps="handled">
            <View className="flex-row mb-4">
              <Thumb uri={listing.images?.[0]} size={80} radius={14} />
              <View className="flex-1 ml-3 justify-center">
                {quote ? (
                  <>
                    <TokenAmount
                      amount={money(quote.dhbAmount)}
                      size={20}
                      style={{ color: "#FFFFFF", fontSize: 24, fontWeight: "700" }}
                    />
                    <Text className="text-zinc-500 text-xs mt-0.5">
                      ${money(quote.priceUsd)} USD
                    </Text>
                  </>
                ) : quoteError ? (
                  <Text className="text-white/80 text-sm">{quoteError}</Text>
                ) : (
                  <View className="flex-row items-center">
                    <ActivityIndicator size="small" color="#a1a1aa" />
                    <Text className="text-zinc-400 text-sm ml-2">{t("liveShop.gettingPrice")}</Text>
                  </View>
                )}
              </View>
            </View>

            {listing.description ? (
              <Text className="text-zinc-300 text-sm mb-4" numberOfLines={4}>
                {listing.description}
              </Text>
            ) : null}

            {/* DHB is ERC20Pausable and paused right now. Saying so beats
                opening a wallet to spend gas on a guaranteed revert. Read per
                quote, so it clears itself once the token is unpaused. */}
            {quote?.tokensSoon ? (
              <View className="rounded-2xl border border-white/10 bg-white/5 p-3 mb-4">
                <Text className="text-white font-semibold text-xs">
                  {t("stores.tokensSoon", "Paying with tokens opens shortly")}
                </Text>
                <Text className="text-zinc-400 text-xs mt-1">
                  {t("stores.tokensSoonHint", "Nothing has been charged. Please try again in a little while.")}
                </Text>
              </View>
            ) : null}

            {quote?.paymentsFrozen && !quote.tokensSoon ? (
              <View className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 mb-4">
                <Text className="text-amber-300 font-semibold text-xs">
                  {t("liveShop.transfersPaused")}
                </Text>
                <Text className="text-amber-200/80 text-xs mt-1">
                  {t("liveShop.buyingUnavailable")}
                </Text>
              </View>
            ) : null}

            {isSelf ? (
              <View className="rounded-2xl border border-white/10 bg-white/5 p-3 mb-4">
                <Text className="text-zinc-400 text-xs">{t("liveShop.ownListing")}</Text>
              </View>
            ) : null}

            {!isSelf && quote && !quote.paymentsFrozen ? (
              <>
                {needsShipping ? (
                  <View className="mb-3">
                    <Text className="text-zinc-400 text-xs mb-1.5">{t("liveShop.shippingAddress")}</Text>
                    <TextInput
                      value={shipping}
                      onChangeText={setShipping}
                      placeholder={t("liveShop.addressPlaceholder")}
                      placeholderTextColor="#52525b"
                      multiline
                      className="bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm"
                      style={{ minHeight: 72, textAlignVertical: "top" }}
                    />
                  </View>
                ) : null}
                <View className="mb-4">
                  <Text className="text-zinc-400 text-xs mb-1.5">{t("liveShop.noteToSeller")}</Text>
                  <TextInput
                    value={notes}
                    onChangeText={setNotes}
                    placeholder={t("liveShop.notePlaceholder")}
                    placeholderTextColor="#52525b"
                    className="bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm"
                  />
                </View>
                {tokenBalance !== null && Number.isFinite(tokenBalance) ? (
                  <View className="flex-row flex-wrap items-center justify-between mb-4" style={{ gap: 6 }}>
                    <Text className="text-zinc-400 text-xs">
                      {t("stores.yourBalance", "Your balance")}{" "}
                      <TokenAmount amount={money(tokenBalance)} size={12} style={{ color: "#D4D4D8", fontSize: 12 }} />
                    </Text>
                    {tokensShort > 0 ? (
                      <Text className="text-red-400 text-xs font-semibold">
                        {t("stores.needMoreTokens", { defaultValue: "You need {{amount}} more tokens", amount: money(tokensShort) })}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </>
            ) : null}
          </ScrollView>

          <TouchableOpacity
            onPress={handleBuy}
            disabled={!canBuy}
            className={`rounded-2xl py-3.5 items-center justify-center flex-row ${
              canBuy ? "bg-white" : "bg-white/20"
            }`}
          >
            {buy.isPending ? (
              <>
                <ActivityIndicator size="small" color="#09090B" />
                <Text className="text-[#09090B] font-semibold ml-2">{t("liveShop.confirmingPayment")}</Text>
              </>
            ) : (
              <Text className={canBuy ? "text-[#09090B] font-semibold" : "text-white/50 font-semibold"}>
                {paidHash
                  ? t("liveShop.retryConfirmation")
                  : quote?.payWithTokens
                    ? t("stores.payWithTokens", "Pay with tokens")
                    : t("liveShop.buyNow")}
              </Text>
            )}
          </TouchableOpacity>

          {buy.isPending && !quote?.payWithTokens ? (
            <Text className="text-zinc-500 text-[11px] text-center mt-2">
              {t("liveShop.dontClose")}
            </Text>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** The full product list. */
function ProductSheet({
  products,
  visible,
  onClose,
  onSelect,
}: {
  products: StreamProduct[];
  visible: boolean;
  onClose: () => void;
  onSelect: (p: StreamProduct) => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 justify-end dark-surface bg-black/60">
        <View
          className="bg-zinc-900 rounded-t-3xl border-t border-white/10 px-4 pt-4 max-h-[70%]"
          style={{ paddingBottom: Math.max(32, insets.bottom + 16) }}
        >
          <View className="flex-row items-center justify-between mb-4">
            <Text className="text-white font-semibold text-base">{t("liveShop.title")}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <X size={20} color="#a1a1aa" />
            </TouchableOpacity>
          </View>

          <ScrollView>
            {products.map((product) => {
              const label = stockLabel(product, t);
              return (
                <TouchableOpacity
                  key={product.id}
                  onPress={() => onSelect(product)}
                  className="flex-row items-center p-2 mb-2 rounded-2xl border border-white/10 bg-white/5"
                >
                  <Thumb uri={product.store_listings?.images?.[0]} size={56} radius={12} />
                  <View className="flex-1 ml-3">
                    <Text className="text-white text-sm" numberOfLines={1}>
                      {product.store_listings?.title}
                    </Text>
                    <View className="flex-row items-center mt-0.5">
                      <PriceText product={product} />
                      {label ? (
                        <Text className="text-amber-400 text-[10px] font-semibold ml-2 uppercase">
                          {label}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  {product.is_pinned ? (
                    <View className="bg-white rounded px-1.5 py-0.5">
                      <Text className="text-[9px] font-bold text-black uppercase">{t("liveShop.onAir")}</Text>
                    </View>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

interface Props {
  tokenId: string | number | null | undefined;
}

// Memoised: the player re-renders on every chat line and this only takes the
// stream's id, so it has no reason to go round with it.
const StreamShopOverlay = memo(function StreamShopOverlay({ tokenId }: Props) {
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const { sellable, pinned } = useStreamProducts(tokenId);
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [checkoutFor, setCheckoutFor] = useState<StreamProduct | null>(null);

  if (!sellable.length) return null;

  // Dismissal is per-pin: putting something new on air brings the card back,
  // which is the host's cue working rather than a viewer being re-nagged.
  // Held as a value rather than a boolean so the JSX below narrows it — a
  // separate `showPinned` flag leaves `pinned` as StreamProduct | null inside
  // the branch, which strict mode rejects.
  const activePinned = pinned && pinned.id !== dismissedId ? pinned : null;
  const pinnedStock = activePinned ? stockLabel(activePinned, t) : null;

  return (
    <View pointerEvents="box-none">
      {activePinned ? (
        <View className="mx-3 mb-2 flex-row items-center rounded-2xl dark-surface bg-black/70 border border-white/15 p-2">
          <Thumb uri={activePinned.store_listings?.images?.[0]} size={44} />
          <View className="flex-1 mx-2.5">
            <Text className="text-white text-xs font-medium" numberOfLines={1}>
              {activePinned.store_listings?.title}
            </Text>
            <View className="flex-row items-center">
              <PriceText product={activePinned} />
              {pinnedStock ? (
                <Text className="text-amber-400 text-[10px] font-semibold ml-2 uppercase">
                  {pinnedStock}
                </Text>
              ) : null}
            </View>
          </View>
          <TouchableOpacity
            onPress={() => setCheckoutFor(activePinned)}
            // About 32pt tall. Up and down only: the dismiss X sits 6pt to the right.
            hitSlop={{ top: 6, bottom: 6 }}
            className="bg-white rounded-xl px-3.5 py-2"
          >
            <Text className="text-[#09090B] text-xs font-semibold">{t("commandCentre.buy")}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setDismissedId(activePinned.id)}
            hitSlop={8}
            className="ml-1.5 w-6 h-6 items-center justify-center"
          >
            <X size={14} color="#a1a1aa" />
          </TouchableOpacity>
        </View>
      ) : (
        <View className="flex-row justify-end mx-3 mb-2">
          <TouchableOpacity
            onPress={() => setListOpen(true)}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            className="flex-row items-center rounded-xl dark-surface bg-black/70 border border-white/15 px-3 py-2"
          >
            <ShoppingBag size={14} color="#ffffff" />
            <Text className="text-white text-xs font-semibold ml-1.5">{_copy("copy.a0dd21b20df0", { defaultValue: "Shop · " })}{sellable.length}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Neither sheet is built until it is first opened: the checkout sets up
          the wallet contract, drafts and a keyboard listener as it mounts. */}
      <WhenOpened open={listOpen}>
        {() => (
          <ProductSheet
            products={sellable}
            visible={listOpen}
            onClose={() => setListOpen(false)}
            onSelect={(p) => {
              setListOpen(false);
              setCheckoutFor(p);
            }}
          />
        )}
      </WhenOpened>

      <WhenOpened open={!!checkoutFor}>
        {() => (
          <CheckoutSheet
            tokenId={tokenId}
            listing={checkoutFor?.store_listings ?? null}
            visible={!!checkoutFor}
            onClose={() => setCheckoutFor(null)}
          />
        )}
      </WhenOpened>
    </View>
  );
});

export default StreamShopOverlay;

/** Checkout for a stream or post shop item. The App Store build finishes on the web. */
export const CheckoutSheet = storefrontSheet(CheckoutSheetInner, (p) => ({ visible: p.visible, onClose: p.onClose, path: p.tokenId != null ? `/app/post/${p.tokenId}` : "/stores" }));
