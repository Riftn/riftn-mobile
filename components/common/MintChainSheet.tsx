/**
 * Pick where a published post goes on-chain, with what each chain costs right
 * now. Port of web's MintChainSheet.
 *
 * Prices come from GET /mint_fee, the same quote the mint charges, so the
 * number on the button is the number taken. A sponsored (local) wallet pays
 * the quoted fee, gas included; an external wallet sends the mint itself and
 * pays only the gas.
 */
import React, { useEffect, useState } from "react";
import EditionOptions from "../Collect/EditionOptions";
import type { EditionChoice } from "../../services/nft.service";
import { getDefaultChainId } from '../../libs/defaultChain';
import { ActivityIndicator, Image, Pressable, Text, View, type StyleProp, type TextStyle } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useQueries } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import { ScreenNames } from "../../navigation/ScreenNames";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { useThemeRootStyle } from "../../context/ThemeContext";
import { chainIcons, supportedChainIdsForMinting } from "../../config/constants";
import { TIP_CHAIN_NAMES } from "../../libs/tip-funding";
import { mintTakesCoins, ownGasChain } from "../../libs/own-gas";
import { getAuthMethod } from "../../libs/auth.utils";
import { getMintFee, type MintFeeQuoteResponse } from "../../services/nft.service";
import { useMintStorage } from "../../hooks/useMintStorage";
import MintHomeAllowance, { MintHomeAllowanceLine } from "./MintHomeAllowance";
import type { PostQuotaStatus } from "../../services/post-quota.service";

const usd = (n?: number) =>
  n == null || !Number.isFinite(n) ? null : n < 0.01 ? "< $0.01" : `$${n.toFixed(2)}`;

const tokens = (n: number, symbol: string) =>
  `${n >= 1 ? n.toLocaleString(undefined, { maximumFractionDigits: 2 }) : Number(n.toPrecision(3))} ${symbol}`;

type T = TFunction;

export function describeCost(quote: MintFeeQuoteResponse, sponsored: boolean, t: T): { primary: string; secondary: string; amount?: string } | null {
  if (sponsored && !quote.ownGas) {
    if (!quote.chargeable || !(quote.amount > 0)) {
      return { primary: t("mintChain.free", { defaultValue: "Free" }), secondary: t("mintChain.gasCovered", { defaultValue: "Gas covered by Riftn" }) };
    }
    const dollars = usd(quote.retailUsd);
    return {
      primary: tokens(quote.amount, quote.symbol),
      secondary: dollars
        ? t("mintChain.feeIncludesGas", { defaultValue: "≈ {{usd}}, gas included", usd: dollars }).replace(/≈\s*(?=<)/, "")
        : t("mintChain.gasIncluded", { defaultValue: "Gas included" }),
    };
  }
  const dollars = usd(quote.gasCostUsd);
  if (!dollars) return null;
  return {
    // "≈ < $0.01" says it twice.
    primary: t("mintChain.gasOnly", { defaultValue: "≈ {{usd}} gas", usd: dollars }).replace(/≈\s*(?=<)/, ""),
    amount: quote.gasCost != null && quote.gasSymbol ? tokens(quote.gasCost, quote.gasSymbol) : undefined,
    secondary: quote.gasCost != null && quote.gasSymbol
      ? t("mintChain.paidFromWallet", { defaultValue: "{{amount}} from your wallet", amount: tokens(quote.gasCost, quote.gasSymbol) })
      : t("mintChain.paidFromWalletPlain", { defaultValue: "Paid from your wallet" }),
  };
}

/** Said before the button, on networks where Riftn does not pay the fee. */
export function OwnFeeLine({ chainId, style }: { chainId: number | null; style?: StyleProp<TextStyle> }) {
  const { t } = useTranslation();
  const chain = ownGasChain(chainId);
  if (!chain) return null;
  return (
    <Text className="text-white text-sm" style={style} testID="own-fee">
      {t("mintChain.ownFee", { defaultValue: "You pay the network fee on {{chain}}.", chain: chain.name })}
    </Text>
  );
}

