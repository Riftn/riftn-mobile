/**
 * The Cards tab on a profile (route key `fractions`): every post this account
 * holds fractions of, drawn as a trading card. Twin of riftn-web
 * ProfileFractionsPanel.
 *
 * - Rarity comes from how many of the post's fractions are out in the world,
 *   so a post with 8 out is Legendary and one with 600 out is Common.
 * - A creator's posts with fractions out make up their set. Holding one card
 *   of each earns the set badge, shown at the top.
 * - On someone else's profile every card has Trade: offer one of yours for it,
 *   card for card, no money. On your own, every card keeps Sell, and your
 *   trades (offers to you, offers you sent) sit above the cards.
 *
 * Holdings, rarity and sets come from the API (riftn-backend src/cards), which
 * reads every balance on-chain. Wallet moves (Sell, Trade, Accept) follow the
 * same store gate as the rest of the market.
 */
import { TAB_BAR_PAGE_END } from "../../navigation/tabBarPageEnd";
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, TouchableOpacity, Pressable, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import { useNavigation } from "@react-navigation/native";
import { DeHubRefreshControl, DeHubRefreshMark } from "../Feed/DeHubRefreshControl";
import Icon from "../ui/Icon";
import { KitButton } from "../page/PageKit";
import ProfileEmptyState from "./ProfileEmptyState";
import { ProfileTabError, ProfileTilesLoading } from "./ProfileTabNote";
import SellFractionsSheet, { type SellTarget } from "../Fractions/SellFractionsSheet";
import SendFractionsSheet, { type SendTarget } from "../Fractions/SendFractionsSheet";
import FractionActionsSheet from "../Fractions/FractionActionsSheet";
import { padGrid } from "../Fractions/fractionFormat";
import { ScreenNames } from "../../navigation/ScreenNames";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { useFractionWallet } from "../../hooks/useFractionMarket";
import { useCardBinder } from "../../hooks/useCards";
import { useHiddenCards } from "../../hooks/useHiddenCards";
import { cardKey } from "../../libs/hidden-cards";
import { formatCount } from "../../libs/format-count";
import { CoAuthorFace } from "../common/CoAuthorBits";
import TradingCard, { faceOf, personName } from "../Cards/TradingCard";
import CardTradeSheet from "../Cards/CardTradeSheet";
import CardTradesList from "../Cards/CardTradesList";
import type { CardBinder, CardSetData, CardTrade, TradingCardData } from "../../services/cards.service";
import { PaneAnimatedFlatList } from "./profilePaneScroll";

interface FractionsRouteProps {
  address?: string;
  listRef?: React.RefObject<import("react-native").FlatList<any> | null>;
  isOwnProfile?: boolean;
  /** The profile's handle, for "Offer trade to @name". */
  profileName?: string;
  listHeader?: React.ReactElement | null;
  onScroll?: any;
  /** Shot harness: fixed cards and trades instead of the API. */
  preview?: { binder: CardBinder; trades?: CardTrade[] };
}

type Cell =
  | { kind: "card"; card: TradingCardData }
  | { kind: "missing"; set: CardSetData; item: CardSetData["missing"][number] };

const setKey = (s: { chainId: number; creator: { address: string } }) => `${s.chainId}:${s.creator.address}`;

