/**
 * List some of your fractions of a post at a fixed price.
 *
 * The cap is read live off the collection contract, less what is already on
 * the book under your address, and the server re-checks both before the row
 * is written. Listing fractions you no longer hold is the fastest way to turn
 * this market into a scam report, so it is checked twice on purpose.
 */
import { FractionPostName } from "./FractionPostNumber";
import React, { useEffect, useMemo, useState } from "react";
import { Pressable, Text, TextInput, View, StyleSheet, type ScrollView } from "react-native";
import { useTranslation } from "react-i18next";
import { DhbCoin } from "../common/DhbCoin";
import { SheetScrollView } from "../ui/DraggableSheet";
import Icon from "../ui/Icon";
import {
  FractionSheetFrame,
  Note,
  NumberField,
  Panel,
  PanelRow,
  PrimaryButton,
  QuantityPicker,
  sheetStyles,
} from "./SheetParts";
import { fmt } from "./fractionFormat";
import { toastSuccess } from "../../libs/toast";
import { useCreateListing, type PostSnapshot } from "../../hooks/useFractionCheckout";
import { useFractionBalance } from "../../hooks/useFractionPortfolio";
import { TOTAL_FRACTIONS, useFractionListings, useFractionWallet } from "../../hooks/useFractionMarket";
import { useTokenPrices } from "../../hooks/useStores";
import { WholeSaleForm } from "./WholeSaleSheet";
import SendFractionsSheet, { type SendTarget } from "./SendFractionsSheet";
import PageContentSkeleton from "../common/PageContentSkeleton";

export interface SellTarget {
  tokenId: string;
  chainId: number;
  post: PostSnapshot;
}

interface Props {
  target: SellTarget | null;
  onClose: () => void;
}

