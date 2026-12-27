import { fractionPostNumber } from "../../libs/fractionPostNumber";
import { ppvTokenLabel } from '../../libs/token-label';
/**
 * The main views of the Market screen: the parts of one Market tab on one
 * scrolling page. NFTs & Fractions shows Fractions, NFTs and Drops;
 * Marketplace shows Accounts, Usernames and Stores.
 *
 * Loading, empty and populated rows share a fixed tile height. Username
 * examples wrap below the row when fewer than five handles are listed.
 * "See all" opens the part's full view. The header's tab
 * bar follows the scroll, and a tab tap scrolls to its part (`scrollTo`).
 */
import React, { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Animated,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import Icon from "../ui/Icon";
import { PageSection, useKitColors } from "../page/PageKit";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { cdnImage, storageImageSource } from "../../libs/cdnImage";
import { FractionArt } from "./FractionTile";
import WholeSaleSheet, { wholeSalePrice, fmtTokens } from "./WholeSaleSheet";
import { useWholeSales, shortLeft } from "../../hooks/useWholeSales";
import type { WholeSale } from "../../services/whole-sales.service";
import { NftArt, formatPrice } from "../NftMarket/NftTile";
import { nftMarket, listingPostTokenId, type NftTarget } from "../../services/nft-market.service";
import { collect } from "../../services/collect.service";
import {
  TOTAL_FRACTIONS,
  useFractionWallet,
  useMarketListings,
  type FractionListing,
} from "../../hooks/useFractionMarket";
import { useFractionPortfolio, livePositions } from "../../hooks/useFractionPortfolio";
import { ACTIVITY_ROW_H, ActivityRow as ActivityFeedRow, ActivityRowSkeleton, useMarketActivity } from "./ActivityFeed";
import { UsernameExamples } from '../Usernames/UsernameExamples';
import { useBrowseUsernames } from "../../hooks/useUsernameMarket";
import type { UsernameListing } from "../../services/username-market.service";
import BuyUsernameSheet from "../Usernames/BuyUsernameSheet";
import { useAuthState } from "../../context/AuthContext";
import { appLocale } from "../../libs/date.util";
import { Image } from "expo-image";
import { useBrowseAccounts } from "../../hooks/useAccountMarket";
import type { AccountListing } from "../../services/account-market.service";
import BuyAccountSheet from "../Accounts/BuyAccountSheet";
import { getAvatarUrl } from "../../libs/misc";
import { formatCount } from "../../libs/format-count";
import { tokenLabel } from "../../libs/token-label";
import { useNavigation } from "@react-navigation/native";
import { ScreenNames } from "../../navigation/ScreenNames";
import { useBrowseListings, type StoreListing } from "../../hooks/useStores";
import { personName, shortWallet } from "../../libs/person-name";
import EmptyArt from "../ui/EmptyArt";
import type { ThemeIconKey } from "../../theme/icons";
import LoadErrorState from "../ui/LoadErrorState";

export type OverviewSection = "browse" | "nfts" | "drops" | "accounts" | "usernames" | "stores" | "portfolio" | "activity";

export interface FractionsOverviewHandle {
  scrollTo: (id: OverviewSection, animated: boolean) => void;
}

/** Tiles per row. */
const ROW_MAX = 10;
const TILE = 136;
const GAP = 8;

/**
 * Which part is current at scroll position `y`. Parts too near the bottom to
 * ever reach the top share the last stretch of the page evenly, so each still
 * gets its turn before the end.
 */
export function activeAt(y: number, starts: number[], max: number): number {
  const at = starts.map((v, i) => (i === 0 ? 0 : Math.max(0, v)));
  let stuck = at.findIndex((v) => v > max - 1);
  if (stuck > 0) {
    // Start sharing earlier when the stretch left is too short to notice each turn.
    while (stuck > 1 && (max - at[stuck - 1]) / (at.length - stuck) < 72) stuck--;
    const from = at[stuck - 1];
    const share = (Math.max(max, from) - from) / (at.length - stuck);
    for (let i = stuck; i < at.length; i++) at[i] = from + (i - stuck + 1) * share;
  }
  let current = 0;
  for (let i = 0; i < at.length; i++) if (at[i] <= y + 1) current = i;
  return current;
}

function Tile({ art, chip, title, postNumber, sub, onPress }: { art: React.ReactNode; chip?: string; title: string; postNumber?: string | null; sub?: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={postNumber ? `${title}, ${postNumber}` : title}
      style={({ pressed }) => [styles.tile, pressed && { opacity: 0.85 }]}
    >
      {/* Chips and the name strip sit on the art, so System Light leaves them dark. */}
      <KeepDarkScope>
        <View style={styles.tileInner}>
          {art}
          {chip ? (
            <View style={styles.chip}>
              <Text numberOfLines={1} style={styles.chipText}>{chip}</Text>
            </View>
          ) : null}
          <LinearGradient colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.85)"]} style={styles.strip} pointerEvents="none">
            <Text numberOfLines={1} style={styles.stripTitle}>{title.trim() || "—"}</Text>
            {postNumber && <Text style={styles.stripSub}>{postNumber}</Text>}
            {sub ? <Text numberOfLines={1} style={styles.stripSub}>{sub}</Text> : null}
          </LinearGradient>
        </View>
      </KeepDarkScope>
    </Pressable>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.row}
      contentContainerStyle={styles.rowContent}
      snapToInterval={TILE + GAP}
      decelerationRate="fast"
    >
      {children}
    </ScrollView>
  );
}