const SetRow: React.FC<{ set: CardSetData; active: boolean; onPick: () => void }> = ({ set, active, onPick }) => {
  const { t } = useTranslation();
  const pct = Math.round((set.held / Math.max(1, set.size)) * 100);
  return (
    <Pressable onPress={onPick} style={styles.setRow} accessibilityRole="button" accessibilityState={{ selected: active }} testID="card-set">
      <CoAuthorFace user={faceOf(set.creator)} size={36} />
      <View style={styles.setText}>
        <View style={styles.setHead}>
          <Text style={styles.setName} numberOfLines={1}>
            {t("cards.setOf", { name: personName(set.creator), defaultValue: "{{name}}'s set" })}
          </Text>
          {set.complete && (
            <View style={styles.completeChip}>
              <Icon name="Award" size={11} color="#09090B" />
              <Text style={styles.completeText}>{t("cards.complete", { defaultValue: "Complete" })}</Text>
            </View>
          )}
        </View>
        <View style={styles.progressRow}>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${pct}%` }]} />
          </View>
          <Text style={styles.progressText}>
            {t("cards.setProgress", { held: formatCount(set.held), size: formatCount(set.size), defaultValue: "{{held}} of {{size}}" })}
          </Text>
        </View>
      </View>
      {active && <Text style={styles.showing}>{t("cards.showing", { defaultValue: "Showing" })}</Text>}
    </Pressable>
  );
};

const SORT_KEY = "riftn.cardSort";
type CardSort = "rarest" | "newest";
/** Read once per app start, then kept here so the tab opens in the right order. */
let savedSort: CardSort | null = null;

const NO_CELLS: (Cell | null)[] = [];

const FractionsRoute: React.FC<FractionsRouteProps> = ({ address, listRef, isOwnProfile, profileName, listHeader, onScroll, preview }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { hideUserProfile } = useUserProfileSheet();
  const me = useFractionWallet();
  const [selling, setSelling] = useState<SellTarget | null>(null);
  const [trading, setTrading] = useState<TradingCardData | null>(null);
  const [sending, setSending] = useState<SendTarget | null>(null);
  // Your own card tapped: List / Transfer sheet.
  const [acting, setActing] = useState<TradingCardData | null>(null);
  const [shelf, setShelf] = useState<"all" | "created" | "collected">("all");
  const [setFilter, setSetFilter] = useState<string | null>(null);

  const live = useCardBinder(preview ? null : address);
  const data = preview?.binder ?? live.data;
  const isLoading = !preview && live.isLoading;
  const isError = !preview && live.isError;
  const refetch = live.refetch;
  // Cards the owner took off this list stay owned, just not shown. The owner
  // can show them again (and bring each back from its menu).
  const { hidden, setHidden } = useHiddenCards(preview ? null : address);
  const [showHidden, setShowHidden] = useState(false);
  // The server sends the rarest first; newest is by post.
  const [sort, setSort] = useState<CardSort>(savedSort ?? "rarest");
  useEffect(() => {
    if (savedSort) return;
    AsyncStorage.getItem(SORT_KEY)
      .then((value) => {
        if (savedSort) return;
        savedSort = value === "newest" ? "newest" : "rarest";
        setSort(savedSort);
      })
      .catch(() => undefined);
  }, []);
  const flipSort = () => {
    savedSort = sort === "newest" ? "rarest" : "newest";
    setSort(savedSort);
    AsyncStorage.setItem(SORT_KEY, savedSort).catch(() => undefined);
  };
  const allCards = useMemo(() => {
    const list = data?.cards ?? [];
    return sort === "newest" ? [...list].sort((a, b) => Number(b.tokenId) - Number(a.tokenId)) : list;
  }, [data, sort]);
  const hiddenCount = useMemo(() => allCards.filter((c) => hidden.has(cardKey(c))).length, [allCards, hidden]);
  const everything = useMemo(
    () => (isOwnProfile && showHidden ? allCards : allCards.filter((c) => !hidden.has(cardKey(c)))),
    [allCards, hidden, isOwnProfile, showHidden],
  );
  const created = useMemo(() => everything.filter((c) => c.isCreator), [everything]);
  const collected = useMemo(() => everything.filter((c) => !c.isCreator), [everything]);
  const sets = data?.sets ?? [];
  const badges = data?.badges ?? [];
  const activeSet = setFilter ? sets.find((s) => setKey(s) === setFilter) ?? null : null;

  const cells = useMemo<Cell[]>(() => {
    if (activeSet) {
      const held = everything.filter((c) => c.chainId === activeSet.chainId && activeSet.tokenIds.includes(c.tokenId));
      return [
        ...held.map((card) => ({ kind: "card" as const, card })),
        ...activeSet.missing.map((item) => ({ kind: "missing" as const, set: activeSet, item })),
      ];
    }
    const shelved = shelf === "created" ? created : shelf === "collected" ? collected : everything;
    return shelved.map((card) => ({ kind: "card" as const, card }));
  }, [activeSet, everything, created, collected, shelf]);

  const canWallet = DIGITAL_PURCHASES_ENABLED;
  const canTrade = !isOwnProfile && canWallet && (!!preview || !!me);

  const openPost = useCallback(
    (tokenId: string) => {
      hideUserProfile();
      navigation.navigate(ScreenNames.FeedDetail as never, { postId: tokenId } as never);
    },
    [navigation, hideUserProfile],
  );

  const openMarket = useCallback(() => {
    hideUserProfile();
    navigation.navigate(ScreenNames.Fractions as never);
  }, [navigation, hideUserProfile]);

  const send = useCallback((c: TradingCardData) => {
    setSending({
      tokenId: c.tokenId,
      chainId: c.chainId,
      post: { title: c.title || undefined, imageUrl: c.imageUrl || undefined, type: c.postType || undefined },
    });
  }, []);

  const sell = useCallback((c: TradingCardData) => {
    setSelling({
      tokenId: c.tokenId,
      chainId: c.chainId,
      post: { title: c.title || undefined, imageUrl: c.imageUrl || undefined, type: c.postType || undefined },
    });
  }, []);

  const noCards = isLoading || isError || !address || everything.length === 0;
  const emptyComponent = isLoading ? (
    <View style={styles.underTabs}><ProfileTilesLoading columns={2} count={4} ratio={5 / 7} gap={12} radius={12} /></View>
  ) : isError ? (
    <ProfileTabError gutter={16} onRetry={() => refetch()} />
  ) : noCards ? (
    <ProfileEmptyState
      gutter={16}
      kind="fractions"
      title={t("cards.emptyTitle", { defaultValue: "No cards yet" })}
      subtitle={isOwnProfile ? t("cards.emptyOwn", { defaultValue: "Every fraction you hold becomes a trading card. Buy one on the market to start your collection." }) : undefined}
      action={isOwnProfile ? <KitButton label={t("fractions.browseTheMarket")} onPress={openMarket} /> : undefined}
    />
  ) : null;

  const header = (
    <>
      {/* The grid's side and top padding must not move the profile header:
          it sits at the same spot on every tab, so switching tabs never
          shifts it sideways or down. */}
      {listHeader ? <View style={styles.headerBleed}>{listHeader}</View> : null}
      {!noCards && <View style={styles.summary}>
        <View style={styles.countRow}>
        <Text style={[styles.count, styles.countGrow]}>
          {t("cards.cardCount", { count: everything.length, value: formatCount(everything.length), defaultValue: "{{value}} cards" })}
          {sets.length > 0
            ? ` · ${t("cards.setsComplete", { count: badges.length, value: formatCount(badges.length), defaultValue: "{{value}} sets complete" })}`
            : ""}
        </Text>
        {everything.length > 1 && (
          <Pressable onPress={flipSort} hitSlop={10} accessibilityRole="button" style={styles.sort} testID="card-sort">
            <Icon name="ArrowUpDown" size={14} color="#FFFFFF" />
            <Text style={styles.sortText}>{sort === "newest" ? t("cards.sortNewest") : t("cards.sortRarest")}</Text>
          </Pressable>
        )}
        </View>
        {badges.length > 0 && (
          <View style={styles.badges} testID="card-badges">
            {badges.slice(0, 6).map((b) => (
              <View key={setKey(b)} style={styles.badge} accessibilityLabel={t("cards.badgeTitle", { name: personName(b.creator), defaultValue: "Completed {{name}}'s set" })}>
                <Icon name="Award" size={11} color="#FFFFFF" />
                <Text style={styles.badgeText} numberOfLines={1}>{personName(b.creator)}</Text>
              </View>
            ))}
          </View>
        )}
      </View>}

      {isOwnProfile && !isLoading && !isError && (
        <View style={noCards ? styles.underTabs : undefined}>
          <CardTradesList preview={preview?.trades} canAct={canWallet} />
        </View>
      )}

      {!noCards && sets.length > 0 && (
        <View style={styles.sets} testID="card-sets">
          <Text style={styles.heading}>{t("cards.setsTitle", { defaultValue: "Sets" })}</Text>
          {sets.slice(0, 6).map((s) => {
            const key = setKey(s);
            return <SetRow key={key} set={s} active={setFilter === key} onPick={() => setSetFilter((v) => (v === key ? null : key))} />;
          })}
        </View>
      )}

      {!activeSet && created.length > 0 && collected.length > 0 ? (
        <View style={styles.shelves} accessibilityRole="tablist">
          {([
            ["all", t("collect.shelfAll", { defaultValue: "All" })],
            ["created", t("collect.shelfCreated", { defaultValue: "Created" })],
            ["collected", t("collect.shelfCollected", { defaultValue: "Collected" })],
          ] as const).map(([id, label]) => (
            <TouchableOpacity
              key={id}
              onPress={() => setShelf(id)}
              style={[styles.shelf, shelf === id && styles.shelfActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: shelf === id }}
            >
              <Text style={[styles.shelfText, shelf === id && styles.shelfTextActive]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {isOwnProfile && hiddenCount > 0 ? (
        <Pressable onPress={() => setShowHidden((v) => !v)} hitSlop={8} accessibilityRole="button" style={styles.removedToggle} testID="hidden-cards-toggle">
          <Text style={styles.removedToggleText}>
            {showHidden
              ? t("cards.hideRemoved", { defaultValue: "Hide removed cards" })
              : t("cards.showRemoved", { count: hiddenCount, value: formatCount(hiddenCount), defaultValue: "Show {{value}} removed" })}
          </Text>
        </Pressable>
      ) : null}
    </>
  );

  const renderCell = ({ item }: { item: Cell | null }) => {
    if (!item) return <View style={styles.cell} />;
    if (item.kind === "missing") {
      return (
        <Pressable
          style={styles.cell}
          onPress={() => openPost(item.item.tokenId)}
          accessibilityRole="button"
          accessibilityLabel={t("cards.missingCard", { defaultValue: "Missing from the set" })}
        >
          <TradingCard {...item.item} creator={item.set.creator} rarity={null} missing />
        </Pressable>
      );
    }
    const card = item.card;
    return (
      <View collapsable={false} style={[styles.cell, hidden.has(cardKey(card)) && { opacity: 0.5 }]}>
        <Pressable onPress={() => (isOwnProfile ? setActing(card) : openPost(card.tokenId))} accessibilityRole="button" testID={isOwnProfile ? "own-card" : undefined}>
          <TradingCard {...card} count={card.balance} />
        </Pressable>
        {isOwnProfile ? (
          <View style={styles.actions}>
            {canWallet && (
              <Pressable onPress={() => sell(card)} style={[styles.action, styles.actionHalf]} accessibilityRole="button" accessibilityLabel={t("nftMarket.list", "List it")}>
                <Text style={styles.actionText} numberOfLines={1}>{t("nftMarket.list", "List it")}</Text>
              </Pressable>
            )}
            <Pressable onPress={() => send(card)} style={[styles.action, styles.actionHalf]} accessibilityRole="button" accessibilityLabel={t("commandCentre.transfer", "Transfer")} testID="card-transfer-button">
              <Text style={styles.actionText} numberOfLines={1}>{t("commandCentre.transfer", "Transfer")}</Text>
            </Pressable>
          </View>
        ) : canTrade ? (
          <Pressable onPress={() => setTrading(card)} style={styles.action} accessibilityRole="button" testID="card-trade-button">
            <Icon name="ArrowLeftRight" size={13} color="#FFFFFF" />
            <Text style={styles.actionText}>{t("cards.trade", { defaultValue: "Trade" })}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  };

  return (
    <View style={{ flex: 1 }} testID="card-binder">
      <PaneAnimatedFlatList
        ref={listRef}
        onScroll={onScroll}
        scrollEventThrottle={16}
        data={noCards ? NO_CELLS : padGrid(cells)}
        keyExtractor={(c: Cell | null, i: number) =>
          !c ? `spacer-${i}` : c.kind === "card" ? `${c.card.chainId}-${c.card.tokenId}` : `missing-${c.item.tokenId}`
        }
        renderItem={renderCell}
        numColumns={2}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.grid}
        ListHeaderComponent={header}
        ListEmptyComponent={emptyComponent}
        refreshControl={preview ? undefined : <DeHubRefreshControl refreshing={live.isRefetching} onRefresh={refetch} tintColor="#fff" />}
        showsVerticalScrollIndicator={false}
      />
      {!preview && <DeHubRefreshMark refreshing={live.isRefetching} />}
      {isOwnProfile && <SellFractionsSheet target={selling} onClose={() => setSelling(null)} />}
      {isOwnProfile && <SendFractionsSheet target={sending} onClose={() => setSending(null)} />}
      {isOwnProfile && (
        <FractionActionsSheet
          card={acting}
          onClose={() => setActing(null)}
          onList={canWallet ? (c) => { setActing(null); sell(c); } : undefined}
          onTransfer={(c) => { setActing(null); send(c); }}
          onOpenPost={(id) => { setActing(null); openPost(id); }}
          hidden={!!acting && hidden.has(cardKey(acting))}
          onToggleHidden={(c, hide) => { setActing(null); void setHidden(c, hide); }}
        />
      )}
      {!isOwnProfile && !!address && (
        <CardTradeSheet want={trading} owner={address} ownerName={profileName} onClose={() => setTrading(null)} />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  removedToggle: { alignSelf: "flex-start", marginBottom: 12 },
  removedToggleText: { color: "rgba(255,255,255,0.6)", fontSize: 12, fontWeight: "500" },
  underTabs: { paddingTop: 12 },
  grid: { padding: 16, paddingBottom: TAB_BAR_PAGE_END, gap: 12 },
  headerBleed: { marginHorizontal: -16, marginTop: -16 },
  row: { gap: 12 },
  cell: { flex: 1, gap: 8 },
  summary: { gap: 8, marginBottom: 14 },
  countRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  count: { color: "#A6A9AC", fontSize: 12 },
  countGrow: { flex: 1 },
  sort: { flexDirection: "row", alignItems: "center", gap: 6 },
  sortText: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    backgroundColor: "rgba(255,255,255,0.05)",
    maxWidth: 160,
  },
  badgeText: { color: "#FFFFFF", fontSize: 11, fontWeight: "600", flexShrink: 1 },
  heading: { color: "#FFFFFF", fontSize: 14, fontWeight: "700", marginBottom: 2 },
  sets: { marginBottom: 14 },
  setRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  setText: { flex: 1, minWidth: 0, gap: 6 },
  setHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  setName: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", flexShrink: 1 },
  completeChip: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: "#FFFFFF" },
  completeText: { color: "#09090B", fontSize: 10, fontWeight: "700" },
  progressRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  track: { flex: 1, height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.1)" },
  fill: { height: 4, borderRadius: 2, backgroundColor: "#FFFFFF" },
  progressText: { color: "#A1A1AA", fontSize: 12 },
  showing: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
  shelves: { flexDirection: "row", gap: 8, marginBottom: 12 },
  shelf: { paddingHorizontal: 14, height: 32, justifyContent: "center", borderRadius: 8, backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)" },
  shelfActive: { backgroundColor: "#FFFFFF", borderColor: "#FFFFFF" },
  shelfText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  shelfTextActive: { color: "#000000" },
  action: {
    height: 34,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.10)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
  },
  actionText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600", flexShrink: 1 },
  actions: { flexDirection: "row", gap: 6 },
  actionHalf: { flex: 1, minWidth: 0, paddingHorizontal: 6 },
});

// Memoised: the tabs component re-renders while you scroll (its tab bar pins
// and unpins); that should not rebuild this tab and its list.
export default React.memo(FractionsRoute);