// The modal already lifts above the keyboard and reserves the bottom inset.
// Only the fields shrink. Keep the primary action out of the scroll content.
function SellLayout({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  const scroll = React.useRef<ScrollView>(null);
  const footerHeight = React.useRef(0);
  const revealInput = () => {
    const input = TextInput.State.currentlyFocusedInput();
    if (input) scroll.current?.scrollResponderScrollNativeHandleToKeyboard(input, footerHeight.current + 12, true);
  };
  return (
    <View style={styles.sheet}>
      <SheetScrollView
        ref={scroll}
        style={styles.scroll}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        nestedScrollEnabled
        onLayout={() => requestAnimationFrame(revealInput)}
      >
        {children}
      </SheetScrollView>
      {action && (
        <View style={styles.footer} onLayout={event => { footerHeight.current = event.nativeEvent.layout.height; }}>
          {action}
        </View>
      )}
    </View>
  );
}

const SellFractionsSheet: React.FC<Props> = ({ target, onClose }) => {
  const { t } = useTranslation();
  const wallet = useFractionWallet();
  const [quantity, setQuantity] = useState(0);
  const [price, setPrice] = useState("");
  const createListing = useCreateListing();
  // "Give away free" lists at price 0: people claim, you approve each one.
  const [free, setFree] = useState(false);
  const [maxEach, setMaxEach] = useState("");
  // "Whole post": all 1,000 fractions as one lot, fixed price or auction.
  const [whole, setWhole] = useState(false);
  // "Send to a member": hands the same post over to the send sheet, which
  // stays open after this sheet closes.
  const [sending, setSending] = useState<SendTarget | null>(null);
  const { data: balance, isLoading: loadingBalance } = useFractionBalance(target?.tokenId, target?.chainId);
  const { data: listings = [] } = useFractionListings(target?.tokenId);
  const { data: prices } = useTokenPrices();
  const dhbUsd = prices?.DHB ?? 0;

  const alreadyListed = useMemo(
    () =>
      listings
        .filter((l) => l.seller_address.toLowerCase() === wallet)
        .reduce((sum, l) => sum + (l.quantity - l.filled_quantity), 0),
    [listings, wallet],
  );
  const held = balance ?? 0;
  const sellable = Math.max(0, held - alreadyListed);
  const canWhole = held >= TOTAL_FRACTIONS && alreadyListed === 0;

  // The cheapest ask on this post's book — the closest thing to a spot price.
  const floorPrice = useMemo(() => {
    const asks = listings
      .filter((l) => l.quantity - l.filled_quantity > 0 && l.price_per_fraction > 0)
      .map((l) => l.price_per_fraction);
    return asks.length ? Math.min(...asks) : null;
  }, [listings]);

  // Seed once per opened post, and again when the balance first lands. A
  // tenth of what you hold is a sensible first sale that does not dump a whole
  // position because the slider was dragged too far.
  useEffect(() => {
    if (!target) return;
    setQuantity(sellable > 0 ? Math.max(1, Math.floor(sellable / 10)) : 0);
    setPrice(floorPrice ? String(floorPrice) : "");
    setFree(false);
    setMaxEach("");
    setWhole(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.tokenId, balance === undefined]);

  const sendSheet = <SendFractionsSheet target={sending} onClose={() => setSending(null)} />;
  if (!target) return sending ? sendSheet : null;

  const prc = free ? 0 : parseFloat(price) || 0;
  const total = quantity * prc;
  const isValid = quantity > 0 && quantity <= sellable && (free || prc > 0);
  const busy = createListing.isPending;

  const handleSubmit = async () => {
    if (!isValid) return;
    const result = await createListing
      .mutateAsync({
        tokenId: target.tokenId,
        quantity,
        pricePerFraction: prc,
        chainId: target.chainId,
        post: target.post,
        maxPerPerson: free ? parseInt(maxEach, 10) || undefined : undefined,
      })
      .catch(() => null);
    if (!result) return;
    toastSuccess(
      free
        ? t("fractions.giveawayListed", { count: quantity })
        : t("fractions.listedToast", { count: quantity, price: prc }),
    );
    onClose();
  };

  const header = (
    <>
      <View style={styles.grabber} />
      <Text style={styles.title}>{t("fractions.sellFractions")}</Text>
      <FractionPostName title={target.post.title} tokenId={target.tokenId} />
    </>
  );
  let wholeForm: React.ReactNode;
  let body: React.ReactNode;
  let action: React.ReactNode;
  if (loadingBalance) {
    body = <PageContentSkeleton section count={3} style={{ paddingHorizontal: 0, paddingVertical: 12 }} />;
  } else if (balance === null) {
    body = <Note warn text={t("fractions.balanceReadFailed")} />;
  } else if (sellable === 0) {
    body = (
      <Text style={sheetStyles.center}>
        {held === 0 ? t("fractions.dontHoldAnyOfPost") : t("fractions.allAlreadyListed", { count: held })}
      </Text>
    );
  } else {
    const modes = (
        <View style={styles.modes} accessibilityRole="tablist">
          {[false, true].map((isFree) => {
            const on = !whole && free === isFree;
            return (
              <Pressable
                key={String(isFree)}
                onPress={() => { setWhole(false); setFree(isFree); }}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={styles.modeTap}
              >
                <View style={[styles.mode, on && styles.modeOn]}>
                  <Icon name={isFree ? "Gift" : "Tag"} size={15} color={on ? "#FFFFFF" : "#A1A1AA"} />
                  <Text style={[styles.modeText, on && styles.modeTextOn]}>
                    {isFree ? t("fractions.modeFree") : t("fractions.modeSell")}
                  </Text>
                </View>
              </Pressable>
            );
          })}
          {canWhole && (
            <Pressable
              onPress={() => { setWhole(true); setFree(false); }}
              accessibilityRole="tab"
              accessibilityState={{ selected: whole }}
              style={styles.modeTap}
            >
              <View style={[styles.mode, whole && styles.modeOn]}>
                <Icon name="Hammer" size={15} color={whole ? "#FFFFFF" : "#A1A1AA"} />
                <Text style={[styles.modeText, whole && styles.modeTextOn]}>
                  {t("wholeSale.tab", { defaultValue: "Whole post" })}
                </Text>
              </View>
            </Pressable>
          )}
        </View>
    );
    if (whole) {
      wholeForm = (
        <WholeSaleForm
          tokenId={target.tokenId} chainId={target.chainId} post={target.post} onDone={onClose}
          layout={(fields, submit) => (
            <SellLayout action={submit}>{header}{modes}{fields}</SellLayout>
          )}
        />
      );
    } else {
      body = (
        <>
          <QuantityPicker
            label={t("fractions.howMany")}
            hint={
              t("fractions.availableCount", { count: sellable }) +
              (alreadyListed > 0 ? t("fractions.alsoAlreadyListed", { count: alreadyListed }) : "")
            }
            value={quantity}
            max={sellable}
            onChange={setQuantity}
            disabled={busy}
          />
          <View style={styles.presets}>
            {[0.25, 0.5, 1].map((f) => (
              <Pressable
                key={f}
                style={styles.preset}
                onPress={() => setQuantity(Math.max(1, Math.floor(sellable * f)))}
                accessibilityRole="button"
              >
                <Text style={styles.presetText}>{f === 1 ? t("fractions.all") : `${f * 100}%`}</Text>
              </Pressable>
            ))}
          </View>

          {modes}

          {!free && (
          <NumberField
            label={t("fractions.pricePerFraction")}
            value={price}
            onChange={setPrice}
            decimal
            unit={<DhbCoin size={16} />}
            right={
              floorPrice !== null ? (
                <Pressable onPress={() => setPrice(String(floorPrice))} hitSlop={8} accessibilityRole="button">
                  <Text style={sheetStyles.link}>{t("fractions.matchFloor", { price: fmt(floorPrice, 4) })}</Text>
                </Pressable>
              ) : null
            }
          />
          )}

          {free && (
            <NumberField
              label={t("fractions.maxPerPerson")}
              value={maxEach}
              onChange={(v) => setMaxEach(v.replace(/\D/g, "").slice(0, 4))}
              placeholder={t("fractions.noMax")}
            />
          )}

          <Panel>
            <PanelRow label={t("fractions.shareOfPost")}>
              <Text style={sheetStyles.value}>{((quantity / TOTAL_FRACTIONS) * 100).toFixed(1)}%</Text>
            </PanelRow>
            <PanelRow label={t("fractions.youReceive")} strong>
              {free ? (
                <Text style={sheetStyles.valueStrong}>{t("fractions.freeBadge")}</Text>
              ) : (
                <>
                  <DhbCoin size={15} />
                  <Text style={sheetStyles.valueStrong}>{fmt(total)}</Text>
                </>
              )}
            </PanelRow>
            {dhbUsd > 0 && total > 0 && <Text style={sheetStyles.sub}>≈ ${fmt(total * dhbUsd)}</Text>}
          </Panel>

          <Text style={sheetStyles.footnote}>{free ? t("fractions.freeListNote") : t("fractions.listingFreeNote")}</Text>

          <PrimaryButton
            secondary
            icon="Send"
            label={t("fractions.giftTitle")}
            onPress={() => {
              const next: SendTarget = {
                tokenId: target.tokenId,
                chainId: target.chainId,
                post: target.post,
                presetQuantity: quantity > 0 ? Math.min(quantity, sellable) : undefined,
              };
              onClose();
              // iOS drops a second modal shown while the first is still closing.
              setTimeout(() => setSending(next), 350);
            }}
            disabled={busy}
          />
        </>
      );
      action = (
        <PrimaryButton
          icon={free ? "Gift" : "Tag"}
          label={
            busy
              ? t("fractions.listingInProgress")
              : free
                ? t("fractions.giveNFree", { count: quantity })
                : t("fractions.listNFractions", { count: quantity })
          }
          onPress={handleSubmit}
          loading={busy}
          disabled={!isValid}
        />
      );
    }
  }

  return (
    <>
      <FractionSheetFrame visible={!!target} onClose={onClose} busy={busy}>
        {wholeForm ?? <SellLayout action={action}>{header}{body}</SellLayout>}
      </FractionSheetFrame>
      {sendSheet}
    </>
  );
};

const styles = StyleSheet.create({
  sheet: { flexShrink: 1, minHeight: 0 },
  scroll: { flexShrink: 1, minHeight: 0 },
  body: { paddingHorizontal: 18, paddingVertical: 12, gap: 14 },
  grabber: { alignSelf: "center", width: 38, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.22)" },
  title: { color: "#FFFFFF", fontSize: 19, fontWeight: "700" },
  footer: { flexShrink: 0, paddingHorizontal: 16, paddingVertical: 6 },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  preset: {
    flexGrow: 1,
    flexBasis: 76,
    minHeight: 48,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },
  presetText: { color: "#D4D4D8", fontSize: 12, fontWeight: "600", textAlign: "center" },
  modes: {
    flexWrap: "wrap",
    flexDirection: "row",
    gap: 4,
    padding: 4,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },
  modeTap: { flexGrow: 1, flexBasis: 104 },
  // Fill on an inner View: Pressable fills get repainted by the controls pass.
  mode: {
    minHeight: 48,
    paddingVertical: 8,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 8,
  },
  modeOn: { backgroundColor: "rgba(255,255,255,0.15)" },
  modeText: { color: "#A1A1AA", fontSize: 13, fontWeight: "600", textAlign: "center", flexShrink: 1 },
  modeTextOn: { color: "#FFFFFF" },
});

export default SellFractionsSheet;