function SkeletonTile({ index }: { index: number }) {
  const fade = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(fade, { toValue: 1, duration: 650, delay: index * 60, useNativeDriver: true }),
        Animated.timing(fade, { toValue: 0.5, duration: 650, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [fade, index]);
  return <Animated.View style={[styles.tile, styles.skeleton, { opacity: fade }]} />;
}

/** Same footprint as a row of tiles: the loading row and the empty message. */
function RowFrame({ loading, retry, icon, text, action }: { loading?: boolean; retry?: () => unknown; icon?: ThemeIconKey; text?: string; action?: React.ReactNode }) {
  if (loading) {
    return (
      <View style={[styles.row, styles.rowContent, styles.frameRow]} testID="overview-row-loading">
        {Array.from({ length: 5 }, (_, i) => <SkeletonTile key={i} index={i} />)}
      </View>
    );
  }
  return (
    <View style={[styles.row, styles.empty]}>
      {retry ? <LoadErrorState compact onRetry={retry} /> : null}
      {icon ? <EmptyArt icon={icon} size={40} /> : null}
      {text ? <Text className="text-theme-neutrals-400" style={styles.emptyText}>{text}</Text> : null}
      {action}
    </View>
  );
}

function SmallChip({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useKitColors();
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
      <View style={[styles.seeAll, { backgroundColor: c.chipBg, borderWidth: c.isMinimal ? 1 : 0, borderColor: c.hairline }]}>
        <Text style={[styles.seeAllText, { color: c.chipInk }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

// The five rows are memoised: the page re-renders each time the tab bar moves
// to the next part mid-scroll, and that used to re-render every tile on it.
const FractionsRow = memo(function FractionsRow({ onOpenListing }: { onOpenListing: (l: FractionListing) => void }) {
  const { t } = useTranslation();
  const wallet = useFractionWallet();
  // Same query as the full Fractions view's default sort, so both share it.
  const { data: listings = [], isLoading, isLoadingError, refetch } = useMarketListings("newest", "");
  // Whole posts (all 1,000 fractions, fixed price or auction) lead the row.
  const { data: wholes = [] } = useWholeSales("live");
  const [wholeSel, setWholeSel] = useState<WholeSale | null>(null);
  if (isLoading && !wholes.length) return <RowFrame loading />;
  if (isLoadingError && !wholes.length) return <RowFrame retry={refetch} />;
  if (!listings.length && !wholes.length) return <RowFrame icon="fractions" text={t("fractions.noneForSale")} />;
  return (
    <>
    {!!wholeSel && <WholeSaleSheet sale={wholeSel} onClose={() => setWholeSel(null)} />}
    <Row>
      {wholes.slice(0, ROW_MAX).map((w) => (
        <Tile
          key={`whole-${w.id}`}
          onPress={() => setWholeSel(w)}
          art={<FractionArt tokenId={w.tokenId} title={w.post?.title} imageUrl={w.post?.imageUrl ? cdnImage(w.post.imageUrl, { width: 300 }) : null} postType={w.post?.postType} />}
          chip={w.seller.toLowerCase() === wallet ? t("fractions.yours") : w.mode === "auction" ? t("wholeSale.chipAuction", { defaultValue: "Auction · whole post" }) : t("wholeSale.tab", { defaultValue: "Whole post" })}
          title={w.post?.title?.trim() || t("fractions.postNumber", { id: w.tokenId })}
          postNumber={fractionPostNumber(w.post?.title, w.tokenId)}
          sub={`${fmtTokens(wholeSalePrice(w))} ${t("wholeSale.tokens", { defaultValue: "tokens" })}${w.mode === "auction" ? ` · ${shortLeft(w.endsAt)}` : ""}`}
        />
      ))}
      {listings.slice(0, Math.max(0, ROW_MAX - wholes.length)).map((l) => {
        const left = l.quantity - l.filled_quantity;
        const free = Number(l.price_per_fraction) === 0;
        return (
          <Tile
            key={l.id}
            onPress={() => onOpenListing(l)}
            art={<FractionArt tokenId={l.token_id} title={l.post_title} imageUrl={l.post_image_url ? cdnImage(l.post_image_url, { width: 300 }) : null} postType={l.post_type} />}
            chip={l.seller_address.toLowerCase() === wallet ? t("fractions.yours") : `${left} / ${TOTAL_FRACTIONS}`}
            title={l.post_title?.trim() || t("fractions.postNumber", { id: l.token_id })}
            postNumber={fractionPostNumber(l.post_title, l.token_id)}
            sub={free ? t("fractions.claim") : `${l.price_per_fraction.toLocaleString(undefined, { maximumFractionDigits: 4 })} ${t("fractions.perFractionShort")}`}
          />
        );
      })}
    </Row>
    </>
  );
});

const NftsRow = memo(function NftsRow({ onOpenNft }: { onOpenNft: (n: NftTarget) => void }) {
  const { t } = useTranslation();
  const listings = useQuery({
    queryKey: ["nft-market", "overview-listings"],
    queryFn: () => nftMarket.orders({ kind: "listing", status: "active", sort: "newest", limit: ROW_MAX }),
    staleTime: 20_000,
  });
  // Minted Riftn posts fill the row when little is listed (same query as the market's).
  const showcase = useQuery({
    queryKey: ["nft-market", "showcase", "all"],
    queryFn: () => nftMarket.showcase({ chainId: undefined, limit: 30 }),
    staleTime: 60_000,
  });
  const items = useMemo(() => {
    const out: { key: string; target: NftTarget; name: string; image: string | null; postTokenId?: string; sub: string }[] = [];
    const seen = new Set<string>();
    for (const o of listings.data?.items ?? []) {
      const key = `${o.chainId}:${o.contract}:${o.tokenId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        key,
        target: { chainId: o.chainId, contract: o.contract, tokenId: o.tokenId },
        name: o.nftName?.trim() || `#${o.tokenId}`,
        image: o.nftImage,
        postTokenId: listingPostTokenId(o),
        sub: `${formatPrice(o.price, o.currencyDecimals)} ${ppvTokenLabel(o.currencySymbol)}`,
      });
    }
    for (const n of showcase.data?.items ?? []) {
      if (out.length >= ROW_MAX) break;
      const key = `${n.chainId}:${n.contract}:${n.tokenId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        key,
        target: { chainId: n.chainId, contract: n.contract, tokenId: n.tokenId },
        name: n.name?.trim() || `#${n.tokenId}`,
        image: n.image,
        sub: t("nftMarket.openToOffers", { defaultValue: "Open to offers" }),
      });
    }
    return out.slice(0, ROW_MAX);
  }, [listings.data, showcase.data, t]);
  // Wait for both, so listings never land in front of mints already on screen.
  if (listings.isLoading || showcase.isLoading) return <RowFrame loading />;
  if (!items.length && (listings.isLoadingError || showcase.isLoadingError)) return <RowFrame retry={() => { void listings.refetch(); void showcase.refetch(); }} />;
  if (!items.length) return <RowFrame icon="nfts" text={t("fractions.noneForSale")} />;
  return (
    <Row>
      {items.map((n) => (
        <Tile
          key={n.key}
          onPress={() => onOpenNft(n.target)}
          art={<NftArt uri={n.image} postTokenId={n.postTokenId} style={StyleSheet.absoluteFill} width={300} />}
          title={n.name}
          sub={n.sub}
        />
      ))}
    </Row>
  );
});

const DropsRow = memo(function DropsRow({ onOpenPost, onOpenNft }: { onOpenPost: (id: string) => void; onOpenNft: (n: NftTarget) => void }) {
  const { t } = useTranslation();
  const drop = useQuery({ queryKey: ["drops", "current"], queryFn: collect.currentDrop, staleTime: 60_000 });
  const auctions = useQuery({ queryKey: ["nft-market", "auctions", "live"], queryFn: () => collect.auctions({ limit: 20 }), staleTime: 30_000 });
  const items = drop.data?.items ?? [];
  const live = auctions.data?.items ?? [];
  if (drop.isLoading || (!items.length && auctions.isLoading)) return <RowFrame loading />;
  if (items.length) {
    return (
      <Row>
        {items.slice(0, ROW_MAX).map((item) => (
          <Tile
            key={item.tokenId}
            onPress={() => onOpenPost(String(item.tokenId))}
            art={<FractionArt tokenId={String(item.tokenId)} title={item.name} imageUrl={item.image} />}
            chip={item.auctionId ? t("collect.auctionChip", { defaultValue: "Auction" }) : undefined}
            title={item.name}
            sub={item.floor
              ? t("collect.floor", { defaultValue: "From {{price}}", price: `${formatPrice(item.floor.price, item.floor.currencyDecimals)} ${item.floor.currencySymbol}` })
              : item.creatorProfile?.username ? `@${item.creatorProfile.username}` : undefined}
          />
        ))}
      </Row>
    );
  }
  // An empty drop still shows what is being bid on right now.
  if (live.length) {
    return (
      <Row>
        {live.slice(0, ROW_MAX).map((a) => (
          <Tile
            key={a.id}
            onPress={() => onOpenNft({ chainId: a.chainId, contract: a.contract, tokenId: a.tokenId })}
            art={<NftArt uri={a.nftImage} style={StyleSheet.absoluteFill} width={300} />}
            chip={t("collect.auctionChip", { defaultValue: "Auction" })}
            title={a.nftName || `#${a.tokenId}`}
            sub={`${formatPrice(a.topBid ?? a.startPrice, a.currencyDecimals)} ${ppvTokenLabel(a.currencySymbol)}`}
          />
        ))}
      </Row>
    );
  }
  if (drop.isLoadingError) return <RowFrame retry={() => { void drop.refetch(); void auctions.refetch(); }} />;
  return <RowFrame icon="nftmarket" text={t("collect.emptyDrop", { defaultValue: "Nothing in this drop yet" })} />;
});

/**
 * Handle type size on a tile: as big as the whole name fits on one line of
 * the tile (about 112pt of text), never under 11.
 */
function handleTileSize(length: number): number {
  return Math.max(11, Math.min(24, Math.floor(180 / (length + 1))));
}

const AccountsRow = memo(function AccountsRow({ onSignIn }: { onSignIn: () => void }) {
  const { t } = useTranslation();
  const { isSignedIn, needsUsername } = useAuthState();
  // Same query (and cache) as the full Browse view's first load.
  const { data, isLoading, isLoadingError, refetch } = useBrowseAccounts({ search: "", sort: "newest" });
  const [selected, setSelected] = useState<AccountListing | null>(null);
  const rows = (data?.listings ?? []).slice(0, ROW_MAX);
  return (
    <>
      {isLoading ? (
        <RowFrame loading />
      ) : isLoadingError ? (
        <RowFrame retry={refetch} />
      ) : !rows.length ? (
        <RowFrame icon="accounts" text={t("accounts.noListings")} />
      ) : (
        <Row>
          {rows.map((l) => (
            <Tile
              key={l.id}
              onPress={() => setSelected(l)}
              // The account's face is the art. No picture: the account's name
              // on a dark plate (the handle is on the strip below).
              art={
                l.seller.avatarUrl ? (
                  <Image source={{ uri: getAvatarUrl(l.seller.avatarUrl, TILE) }} style={StyleSheet.absoluteFill} contentFit="cover" />
                ) : (
                  <View style={styles.handleArt}>
                    <Text style={[styles.handleText, { fontSize: handleTileSize((l.seller.displayName?.trim() || l.username).length) }]} numberOfLines={3}>
                      {l.seller.displayName?.trim() ? l.seller.displayName.trim() : (
                        <>
                          <Text style={styles.handleAt}>@</Text>
                          {l.username}
                        </>
                      )}
                    </Text>
                  </View>
                )
              }
              chip={t("accounts.followersCount", { compact: formatCount(l.seller.followers) })}
              title={`@${l.username}`}
              sub={`${l.priceDhb.toLocaleString(appLocale())} ${tokenLabel()}`}
            />
          ))}
        </Row>
      )}
      <BuyAccountSheet
        listing={selected}
        visible={!!selected}
        onClose={() => setSelected(null)}
        isAuthed={isSignedIn && !needsUsername}
        onSignIn={() => {
          setSelected(null);
          onSignIn();
        }}
      />
    </>
  );
});

const UsernamesRow = memo(function UsernamesRow({ onSignIn }: { onSignIn: () => void }) {
  const { t } = useTranslation();
  const { isSignedIn, needsUsername } = useAuthState();
  // Same query (and cache) as the full Browse view's first load.
  const query = useBrowseUsernames({ search: "", sort: "newest" });
  const { data, isLoading, isLoadingError, refetch } = query;
  const [selected, setSelected] = useState<UsernameListing | null>(null);
  const rows = (data?.listings ?? []).slice(0, ROW_MAX);
  return (
    <>
      {isLoading ? (
        <RowFrame loading />
      ) : isLoadingError ? (
        <RowFrame retry={refetch} />
      ) : !rows.length ? (
        <RowFrame icon="usernames" text={t("usernames.noListings")} />
      ) : (
        <Row>
          {rows.map((l) => (
            <Tile
              key={l.id}
              onPress={() => setSelected(l)}
              // A handle has no picture: the name itself is the art, on a dark
              // plate so the white type reads in every theme.
              art={
                <View style={styles.handleArt}>
                  <Text style={[styles.handleText, { fontSize: handleTileSize(l.username.length) }]} numberOfLines={3}>
                    <Text style={styles.handleAt}>@</Text>
                    {l.username}
                  </Text>
                </View>
              }
              title={`$${l.priceUsd.toLocaleString(appLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              sub={personName(l.seller, shortWallet(l.seller.address))}
            />
          ))}
        </Row>
      )}
      <UsernameExamples query={query} />
      <BuyUsernameSheet
        listing={selected}
        visible={!!selected}
        onClose={() => setSelected(null)}
        isAuthed={isSignedIn && !needsUsername}
        onSignIn={() => {
          setSelected(null);
          onSignIn();
        }}
      />
    </>
  );
});

const StoresRow = memo(function StoresRow() {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  // Same query (and cache) as the Stores browse grid's first load.
  const { data, isLoading, isLoadingError, refetch } = useBrowseListings("all", "newest", "");
  const rows = (data ?? []).slice(0, ROW_MAX);
  if (isLoading) return <RowFrame loading />;
  if (isLoadingError) return <RowFrame retry={refetch} />;
  if (!rows.length) return <RowFrame icon="stores" text={t("fractions.storesNoneForSale", { defaultValue: "Nothing in the stores yet" })} />;
  const usd = (n: number) => `$${Number(n).toLocaleString(appLocale(), { maximumFractionDigits: 2 })}`;
  return (
    <Row>
      {rows.map((l: StoreListing) => {
        const image = Array.isArray(l.images) && l.images.length ? l.images[0] : null;
        const store = (l as StoreListing & { stores?: { name?: string | null } | null }).stores?.name;
        return (
          <Tile
            key={l.id}
            onPress={() => navigation.navigate(ScreenNames.ListingDetail, { listingId: l.id, listing: l })}
            art={image ? (
              <Image source={storageImageSource(image, TILE)} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : (
              <View style={[StyleSheet.absoluteFill, styles.storeArt]}>
                <Icon name="Store" size={28} color="#71717A" />
              </View>
            )}
            title={l.title}
            sub={store ? `${usd(l.price)} · ${store}` : usd(l.price)}
          />
        );
      })}
    </Row>
  );
});

const PortfolioRow = memo(function PortfolioRow({ onOpenPost, onSignIn }: { onOpenPost: (id: string) => void; onSignIn: () => void }) {
  const { t } = useTranslation();
  const wallet = useFractionWallet();
  const { data: all = [], isLoading, isLoadingError, refetch } = useFractionPortfolio(wallet, { enabled: !!wallet });
  if (!wallet) {
    return (
      <RowFrame
        icon="wallet"
        text={t("fractions.signInToSee")}
        action={<SmallChip label={t("common.signIn")} onPress={onSignIn} />}
      />
    );
  }
  const positions = livePositions(all);
  if (isLoading) return <RowFrame loading />;
  if (isLoadingError) return <RowFrame retry={refetch} />;
  if (!positions.length) return <RowFrame icon="wallet" text={t("fractions.noneHeldYet")} />;
  return (
    <Row>
      {positions.slice(0, ROW_MAX).map((p) => (
        <Tile
          key={`${p.chainId}:${p.tokenId}`}
          onPress={() => onOpenPost(p.tokenId)}
          art={<FractionArt tokenId={p.tokenId} title={p.title} imageUrl={p.imageUrl ? cdnImage(p.imageUrl, { width: 300 }) : null} postType={p.postType} />}
          chip={p.isCreator ? t("fractions.yours") : `${p.balance} / ${TOTAL_FRACTIONS}`}
          title={p.title?.trim() || t("fractions.postNumber", { id: p.tokenId })}
          postNumber={fractionPostNumber(p.title, p.tokenId)}
          sub={t("fractions.pctOfPost", { pct: p.percentage.toFixed(1) })}
        />
      ))}
    </Row>
  );
});

/** Rows the main view shows; the frame never changes height. */
const FEED_ROWS = 3;

const ActivityPart = memo(function ActivityPart({ onOpenPost, onOpenNft }: { onOpenPost: (id: string) => void; onOpenNft: (n: NftTarget) => void }) {
  const { t } = useTranslation();
  // Same query (and cache) as the full Activity view.
  const { data, isLoading, isLoadingError, refetch } = useMarketActivity();
  const events = data?.pages[0]?.items ?? [];
  if (isLoading || !events.length) {
    return (
      <View style={styles.feed} testID={isLoading ? "overview-row-loading" : "overview-row-empty"}>
        {Array.from({ length: FEED_ROWS }, (_, i) => <ActivityRowSkeleton key={i} index={i} invisible={!isLoading} />)}
        {!isLoading ? (
          <View style={[StyleSheet.absoluteFill, styles.empty]}>
            {isLoadingError ? <LoadErrorState compact onRetry={refetch} /> : <>
              <EmptyArt icon="fractions" size={40} />
              <Text style={styles.emptyText}>{t("fractions.feed.empty", { defaultValue: "Nothing has happened yet" })}</Text>
            </>}
          </View>
        ) : null}
      </View>
    );
  }
  return (
    <View style={styles.feed}>
      {events.slice(0, FEED_ROWS).map((e) => (
        <ActivityFeedRow key={e.id} event={e} onOpenPost={onOpenPost} onOpenNft={onOpenNft} />
      ))}
      {Array.from({ length: Math.max(0, FEED_ROWS - events.length) }, (_, i) => <ActivityRowSkeleton key={`pad${i}`} invisible />)}
    </View>
  );
});

interface Props {
  sections: OverviewSection[];
  titles: Partial<Record<OverviewSection, string>>;
  onSeeAll: (id: OverviewSection) => void;
  /** The part the tab bar should show, as the person scrolls. */
  onActiveChange?: (id: OverviewSection) => void;
  onOpenListing: (l: FractionListing) => void;
  onOpenNft: (n: NftTarget) => void;
  onOpenPost: (id: string) => void;
  onSignIn: () => void;
}

const FractionsOverview = forwardRef<FractionsOverviewHandle, Props>(function FractionsOverview(
  { sections, titles, onSeeAll, onActiveChange, onOpenListing, onOpenNft, onOpenPost, onSignIn },
  ref,
) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);
  const tops = useRef<Partial<Record<OverviewSection, number>>>({});
  // A tab tap holds the bar on that tab until the person scrolls themselves.
  const locked = useRef<OverviewSection | null>(null);
  const pending = useRef<{ id: OverviewSection; animated: boolean } | null>(null);
  const lastActive = useRef<OverviewSection>(sections[0]);

  const setActive = useCallback((id: OverviewSection) => {
    if (lastActive.current === id) return;
    lastActive.current = id;
    onActiveChange?.(id);
  }, [onActiveChange]);

  const scrollTo = useCallback((id: OverviewSection, animated: boolean) => {
    const y = tops.current[id];
    locked.current = id;
    setActive(id);
    if (y === undefined) {
      pending.current = { id, animated };
      return;
    }
    scrollRef.current?.scrollTo({ y: id === sections[0] ? 0 : Math.max(0, y - 8), animated });
  }, [sections, setActive]);
  useImperativeHandle(ref, () => ({ scrollTo }), [scrollTo]);

  const onLayoutSection = (id: OverviewSection) => (e: LayoutChangeEvent) => {
    tops.current[id] = e.nativeEvent.layout.y;
    if (pending.current?.id === id) {
      const p = pending.current;
      pending.current = null;
      requestAnimationFrame(() => scrollTo(p.id, p.animated));
    }
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (locked.current) return;
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    const y = contentOffset.y;
    const max = contentSize.height - layoutMeasurement.height;
    // Where each part would start being current: as it passes near the top.
    const starts = sections.map((id) => (tops.current[id] ?? Number.MAX_SAFE_INTEGER) - 48);
    setActive(sections[activeAt(y, starts, max)]);
  };
  const release = () => { locked.current = null; };

  // The screen hands these down as new functions on every render. The rows get
  // fixed ones that call whatever is current, so their memo holds.
  const latest = useRef({ onOpenListing, onOpenNft, onOpenPost, onSignIn });
  latest.current = { onOpenListing, onOpenNft, onOpenPost, onSignIn };
  const openListing = useCallback((l: FractionListing) => latest.current.onOpenListing(l), []);
  const openNft = useCallback((n: NftTarget) => latest.current.onOpenNft(n), []);
  const openPost = useCallback((id: string) => latest.current.onOpenPost(id), []);
  const signIn = useCallback(() => latest.current.onSignIn(), []);

  const body: Record<OverviewSection, React.ReactNode> = {
    browse: <FractionsRow onOpenListing={openListing} />,
    nfts: <NftsRow onOpenNft={openNft} />,
    drops: <DropsRow onOpenPost={openPost} onOpenNft={openNft} />,
    accounts: <AccountsRow onSignIn={signIn} />,
    usernames: <UsernamesRow onSignIn={signIn} />,
    stores: <StoresRow />,
    portfolio: <PortfolioRow onOpenPost={openPost} onSignIn={signIn} />,
    activity: <ActivityPart onOpenPost={openPost} onOpenNft={openNft} />,
  };

  return (
    <ScrollView
      ref={scrollRef}
      testID="fractions-overview"
      onScroll={onScroll}
      scrollEventThrottle={32}
      onScrollBeginDrag={release}
      contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + 96 }}
    >
      {sections.map((id) => (
        <View key={id} onLayout={onLayoutSection(id)}>
          <PageSection
            title={titles[id] ?? ""}
            action={<SmallChip label={t("fractions.seeAll", { defaultValue: "See all" })} onPress={() => onSeeAll(id)} />}
          >
            {body[id]}
          </PageSection>
        </View>
      ))}
    </ScrollView>
  );
});

export default FractionsOverview;

const styles = StyleSheet.create({
  row: { marginHorizontal: -16, height: TILE },
  feed: { height: FEED_ROWS * ACTIVITY_ROW_H },
  rowContent: { paddingHorizontal: 16, gap: GAP },
  frameRow: { flexDirection: "row", overflow: "hidden" },
  tile: { width: TILE, height: TILE, borderRadius: 12, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.05)" },
  tileInner: { flex: 1 },
  handleArt: { ...StyleSheet.absoluteFillObject, backgroundColor: "#141416", alignItems: "center", justifyContent: "center", paddingHorizontal: 12, paddingBottom: 36 },
  handleText: { color: "#FFFFFF", fontWeight: "700", textAlign: "center" },
  handleAt: { color: "rgba(255,255,255,0.45)" },
  storeArt: { alignItems: "center", justifyContent: "center", paddingBottom: 36, backgroundColor: "rgba(255,255,255,0.05)" },
  skeleton: { backgroundColor: "rgba(255,255,255,0.08)" },
  chip: {
    position: "absolute",
    top: 8,
    left: 8,
    maxWidth: TILE - 16,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    backgroundColor: "rgba(0,0,0,0.7)",
  },
  chipText: { color: "rgba(255,255,255,0.92)", fontSize: 10, fontWeight: "700" },
  strip: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 8, paddingTop: 24, paddingBottom: 7, gap: 1 },
  stripTitle: { color: "#FFFFFF", fontSize: 12.5, fontWeight: "700" },
  stripSub: { color: "rgba(255,255,255,0.72)", fontSize: 11.5 },
  empty: { marginHorizontal: 0, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 16 },
  emptyText: { color: "#A1A1AA", fontSize: 13, textAlign: "center" },
  seeAll: { height: 30, paddingHorizontal: 10, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  seeAllText: { fontSize: 12, fontWeight: "600" },
});