interface Props {
  visible: boolean;
  onClose: () => void;
  /** The chain the post was published on; picked first. */
  defaultChainId?: number;
  isMinting?: boolean;
  /** `edition` is the creator's copies and resale royalties. */
  onConfirm: (chainId: number, edition: EditionChoice) => void;
  /** Posts with a reward pool mint the default edition. */
  hideEdition?: boolean;
  /** Override for previews; otherwise read from the sign-in method. */
  sponsored?: boolean;
  /** Override for previews; otherwise read from the creator's allowance. */
  homeAllowance?: Pick<PostQuotaStatus, "mintsPerDay" | "homeMintsRemaining">;
  /** Sheet title; "Mint post" when left out. */
  title?: string;
  /** Not a post (NFT market Create): no home-feed mint allowance line. */
  hideAllowance?: boolean;
  /** Lives and videos also pay their first year of storage. */
  postType?: string;
  /** Override for previews; otherwise read from the server. */
  storageTokens?: number;
  /** Only these chains (the NFT market trades on a few). */
  onlyChains?: readonly number[];
  /** Open the copies and royalties box straight away. */
  editionOpen?: boolean;
  /** What the creator already chose before this sheet opened. */
  initialEdition?: EditionChoice;
}

export default function MintChainSheet({ visible, onClose, defaultChainId, isMinting, onConfirm, sponsored: sponsoredOverride, homeAllowance, hideEdition, title, hideAllowance, onlyChains, editionOpen, initialEdition, postType, storageTokens: storageOverride }: Props) {
  const [edition, setEdition] = useState<{ value: EditionChoice; valid: boolean }>({ value: {}, valid: true });
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const rootStyle = useThemeRootStyle();
  const allChains = supportedChainIdsForMinting as number[];
  const chains = onlyChains ? allChains.filter((c) => onlyChains.includes(c)) : allChains;
  const fallback = chains.includes(Number(defaultChainId)) ? Number(defaultChainId) : (chains.includes(getDefaultChainId()) ? getDefaultChainId() : chains[0]);
  const [selected, setSelected] = useState(fallback);
  const [sessionSponsored, setSponsored] = useState(false);
  const sponsored = sponsoredOverride ?? sessionSponsored;

  useEffect(() => {
    if (!visible) return;
    setSelected(fallback);
    getAuthMethod().then(({ method }) => setSponsored(method === "local")).catch(() => {});
  }, [visible, fallback]);

  const quotes = useQueries({
    queries: chains.map((chainId) => ({
      queryKey: ["mint-fee", chainId],
      queryFn: () => getMintFee(chainId),
      enabled: visible,
      staleTime: 55_000,
      refetchInterval: visible ? 60_000 : (false as const),
    })),
  });

  const storage = useMintStorage(postType, visible && storageOverride == null);
  const storageTokens = storageOverride ?? storage.quote?.tokens;
  const storagePrice = storageTokens ? t("mintStorage.tokens", { defaultValue: "{{amount}} tokens", amount: storageTokens.toLocaleString() }) : null;
  const short = !!storage.quote && !storage.quote.enough;
  const blocked = isMinting || storage.loading || (!short && !storage.failed && !hideEdition && !edition.valid);
  const press = () => {
    if (short) {
      onClose();
      navigation.navigate(ScreenNames.Dpay, { initialTab: "buy" });
    } else if (storage.failed) storage.retry();
    else onConfirm(selected, { ...(hideEdition ? {} : edition.value), storageTokens });
  };

  const selectedIndex = chains.indexOf(selected);
  const selectedQuote = quotes[selectedIndex]?.data;
  const selectedCost = selectedQuote ? describeCost(selectedQuote, sponsored, t) : null;
  const selectedName = TIP_CHAIN_NAMES[selected] ?? "";

  return (
    <GlassModal visible={visible} onClose={isMinting ? () => {} : onClose} presentation="bottom" scrollable>
      <View style={[{ paddingHorizontal: 16, paddingBottom: 28, gap: 12 }, rootStyle]} testID="mint-chain-sheet">
        <View style={{ alignItems: "center", paddingTop: 12 }}>
          <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.2)" }} />
        </View>
        <View style={{ gap: 4 }}>
          <Text className="text-white text-lg font-semibold">{title ?? t("mintChain.title", { defaultValue: "Mint post" })}</Text>
          <Text className="text-white/60 text-sm">
            {sponsored ? "" : `${t("mintChain.paidFromWalletPlain", { defaultValue: "Paid from your wallet" })}. `}
            {t("mintChain.subtitle", { defaultValue: "Prices are live and update every minute." })}
          </Text>
        </View>

        <View style={{ gap: 8 }} accessibilityRole="radiogroup">
          {chains.map((chainId, i) => {
            const q = quotes[i];
            const cost = q?.data ? describeCost(q.data, sponsored, t) : null;
            const isSelected = chainId === selected;
            return (
              <Pressable
                key={chainId}
                onPress={() => !isMinting && setSelected(chainId)}
                accessibilityRole="radio"
                accessibilityState={{ checked: isSelected }}
                className={isSelected ? "border border-white/25" : "border border-white/10"}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  borderRadius: 12,
                  backgroundColor: isSelected ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.05)",
                }}
              >
                <Image source={chainIcons[chainId]} style={{ width: 32, height: 32, borderRadius: 8 }} />
                <Text className="text-white font-medium" style={{ flex: 1 }} numberOfLines={1}>
                  {TIP_CHAIN_NAMES[chainId] ?? String(chainId)}
                </Text>
                <View style={{ alignItems: "flex-end" }}>
                  {q?.isLoading ? (
                    <View style={{ height: 14, width: 64, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.1)" }} />
                  ) : cost ? (
                    <>
                      <Text className="text-white text-sm font-semibold">{cost.primary}</Text>
                      <Text className="text-white/60 text-xs">{cost.amount ?? cost.secondary}</Text>
                    </>
                  ) : (
                    <Text className="text-white/60 text-xs">{t("mintChain.priceUnavailable", { defaultValue: "Price unavailable" })}</Text>
                  )}
                </View>
                <View style={{ width: 20, alignItems: "center" }}>
                  {isSelected && <Icon name="Check" size={18} color="#fff" />}
                </View>
              </Pressable>
            );
          })}
        </View>

        {storagePrice || storage.failed ? (
          <View style={{ gap: 4, paddingHorizontal: 14, paddingVertical: 4 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              <Text className="text-white text-sm">{t("mintStorage.year", { defaultValue: "Storage for 1 year" })}</Text>
              <Text className="text-white text-sm font-semibold">{storagePrice ?? t("mintChain.priceUnavailable", { defaultValue: "Price unavailable" })}</Text>
            </View>
            <Text className="text-white/70 text-xs">{t("mintStorage.terms", { defaultValue: "Pays for 1 year. After that, you need Premium and a new payment each year to keep posting." })}</Text>
            {short ? <Text className="text-white text-sm">{t("postFile.short")}</Text> : null}
          </View>
        ) : null}

        {!hideEdition && visible ? (
          <EditionOptions value={initialEdition ?? edition.value} onChange={(value, valid) => setEdition({ value, valid })} disabled={isMinting} defaultOpen={editionOpen} />
        ) : null}

        {hideAllowance ? null : homeAllowance ? (
          <MintHomeAllowanceLine quota={homeAllowance} style={{ textAlign: "center" }} />
        ) : (
          <MintHomeAllowance enabled={visible} style={{ textAlign: "center" }} />
        )}

        <OwnFeeLine chainId={sponsored ? selected : null} style={{ textAlign: "center" }} />

        <Pressable
          onPress={blocked ? undefined : press}
          accessibilityRole="button"
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            paddingVertical: 14,
            borderRadius: 10,
            backgroundColor: "#FFFFFF",
            opacity: blocked ? 0.6 : 1,
          }}
        >
          {isMinting && <ActivityIndicator size="small" color="#000" />}
          <Text style={{ color: "#000", fontSize: 14, fontWeight: "600" }}>
            {short ? t("postFile.getTokens") : storage.failed ? t("common.retry") : selectedCost
              ? t("mintChain.confirmWithCost", { defaultValue: "Mint on {{chain}} · {{cost}}", chain: selectedName, cost: storagePrice && sponsored && !selectedQuote?.ownGas && !mintTakesCoins(selectedQuote) ? storagePrice : [selectedCost.primary, storagePrice].filter(Boolean).join(" + ") })
              : t("mintChain.confirm", { defaultValue: "Mint on {{chain}}", chain: selectedName })}
          </Text>
        </Pressable>
      </View>
    </GlassModal>
  );
}
