/**
 * Mine
 * ====
 * The Market's Mine tab (web: components/app/fractions/MineTab): everything of
 * yours on the market in one place, NFTs and fractions side by side. Owned
 * (fractions you hold, and the NFTs in your wallet), Created (what you
 * minted), For sale (your open fraction asks and NFT listings) and On auction
 * (your live auctions).
 *
 * Open trades with a clock on them sit above every part, so a delivery window
 * cannot run out while you look at another one.
 */
import { fractionPostNumber } from "../../libs/fractionPostNumber";
import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import Icon from "../ui/Icon";
import { DeHubLoader } from "../DeHubLoader";
import { KitButton, PageEmpty, PageSection, PageTabs, ThemeIcon } from "../page/PageKit";
import NftTile from "../NftMarket/NftTile";
import SettlementRail from "./SettlementRail";
import PortfolioTab from "./PortfolioTab";
import { collect } from "../../services/collect.service";
import { nftMarket, listingPostTokenId, type NftTarget } from "../../services/nft-market.service";
import { useFractionWallet, useMyListings, TOTAL_FRACTIONS } from "../../hooks/useFractionMarket";
import { useFractionPortfolio, livePositions, type PortfolioPosition } from "../../hooks/useFractionPortfolio";
import { formatCount } from "../../libs/format-count";

export type MinePart = "owned" | "created" | "selling" | "auctions";
const PARTS: MinePart[] = ["owned", "created", "selling", "auctions"];
export const asMinePart = (v: unknown): MinePart | null =>
  typeof v === "string" && (PARTS as string[]).includes(v) ? (v as MinePart) : null;

interface GridItem {
  key: string;
  name: string;
  image: string | null;
  postTokenId?: string;
  chainId: number;
  label?: string;
  price?: { amount: string; decimals: number; symbol: string } | null;
  dimmed?: boolean;
  onPress: () => void;
}

