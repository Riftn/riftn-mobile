/**
 * My collection
 * =============
 * Everything of yours on the market (web: components/app/fractions/MyCollection):
 * two big tabs, NFTs and Fractions, each with the same four parts. Owned (what
 * you hold, minus what you hid), Created (what you minted, with the same Hide
 * from list), For sale (your open asks and auctions) and Earnings.
 *
 * Trades with a clock on them sit above every part, so a delivery window
 * cannot run out while you look at another one.
 */
import React, { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, useWindowDimensions } from "react-native";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { DeHubLoader } from "../DeHubLoader";
import { DeHubRefreshControl } from "../Feed/DeHubRefreshControl";
import { KitButton, PageEmpty, PageSection, ThemeIcon, useKitColors } from "../page/PageKit";
import { GlowTabs } from "../ui/GlowTabs";
import CollectedGrid from "../NftMarket/CollectedGrid";
import { ChipRow, MarketChip } from "../NftMarket/MarketChips";
import NftTile from "../NftMarket/NftTile";
import { FractionEarnings, NftEarnings } from "./CollectionEarnings";
import { ActionRow } from "./FractionActionsSheet";
import SettlementRail from "./SettlementRail";
import { FractionSheet } from "./SheetParts";
import PortfolioTab from "./PortfolioTab";
import { collect } from "../../services/collect.service";
import { listingPostTokenId, type NftTarget } from "../../services/nft-market.service";
import { useCollectedNfts } from "../../hooks/useCollectedNfts";
import { useMyNftListings } from "../../hooks/useMyNftListings";
import { useFractionWallet, useMyListings, TOTAL_FRACTIONS } from "../../hooks/useFractionMarket";
import { useFractionPortfolio, livePositions, type PortfolioPosition } from "../../hooks/useFractionPortfolio";
import { useHiddenCards } from "../../hooks/useHiddenCards";
import { collectionView, type CollectionKind, type CollectionPart } from "../../libs/collection-view";
import { formatCount } from "../../libs/format-count";
import { fractionPostNumber } from "../../libs/fractionPostNumber";
import { nftAsks } from "../../libs/my-asks";
import { cardKey } from "../../libs/hidden-cards";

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
function Grid({ items, tileWidth, inset = true, onMore }: { items: GridItem[]; tileWidth: number; inset?: boolean; onMore?: (item: GridItem) => void }) {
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
                onMore={onMore ? () => onMore(n) : undefined}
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

/** One of the two big tabs. */
function KindTab({ kind, label, total, active, onPress }: { kind: CollectionKind; label: string; total: string | null; active: boolean; onPress: () => void }) {
  const c = useKitColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      testID={`collection-${kind}`}
      style={({ pressed }) => [styles.kindHit, pressed && styles.pressed]}
    >
      <View style={[styles.kind, { backgroundColor: active ? "rgba(255,255,255,0.14)" : c.chipBg, borderColor: active ? "rgba(255,255,255,0.45)" : c.hairline }]}>
        <ThemeIcon icon={kind} size={24} />
        <Text style={[styles.kindLabel, !active && styles.kindOff]} numberOfLines={1}>{label}</Text>
        {total ? <Text style={styles.kindTotal}>{total}</Text> : null}
      </View>
    </Pressable>
  );
}

interface Props {
  /** The link's params: `tab`, `kind` and `sub`. */
  params?: Record<string, unknown>;
  onSignIn: () => void;
  onOpenPost: (tokenId: string) => void;
  onOpenNft: (n: NftTarget) => void;
  /** The market's maker, to finish an unminted creation or make one. */
  onOpenMaker: (kind: CollectionKind) => void;
  onSell: (position: PortfolioPosition) => void;
  onSend: (position: PortfolioPosition) => void;
}