/** Two across, the NFT market's own grid. `inset`: its own 16pt gutters (off inside a PageSection, which has them). */
function Grid({ items, tileWidth, inset = true }: { items: GridItem[]; tileWidth: number; inset?: boolean }) {
  const rows: (GridItem | null)[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push([items[i], items[i + 1] ?? null]);
  return (
    <View style={[styles.grid, inset && styles.pad]}>
      {rows.map((row, r) => (
        <View key={r} style={styles.gridRow}>
          {row.map((n, i) =>
            n ? (
              <NftTile
                key={n.key}
                compact
                artWidth={tileWidth}
                name={n.name}
                image={n.image}
                postTokenId={n.postTokenId}
                chainId={n.chainId}
                price={n.price}
                priceLabel={n.label}
                dimmed={n.dimmed}
                onPress={n.onPress}
              />
            ) : (
              <View key={`pad${i}`} style={styles.spacer} />
            ),
          )}
        </View>
      ))}
    </View>
  );
}

interface Props {
  initialPart?: MinePart | null;
  onSignIn: () => void;
  onOpenPost: (tokenId: string) => void;
  onOpenNft: (n: NftTarget) => void;
  /** The NFT market's Yours view: every NFT in your wallet. */
  onOpenWallet: () => void;
  /** The NFT market's maker, to finish an unminted creation or make one. */
  onOpenMaker: () => void;
  onSell: (position: PortfolioPosition) => void;
  onSend: (position: PortfolioPosition) => void;
}

export default function MineView({ initialPart, onSignIn, onOpenPost, onOpenNft, onOpenWallet, onOpenMaker, onSell, onSend }: Props) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const tile2 = Math.ceil((screenW - 32 - 12) / 2);
  const wallet = useFractionWallet();
  const [part, setPart] = useState<MinePart>(initialPart ?? "owned");

  const portfolio = useFractionPortfolio(wallet, { enabled: !!wallet && part !== "owned" });
  const fractionListings = useMyListings(wallet);
  // Same key as the market's maker, so both share one list.
  const creations = useQuery({
    queryKey: ["nft-creations", wallet || null],
    queryFn: () => collect.creations(),
    enabled: !!wallet,
    staleTime: 15_000,
  });
  const nftListings = useQuery({
    queryKey: ["nft-market", "my-listings", wallet],
    queryFn: () => nftMarket.orders({ kind: "listing", maker: wallet, status: "active", limit: 60 }),
    enabled: !!wallet,
    staleTime: 20_000,
  });
  const auctions = useQuery({
    queryKey: ["nft-market", "auctions", "seller", wallet],
    queryFn: () => collect.auctions({ seller: wallet, limit: 40 }),
    enabled: !!wallet,
    staleTime: 30_000,
  });

  const fractionAsks = fractionListings.data ?? [];
  const nftOrders = nftListings.data?.items ?? [];
  const liveAuctions = auctions.data?.items ?? [];
  const sellingCount = fractionAsks.length + nftOrders.length;

  // Created: NFTs made in the market's maker, then posts you minted that are
  // not already in that list.
  const created = useMemo<GridItem[]>(() => {
    const out: GridItem[] = [];
    const seen = new Set<string>();
    for (const c of creations.data?.items ?? []) {
      seen.add(String(c.tokenId));
      out.push({
        key: `c:${c.tokenId}`,
        name: c.name,
        image: c.image,
        postTokenId: String(c.tokenId),
        chainId: c.chainId,
        dimmed: c.minting,
        label: c.minted
          ? (c.supply === 1 ? t("collect.oneOfOne", { defaultValue: "1 of 1" }) : t("collect.copiesPill", { copies: formatCount(c.supply), defaultValue: "{{copies}} copies" }))
          : c.minting ? t("nftCreate.minting", { defaultValue: "Minting…" }) : t("nftCreate.finish", { defaultValue: "Finish minting" }),
        onPress: () => {
          if (c.minted && c.contract) onOpenNft({ chainId: c.chainId, contract: c.contract, tokenId: String(c.tokenId), name: c.name, image: c.image });
          else if (!c.minting) onOpenMaker();
        },
      });
    }
    for (const p of livePositions(portfolio.data ?? [])) {
      if (!p.isCreator || seen.has(String(p.tokenId))) continue;
      seen.add(String(p.tokenId));
      const number = fractionPostNumber(p.title, p.tokenId);
      out.push({
        key: `p:${p.chainId}:${p.tokenId}`,
        name: p.title?.trim() || t("fractions.postNumber", { id: p.tokenId }),
        image: p.imageUrl,
        postTokenId: String(p.tokenId),
        chainId: p.chainId,
        label: [number, `${p.balance} / ${TOTAL_FRACTIONS}`].filter(Boolean).join(" · "),
        onPress: () => onOpenPost(String(p.tokenId)),
      });
    }
    return out;
  }, [creations.data, portfolio.data, t, onOpenNft, onOpenMaker, onOpenPost]);

  if (!wallet) {
    return (
      <PageEmpty
        icon="wallet"
        title={t("fractions.mineSignIn", { defaultValue: "Sign in to see your NFTs and fractions" })}
        action={<KitButton label={t("screens.signIn")} onPress={onSignIn} />}
      />
    );
  }

  const loader = (
    <View style={styles.loader}>
      <DeHubLoader size={48} />
    </View>
  );
  // A list that could not be read says so, with a way to try again, instead
  // of passing for an empty one.
  const failed = (icon: string, retry: () => unknown) => (
    <PageEmpty
      icon={icon}
      title={t("common.failedToLoad")}
      action={<KitButton variant="quiet" label={t("common.retry")} onPress={() => void retry()} />}
    />
  );
  // Created and On auction scroll on their own; Owned and For sale ride the
  // portfolio's scroll, which already carries the rail.
  const ownScroll = (children: React.ReactNode) => (
    <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 96 }} showsVerticalScrollIndicator={false}>
      <View style={styles.pad}>
        <SettlementRail />
      </View>
      {children}
    </ScrollView>
  );

  return (
    <View style={styles.root}>
      {/* flexGrow: 0, or the sideways tab row stretches down the screen. */}
      <View style={styles.tabsWrap}>
        <PageTabs
          size="sm"
          value={part}
          onChange={setPart}
          tabs={[
            { id: "owned", label: t("fractions.mineOwned", { defaultValue: "Owned" }) },
            { id: "created", label: t("fractions.mineCreated", { defaultValue: "Created" }) },
            { id: "selling", label: t("fractions.forSaleTab", { defaultValue: "For sale" }), count: sellingCount || undefined },
            { id: "auctions", label: t("fractions.mineOnAuction", { defaultValue: "On auction" }), count: liveAuctions.length || undefined },
          ]}
        />
      </View>

      {part === "owned" ? (
        <PortfolioTab
          part="owned"
          onSignIn={onSignIn}
          onOpenPost={onOpenPost}
          onSell={onSell}
          onSend={onSend}
          header={
            /* NFTs live in the wallet, one chain at a time: the market's Yours view lists them. */
            <View style={styles.pad}>
              <Pressable onPress={onOpenWallet} accessibilityRole="button" style={({ pressed }) => pressed && styles.pressed}>
                <View style={styles.linkRow}>
                  <ThemeIcon icon="nfts" size={28} />
                  <View style={styles.linkMain}>
                    <Text style={styles.linkTitle} numberOfLines={1}>{t("fractions.mineWalletNfts", { defaultValue: "NFTs in your wallet" })}</Text>
                    <Text style={styles.linkHint} numberOfLines={1}>{t("fractions.mineWalletNftsHint", { defaultValue: "See, list and sell what you hold on each chain" })}</Text>
                  </View>
                  <Icon name="ChevronRight" size={16} color="#808089" />
                </View>
              </Pressable>
            </View>
          }
        />
      ) : null}

      {part === "created"
        ? ownScroll(
            (creations.isLoading || portfolio.isLoading) && !created.length ? loader : creations.isError && !created.length ? failed("nfts", creations.refetch) : created.length ? (
              <Grid items={created} tileWidth={tile2} />
            ) : (
              <PageEmpty
                icon="nfts"
                title={t("fractions.mineNoneCreated", { defaultValue: "Nothing minted yet" })}
                body={t("fractions.noneHeldHint")}
                action={<KitButton label={t("fractions.create", { defaultValue: "Create" })} onPress={onOpenMaker} />}
              />
            ),
          )
        : null}

      {part === "selling" ? (
        (nftListings.isLoading || fractionListings.isLoading) && !sellingCount ? ownScroll(loader) : nftListings.isError && !sellingCount ? ownScroll(failed("stores", nftListings.refetch)) : sellingCount ? (
          <PortfolioTab
            part="listed"
            onSignIn={onSignIn}
            onOpenPost={onOpenPost}
            onSell={onSell}
            onSend={onSend}
            footer={
              nftOrders.length ? (
                <PageSection title={t("fractions.mineNftListings", { defaultValue: "NFTs listed" })}>
                  <Grid
                    inset={false}
                    tileWidth={tile2}
                    items={nftOrders.map((o) => ({
                      key: o.orderHash,
                      name: o.nftName || `#${o.tokenId}`,
                      image: o.nftImage,
                      postTokenId: listingPostTokenId(o),
                      chainId: o.chainId,
                      price: { amount: o.price, decimals: o.currencyDecimals, symbol: o.currencySymbol },
                      onPress: () => onOpenNft({ chainId: o.chainId, contract: o.contract, tokenId: o.tokenId, name: o.nftName, image: o.nftImage }),
                    }))}
                  />
                </PageSection>
              ) : null
            }
          />
        ) : ownScroll(
          <PageEmpty
            icon="stores"
            title={t("fractions.mineNoneForSale", { defaultValue: "Nothing of yours is for sale" })}
            body={t("fractions.mineNoneForSaleHint", { defaultValue: "List fractions from Owned, or an NFT from your wallet." })}
          />,
        )
      ) : null}

      {part === "auctions"
        ? ownScroll(
            auctions.isLoading ? loader : auctions.isError && !liveAuctions.length ? failed("nfts", auctions.refetch) : liveAuctions.length ? (
              <Grid
                tileWidth={tile2}
                items={liveAuctions.map((a) => ({
                  key: a.id,
                  name: a.nftName || `#${a.tokenId}`,
                  image: a.nftImage,
                  chainId: a.chainId,
                  price: { amount: a.topBid ?? a.startPrice, decimals: a.currencyDecimals, symbol: a.currencySymbol },
                  onPress: () => onOpenNft({ chainId: a.chainId, contract: a.contract, tokenId: a.tokenId, name: a.nftName, image: a.nftImage }),
                }))}
              />
            ) : (
              <PageEmpty
                icon="nfts"
                title={t("fractions.mineNoAuctions", { defaultValue: "No auctions running" })}
                body={t("fractions.mineNoAuctionsHint", { defaultValue: "Start one from any NFT you own." })}
              />
            ),
          )
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  tabsWrap: { marginBottom: 8, flexGrow: 0 },
  pad: { paddingHorizontal: 16 },
  loader: { alignItems: "center", paddingVertical: 32 },
  grid: { gap: 12 },
  gridRow: { flexDirection: "row", gap: 12 },
  spacer: { flex: 1 },
  pressed: { opacity: 0.85 },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 4,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },
  linkMain: { flex: 1, minWidth: 0, gap: 2 },
  linkTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  linkHint: { color: "#A1A1AA", fontSize: 12 },
});