export default function MyCollection({ params, onSignIn, onOpenPost, onOpenNft, onOpenMaker, onSell, onSend }: Props) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width: screenW } = useWindowDimensions();
  const tile2 = Math.ceil((screenW - 32 - 12) / 2);
  const wallet = useFractionWallet();
  const [{ kind, part }, setView] = useState(() => collectionView(params ?? {}));
  const show = (next: { kind?: CollectionKind; part?: CollectionPart }) => setView((v) => ({ ...v, ...next }));

  const portfolio = useFractionPortfolio(wallet, { enabled: !!wallet, includeWallet: !!wallet });
  const fractionListings = useMyListings(wallet);
  const collected = useCollectedNfts(wallet, !!wallet);
  const { hidden, setHidden } = useHiddenCards(wallet);
  const [createdHidden, setCreatedHidden] = useState(false);
  /** The creation whose menu is open. */
  const [menu, setMenu] = useState<GridItem | null>(null);
  // Same key as the market's maker, so both share one list.
  const creations = useQuery({
    queryKey: ["nft-creations", wallet || null],
    queryFn: () => collect.creations(),
    enabled: !!wallet && part === "created",
    staleTime: 15_000,
  });
  // Owned marks what is for sale, so it reads these too.
  const nftSelling = !!wallet && kind === "nfts" && (part === "selling" || part === "owned");
  const nftListings = useMyNftListings(wallet, nftSelling);
  // A price can be on any page of them; the For sale part pages by itself.
  const { hasNextPage: moreAsks, isFetching: readingAsks, isFetchNextPageError: asksFailed, fetchNextPage: nextAsks } = nftListings;
  useEffect(() => {
    if (part === "owned" && moreAsks && !readingAsks && !asksFailed) void nextAsks();
  }, [part, moreAsks, readingAsks, asksFailed, nextAsks]);
  const auctions = useQuery({
    queryKey: ["nft-market", "auctions", "seller", wallet],
    queryFn: () => collect.auctions({ seller: wallet, limit: 40 }),
    enabled: nftSelling,
    staleTime: 30_000,
  });

  const allPositions = useMemo(() => portfolio.data ?? [], [portfolio.data]);
  const positions = useMemo(() => livePositions(allPositions), [allPositions]);
  // A post held as fractions is not shown again as an NFT.
  const asFractions = useMemo(() => new Set(allPositions.map((p) => cardKey(p))), [allPositions]);
  const nftTotal = collected.items.filter((n) => !n.riftnPost || !asFractions.has(cardKey(n))).length;
  const fractionTotal = positions.filter((p) => !hidden.has(cardKey(p))).length;
  const nftOrders = nftListings.orders;
  const liveAuctions = auctions.data?.items ?? [];
  const asks = useMemo(() => nftAsks((nftListings.data?.pages ?? []).flatMap((page) => page.items), auctions.data?.items ?? []), [nftListings.data, auctions.data]);

  // Created: what was made in the market's maker, then (fractions) the posts
  // you minted that are not already in that list.
  const created = useMemo<GridItem[]>(() => {
    const out: GridItem[] = [];
    const seen = new Set<string>();
    for (const c of creations.data?.items ?? []) {
      seen.add(String(c.tokenId));
      if ((c.creationKind === "fraction") !== (kind === "fractions")) continue;
      out.push({
        key: `c:${c.tokenId}`,
        name: c.name,
        image: c.image,
        postTokenId: String(c.tokenId),
        chainId: c.chainId,
        dimmed: c.minting,
        label: c.minted
          ? (kind === "fractions" ? t("nftCreate.fractionPieces", { pieces: formatCount(TOTAL_FRACTIONS) })
            : c.supply === 1 ? t("collect.oneOfOne", { defaultValue: "1 of 1" }) : t("collect.copiesPill", { copies: formatCount(c.supply), defaultValue: "{{copies}} copies" }))
          : c.minting ? t("nftCreate.minting", { defaultValue: "Minting…" }) : t("nftCreate.finish", { defaultValue: "Finish minting" }),
        onPress: () => {
          if (c.minted && c.contract) onOpenNft({ chainId: c.chainId, contract: c.contract, tokenId: String(c.tokenId), name: c.name, image: c.image });
          else if (!c.minting) onOpenMaker(kind);
        },
      });
    }
    if (kind === "fractions") {
      for (const p of positions) {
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
    }
    return out;
  }, [creations.data, positions, kind, t, onOpenNft, onOpenMaker, onOpenPost]);

  // What you hid from your list is out of sight here too, and waits under Hidden.
  const isHidden = (item: GridItem) => hidden.has(cardKey({ chainId: item.chainId, tokenId: item.postTokenId ?? "" }));
  const createdShown = created.filter((item) => isHidden(item) === createdHidden);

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
    <PageContentSkeleton section shape="tiles" count={4} />
  );
  // A list that could not be read says so, with a way to try again, instead
  // of passing for an empty one.
  const failed = (query: { refetch: () => unknown }) => (
    <PageEmpty
      icon={kind}
      title={t("common.failedToLoad")}
      action={<KitButton variant="quiet" label={t("common.retry")} onPress={() => void query.refetch()} />}
    />
  );
  const nothingForSale = (
    <PageEmpty
      icon="stores"
      title={t("fractions.mineNoneForSale", { defaultValue: "Nothing of yours is for sale" })}
      body={kind === "nfts"
        ? t("fractions.mineNoNftForSaleHint", { defaultValue: "Open an NFT you own to list it or start an auction." })
        : t("fractions.mineNoFractionForSaleHint", { defaultValue: "Press Sell on any fractions you own." })}
    />
  );

  let body: React.ReactNode = null;
  let refreshed: { refetch: () => unknown; isRefetching: boolean } = portfolio;
  if (part === "owned") {
    refreshed = collected;
    body = <View style={styles.pad}><CollectedGrid address={wallet} own manage skip={asFractions} asks={asks} horizontalInset={16} /></View>;
  } else if (part === "earnings") {
    body = kind === "fractions" ? <FractionEarnings me={wallet} onOpenPost={onOpenPost} /> : <NftEarnings me={wallet} onOpenNft={onOpenNft} />;
  } else if (part === "created") {
    refreshed = creations;
    body = (creations.isLoading || (kind === "fractions" && portfolio.isLoading)) && !created.length ? loader
      : creations.isError && !created.length ? failed(creations)
      : created.length ? (
        <View style={styles.created}>
          <ChipRow inset={16}>
            <MarketChip label={t("collected.all", { defaultValue: "All" })} on={!createdHidden} onPress={() => setCreatedHidden(false)} />
            <MarketChip
              label={t("fractions.ownHidden", { defaultValue: "Hidden" })}
              count={created.filter(isHidden).length}
              on={createdHidden}
              onPress={() => setCreatedHidden(true)}
              testID="created-hidden"
            />
          </ChipRow>
          {createdShown.length ? <Grid items={createdShown} tileWidth={tile2} onMore={setMenu} /> : (
            <View style={styles.none}>
              <Text style={styles.noneText}>
                {createdHidden ? t("fractions.ownNoneHidden", { defaultValue: "Nothing hidden" }) : t("fractions.ownNoneMatch", { defaultValue: "None of your fractions here" })}
              </Text>
              {createdHidden ? (
                <Text style={styles.noneHint}>
                  {t("fractions.ownNoneHiddenHint", { defaultValue: "Posts you hide from this list wait here. They leave your profile too, and you still own them." })}
                </Text>
              ) : null}
            </View>
          )}
        </View>
      ) : (
        <PageEmpty
          icon={kind}
          title={t("fractions.mineNoneCreated", { defaultValue: "Nothing minted yet" })}
          action={<KitButton label={t("fractions.create", { defaultValue: "Create" })} onPress={() => onOpenMaker(kind)} />}
        />
      );
  } else if (kind === "fractions") {
    refreshed = fractionListings;
    body = fractionListings.isLoading ? loader : nothingForSale;
  } else {
    refreshed = nftListings;
    body = nftListings.isLoading || auctions.isLoading ? loader
      : nftListings.isError && !nftOrders.length ? failed(nftListings)
      : auctions.isError && !liveAuctions.length ? failed(auctions)
      : nftOrders.length + liveAuctions.length === 0 ? nothingForSale : (
        <>
          {liveAuctions.length ? (
            <PageSection title={t("fractions.mineOnAuction", { defaultValue: "On auction" })}>
              <Grid
                inset={false}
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
            </PageSection>
          ) : null}
          {nftOrders.length ? (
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
              {nftListings.hasNextPage && (
                <KitButton
                  variant="quiet"
                  disabled={nftListings.isFetching}
                  label={nftListings.isFetchNextPageError ? t("common.retry") : t("nftMarket.loadMore", { defaultValue: "Load more" })}
                  onPress={() => void nftListings.fetchNextPage()}
                />
              )}
            </PageSection>
          ) : null}
        </>
      );
  }

  // What you hold and your open asks bring their own scroll and trade rail.
  const portfolioPart = kind === "fractions" && (part === "owned" ? "owned" : part === "selling" && fractionListings.data?.length ? "listed" : null);

  return (
    <View style={styles.root} testID={`my-collection-${kind}-${part}`}>
      <View style={styles.kinds} accessibilityRole="tablist">
        <KindTab
          kind="nfts"
          label={t("nftMarket.shortTitle", { defaultValue: "NFTs" })}
          total={collected.isLoading || portfolio.isLoading ? null : `${formatCount(nftTotal)}${collected.hasNextPage ? "+" : ""}`}
          active={kind === "nfts"}
          onPress={() => show({ kind: "nfts" })}
        />
        <KindTab
          kind="fractions"
          label={t("fractions.title", { defaultValue: "Fractions" })}
          total={portfolio.isLoading ? null : formatCount(fractionTotal)}
          active={kind === "fractions"}
          onPress={() => show({ kind: "fractions" })}
        />
      </View>
      <View style={styles.parts}>
        <GlowTabs<CollectionPart>
          value={part}
          onChange={(next) => show({ part: next })}
          tabs={[
            { id: "owned", label: t("fractions.mineOwned", { defaultValue: "Owned" }) },
            { id: "created", label: t("fractions.mineCreated", { defaultValue: "Created" }) },
            { id: "selling", label: t("fractions.forSaleTab", { defaultValue: "For sale" }) },
            { id: "earnings", label: t("fractions.mineEarnings", { defaultValue: "Earnings" }) },
          ]}
        />
      </View>
      {portfolioPart ? (
        <PortfolioTab key={portfolioPart} part={portfolioPart} onSignIn={onSignIn} onOpenPost={onOpenPost} onSell={onSell} onSend={onSend} />
      ) : (
        <ScrollView
          key={`${kind}-${part}`}
          contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}
          showsVerticalScrollIndicator={false}
          refreshControl={part === "earnings" ? undefined : <DeHubRefreshControl refreshing={refreshed.isRefetching} onRefresh={() => void refreshed.refetch()} tintColor="#fff" />}
        >
          <View style={styles.pad}>
            <SettlementRail />
          </View>
          {body}
        </ScrollView>
      )}
      <FractionSheet visible={!!menu} onClose={() => setMenu(null)} title={menu?.name ?? ""}>
        <ActionRow
          icon={createdHidden ? "Eye" : "EyeOff"}
          title={createdHidden ? t("fractions.ownShow", { defaultValue: "Show in list" }) : t("fractions.ownHide", { defaultValue: "Hide from list" })}
          hint={createdHidden
            ? t("cards.showOnListHint", { defaultValue: "Visitors see this card on your profile again." })
            : t("cards.removeFromListHint", { defaultValue: "Hides it from your profile. You still own it." })}
          onPress={() => {
            if (menu?.postTokenId) void setHidden({ chainId: menu.chainId, tokenId: menu.postTokenId }, !createdHidden);
            setMenu(null);
          }}
          testID="created-hide"
        />
      </FractionSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  pad: { paddingHorizontal: 16 },
  created: { gap: 10 },
  none: { alignItems: "center", gap: 6, paddingVertical: 28, paddingHorizontal: 20 },
  noneText: { color: "#D4D4D8", fontSize: 13, textAlign: "center" },
  noneHint: { color: "#A1A1AA", fontSize: 12, textAlign: "center", lineHeight: 17 },
  grid: { gap: 12 },
  gridRow: { flexDirection: "row", gap: 12 },
  spacer: { flex: 1 },
  pressed: { opacity: 0.85 },
  kinds: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
  kindHit: { flex: 1, minWidth: 0 },
  kind: { height: 54, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1 },
  kindLabel: { color: "#FFFFFF", fontSize: 15, fontWeight: "700", flexShrink: 1 },
  kindOff: { color: "#A1A1AA" },
  kindTotal: { color: "#A1A1AA", fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] },
  parts: { paddingHorizontal: 16, paddingBottom: 6 },
});
