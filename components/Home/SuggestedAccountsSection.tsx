/**
 * SuggestedAccountsSection – Horizontal carousel of suggested accounts.
 *
 * Fetches GET /suggested-accounts on mount, then renders only once data
 * arrives — no loading skeleton, no flash. Big-app pattern: invisible until ready.
 *
 * Follows behave the way they do on web: the card leaves the row the instant
 * the follow lands, and the rail pulls the next page in behind it — while
 * scrolling near the end, and whenever the remaining count drops low. The
 * previous version kept followed cards in place until every one of them was
 * followed and only then swapped the whole batch, so the row read as frozen
 * for most of the interaction.
 *
 * It never runs dry: the feed pages through everyone ranked by activity and
 * profile completeness, Explore by newest sign-up, empty profiles last, until
 * nobody is left.
 *
 * Built for following a run of people in a row: Follow says Following the
 * instant it is tapped, the card folds away a beat later and the next slides
 * into its place, while the request retries quietly behind it. Only a follow
 * that still fails comes back, with Retry on the notice.
 *
 * Placed as a ListHeaderComponent inside InfiniteVideoFeed on the HomeScreen.
 */
import { usePerfProbe, perfPropsEqual } from "../../libs/perfTrace";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View, Text, FlatList, TouchableOpacity, LayoutAnimation, Platform, UIManager, type ListRenderItem } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import { useHorizontalScrollGuard, useHorizontalSectionGuard } from "../../context/PagerGestureContext";
import { useTranslation } from "react-i18next";
import { getRankedSuggestions, getSuggestedAccounts, type SuggestedAccount } from "../../services/user.service";
import Icon from "../ui/Icon";
import { useUser } from "../../context/AuthContext";
import SuggestedAccountCard, { ChromeFollowButton } from "./SuggestedAccountCard";
import { SuggestedAccountRow } from "../Search/SuggestedAccountRow";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { ExploreSection } from "../Search/ExploreSection";

/** Rows shown before See all in Explore's clean list. */
const ROWS_COLLAPSED = 4;
import type { FollowState } from "../Search/SearchAccountChip";
import { queryClient } from "../../config/queryClient";
import { useAppTheme } from "../../context/ThemeContext";
import { MINIMAL_HAIRLINE, MINIMAL_INSET } from "../../theme/minimal";
import { followUser } from "../../services/user.service";
import { isRateLimitError, notifyRateLimited } from "../../libs/error-feedback";
import { toastError } from "../../libs/toast";
import { openFollowAllOffer } from "../../libs/follow-all-streak";

/**
 * The feed list's side padding (InfiniteVideoFeed's contentContainerStyle).
 * In minimal the section steps out over it, the same first guess FeedCard's
 * DEFAULT_LIST_GUTTER makes, so its hairline meets the posts' at both edges.
 */
const MINIMAL_LIST_GUTTER = 8;
/** The hairline between posts on the system theme's home feed. */
const CINEMATIC_HAIRLINE = "rgba(255,255,255,0.12)";

/** Page size. Matches the web carousel so both rails page identically. */
const BATCH_SIZE = 10;

/** Pull the next page once the row is down to this many cards. */
const LOW_WATER_MARK = 7;

/** How long a followed card shows "Following" before it folds away. */
const FOLLOWED_LINGER_MS = 320;

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

/** The fold: the card shrinks out and the rest of the row slides over. */
const FOLD_ANIMATION = LayoutAnimation.create(
  260,
  LayoutAnimation.Types.easeInEaseOut,
  LayoutAnimation.Properties.opacity,
);

interface SuggestedAccountsSectionProps {
  /** Explore lists it among its sections: its own spacing, no feed hairlines. */
  surface?: "feed" | "explore";
  /** Rows: Explore's clean list (one line per person, 4 then See all). */
  layout?: "rail" | "rows";
}

const SuggestedAccountsSection: React.FC<SuggestedAccountsSectionProps> = ({ surface = "feed", layout = "rail" }) => {
  usePerfProbe("SuggestedAccounts");
  const user = useUser() as { address?: string } | null;
  const { t } = useTranslation();
  const { isMinimal, theme, skin } = useAppTheme();
  // Immersive lays the home feed out as a cinematic list (FeedCard).
  const cinematic = surface === "feed" && !isMinimal && theme === "immersive" && !skin;
  const minimalRow = surface === "feed" && isMinimal;
  const [accounts, setAccounts] = useState<SuggestedAccount[]>([]);
  /** Addresses followed or dismissed this session — never shown again. */
  const [hiddenAddresses, setHiddenAddresses] = useState<Set<string>>(new Set());
  const [dismissed, setDismissed] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [failures, setFailures] = useState(0);
  const seenCursors = useRef(new Set<string>());
  const [cursor, setCursor] = useState<string | null>(null);
  const loadingRef = useRef(false);
  const mountedRef = useRef(true);
  const lingerTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const [loadingMore, setLoadingMore] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    const timers = lingerTimers.current;
    return () => {
      mountedRef.current = false;
      timers.forEach(clearTimeout);
    };
  }, []);

  const loadNextPage = useCallback(async () => {
    if (dismissed || !user?.address || loadingRef.current || !hasMore) return;
    loadingRef.current = true;
    setLoadingMore(true);
    const append = (items: SuggestedAccount[]) => {
      if (!mountedRef.current || !items.length) return;
      setAccounts((prev) => {
        const seen = new Set(prev.map((a) => a.address.toLowerCase()));
        const fresh = items.filter((a) => {
          const key = a.address?.toLowerCase();
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        return fresh.length ? [...prev, ...fresh] : prev;
      });
    };
    try {
      const page = await getRankedSuggestions(
        surface === "explore" ? "newest" : "active",
        cursor,
        BATCH_SIZE,
      );
      if (!mountedRef.current) return;
      append(page.items);
      if (page.nextCursor) {
        if (seenCursors.current.has(page.nextCursor)) {
          setFailures((n) => n + 1);
          return;
        }
        seenCursors.current.add(page.nextCursor);
      }
      setCursor(page.nextCursor);
      setHasMore(!!page.nextCursor);
      setFailures(0);
    } catch {
      // A missed page is not the end of the list. Keep the same cursor.
      if (!mountedRef.current) return;
      if (!cursor && failures === 0) {
        const fallback = await getSuggestedAccounts(BATCH_SIZE, 1);
        append(fallback.items);
      }
      if (mountedRef.current) setFailures((n) => n + 1);
    } finally {
      loadingRef.current = false;
      if (mountedRef.current) setLoadingMore(false);
    }
  }, [cursor, dismissed, failures, hasMore, surface, user?.address]);

  const visibleAccounts = useMemo(
    () =>
      accounts.filter(
        (a) => a.address && !hiddenAddresses.has(a.address.toLowerCase()),
      ),
    [accounts, hiddenAddresses],
  );

  // Back off after errors, including those from an end-of-scroll request.
  useEffect(() => {
    if (dismissed || !user?.address || loadingMore || !hasMore) return;
    if (failures > 0) {
      if (failures > 2) return;
      const timer = setTimeout(() => void loadNextPage(), failures === 1 ? 1200 : 5000);
      return () => clearTimeout(timer);
    }
    if (visibleAccounts.length < LOW_WATER_MARK) void loadNextPage();
  }, [dismissed, failures, visibleAccounts.length, hasMore, loadingMore, loadNextPage, user?.address]);

  // Cards in a row don't stretch to each other, so the mutual-friends line is
  // kept on every card when any card has one.
  const anyMutuals = useMemo(
    () => visibleAccounts.some((a) => (a.mutualConnections?.length ?? 0) > 0),
    [visibleAccounts],
  );

  const hide = useCallback((address: string) => {
    LayoutAnimation.configureNext(FOLD_ANIMATION);
    setHiddenAddresses((prev) => {
      const next = new Set(prev);
      next.add(address.toLowerCase());
      return next;
    });
  }, []);

  const unhide = useCallback((address: string) => {
    setHiddenAddresses((prev) => {
      if (!prev.has(address.toLowerCase())) return prev;
      const next = new Set(prev);
      next.delete(address.toLowerCase());
      return next;
    });
  }, []);

  // Read through a ref, so a new page of suggestions does not hand every card
  // a new callback and redraw them all while the row is being scrolled.
  const accountsRef = useRef(accounts);
  accountsRef.current = accounts;

  // Followed somewhere else, like their profile: the suggestion goes too.
  // A card followed here says Following first and leaves by its own timer.
  const viewer = user?.address?.toLowerCase();
  useEffect(() => {
    if (!viewer) return;
    return queryClient.getQueryCache().subscribe((event) => {
      const [name, by, target] = event.query.queryKey as unknown[];
      if (name !== "user-follow-status" || by !== viewer || typeof target !== "string" || event.type !== "updated") return;
      const state = event.query.state.data as FollowState | undefined;
      if (!state?.isFollowing && !state?.isFollowRequestPending) return;
      if (lingerTimers.current.has(target) || !accountsRef.current.some((a) => a.address?.toLowerCase() === target)) return;
      setHiddenAddresses((prev) => (prev.has(target) ? prev : new Set(prev).add(target)));
    });
  }, [viewer]);

  const handleDismissCard = useCallback(
    (address: string) => {
      hide(address);
    },
    [hide],
  );

  const handleDismissAll = useCallback(() => {
    setDismissed(true);
  }, []);

  const retryFollowRef = useRef<(address: string, name: string) => void>(() => {});

  const handleFollowChange = useCallback(
    (address: string, newState: FollowState, failed?: unknown) => {
      // A landed follow (or a sent request on a private account) retires the
      // suggestion immediately; a failure puts it back.
      // The card says Following for a moment first, so the tap visibly lands.
      const key = address.toLowerCase();
      const pending = lingerTimers.current.get(key);
      if (pending) clearTimeout(pending);
      lingerTimers.current.delete(key);
      if (newState.isFollowing || newState.isFollowRequestPending) {
        lingerTimers.current.set(key, setTimeout(() => {
          lingerTimers.current.delete(key);
          if (mountedRef.current) hide(address);
        }, FOLLOWED_LINGER_MS));
      } else {
        unhide(address);
        if (failed !== undefined) {
          const account = accountsRef.current.find((a) => a.address?.toLowerCase() === key);
          const name = account?.displayName || account?.username || "";
          if (isRateLimitError(failed)) notifyRateLimited();
          toastError(null, t("copy.71d4aa07bfe1", { defaultValue: "Couldn't follow this account" }), {
            description: name || undefined,
            actionLabel: t("common.retry", { defaultValue: "Retry" }),
            onActionPress: () => retryFollowRef.current(address, name),
          });
        }
      }
    },
    [hide, unhide, t],
  );

  // Retry from the notice: the card leaves again straight away and the call
  // goes out once more; a second failure brings it back the same way.
  retryFollowRef.current = (address: string) => {
    if (!user?.address) return;
    hide(address);
    followUser(user.address, address).catch((error) => {
      const msg = String((error as { message?: unknown } | null)?.message ?? error).toLowerCase();
      if (msg.includes("already")) return;
      handleFollowChange(address, { isFollowing: false, isFollowRequestPending: false }, error);
    });
  };

  // While this carousel is scrolling it blocks Home's page-turn gesture, so a
  // sideways drag here scrolls the carousel instead of switching feed tabs.
  // Must stay above the early return below so hook order is stable.
  const scrollGuard = useHorizontalScrollGuard();
  const sectionGuard = useHorizontalSectionGuard(scrollGuard);

  const renderItem: ListRenderItem<SuggestedAccount> = useCallback(
    ({ item, index }) => (
      <SuggestedAccountCard
        account={item}
        onFollowChange={handleFollowChange}
        onDismiss={handleDismissCard}
        isLast={index === visibleAccounts.length - 1}
        reasonRow={anyMutuals}
      />
    ),
    [handleFollowChange, handleDismissCard, visibleAccounts.length, anyMutuals],
  );

  const keyExtractor = useCallback((item: SuggestedAccount) => item.address, []);

  const handleEndReached = useCallback(() => {
    if (!failures) void loadNextPage();
  }, [failures, loadNextPage]);

  // Room under the cards: Android clips a horizontal list at its edge, and
  // the flat themes' buttons sit flush with the bottom of the card.
  const listContentStyle = useMemo(
    () => ({
      ...(visibleAccounts.length ? {} : { flexGrow: 1, justifyContent: "center" as const }),
      paddingHorizontal: isMinimal ? MINIMAL_INSET : cinematic ? 14 : surface === "explore" ? 16 : 8,
      paddingTop: 2, paddingBottom: 8,
    }),
    [isMinimal, cinematic, surface, visibleAccounts.length],
  );

  // With nothing to show, the cinematic feed still needs the line the post
  // above left out for this row.
  if (dismissed || (!visibleAccounts.length && (!user?.address || !hasMore || (!accounts.length && !failures && !cursor)))) {
    return cinematic ? <View style={styles.lineOnly} /> : null;
  }

  const refill = failures > 2 && !loadingMore ? (
    <TouchableOpacity accessibilityRole="button" onPress={() => void loadNextPage()}
      style={{ minWidth: 100, padding: 16, justifyContent: "center", alignItems: "center" }}>
      <Text className="text-white font-semibold">{t("common.retry", { defaultValue: "Retry" })}</Text>
    </TouchableOpacity>
  ) : loadingMore || failures > 0 || !visibleAccounts.length ? (
    <ActivityIndicator color="#A1A1AA" style={{ minWidth: 72, flex: 1 }} />
  ) : null;

  if (layout === "rows") {
    // A suggestion nobody asked for: when it can't load it stays away, not a lone "Retry" between two sections.
    if (!visibleAccounts.length && failures > 2) return null;
    if (!visibleAccounts.length) {
      return (
        <ExploreSection icon="subscriptions" title={t("copy.a94bfc8a15e8", { defaultValue: "Follow suggestions" })}>
          {/* Same inset and row height as the people who replace them. */}
          <PageContentSkeleton section count={ROWS_COLLAPSED} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
        </ExploreSection>
      );
    }
    const shown = expanded ? visibleAccounts : visibleAccounts.slice(0, ROWS_COLLAPSED);
    return (
      <ExploreSection
        icon="subscriptions"
        title={t("copy.a94bfc8a15e8", { defaultValue: "Follow suggestions" })}
        action={visibleAccounts.length > ROWS_COLLAPSED
          ? (expanded ? t("copy.94ea9b1d33a0", { defaultValue: "Show less" }) : t("stages.seeAll", { defaultValue: "See all" }))
          : undefined}
        onAction={() => setExpanded((v) => !v)}
        chevron={!expanded}
        // A real button in the header, the same as each row's Follow, so it
        // reads as an action for the whole list rather than loose text under it.
        extra={(
          <View testID="suggestions-follow-all">
            <ChromeFollowButton label={t("follow.followAll.button", "Follow all")} done={false} onPress={() => openFollowAllOffer()} />
          </View>
        )}
      >
        {shown.map((account) => (
          <SuggestedAccountRow key={account.address} account={account} onFollowChange={handleFollowChange} />
        ))}
      </ExploreSection>
    );
  }

  const list = (
    <FlatList
      data={visibleAccounts}
      renderItem={renderItem}
      keyExtractor={keyExtractor}
      horizontal
      showsHorizontalScrollIndicator={false}
      nestedScrollEnabled
      onEndReached={handleEndReached}
      onEndReachedThreshold={1.5}
      ListFooterComponent={refill}
      ListFooterComponentStyle={{ justifyContent: "center" }}
      style={!visibleAccounts.length ? { height: 210 } : undefined}
      contentContainerStyle={listContentStyle}
    />
  );

  const section = (
    // Minimal: a feed row like the posts around it — no gap below, one
    // full-width hairline under it, and the header held at the 16pt text inset.
    // System (the cinematic feed): the same, with the posts' 12pt rhythm and
    // their hairline. The post above it drops its own, so there is one line.
    <View
      collapsable={false}
      className={minimalRow || cinematic ? undefined : "mb-3"}
      style={[{ borderTopWidth: 0 }, minimalRow ? {
        marginHorizontal: -MINIMAL_LIST_GUTTER,
        paddingTop: 14,
        paddingBottom: 6, // + the list's own 8 below the cards
        borderBottomWidth: 1,
        borderBottomColor: MINIMAL_HAIRLINE,
      } : cinematic ? {
        marginHorizontal: -MINIMAL_LIST_GUTTER,
        paddingTop: 12,
        paddingBottom: 4, // + the list's own 8 below the cards
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: CINEMATIC_HAIRLINE,
      } : { paddingTop: surface === "explore" ? 4 : 12, paddingBottom: surface === "explore" ? 0 : 4 }]}
    >
      {/* Header row */}
      <View
        className="flex-row items-center justify-between mb-3"
        style={{ paddingHorizontal: isMinimal ? MINIMAL_INSET : cinematic ? 14 : surface === "explore" ? 16 : 8 }}
      >
        <Text className="text-white font-bold" style={{ fontSize: 16, letterSpacing: -0.2 }}>
          {t("copy.a94bfc8a15e8", { defaultValue: "Follow suggestions" })}
        </Text>
        <View style={styles.headActions}>
        <TouchableOpacity
          testID="suggestions-follow-all"
          accessibilityRole="button"
          onPress={() => openFollowAllOffer()}
          activeOpacity={0.85}
          hitSlop={{ top: 12, right: 6, bottom: 12, left: 12 }}
        >
          <Text style={[styles.followAllText, { color: '#A1A1AA' }]}>
            {t("follow.followAll.button", "Follow all")}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("common.close")}
          onPress={handleDismissAll}
          activeOpacity={0.7}
          hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}
        >
          <Icon name="X" size={18} color="#6F7174" />
        </TouchableOpacity>
        </View>
      </View>

      {/* Horizontal scroll */}
      {scrollGuard ? <GestureDetector gesture={scrollGuard}>{list}</GestureDetector> : list}
    </View>
  );

  return sectionGuard ? <GestureDetector gesture={sectionGuard}>{section}</GestureDetector> : section;
};

export default React.memo(SuggestedAccountsSection, perfPropsEqual("SuggestedAccounts"));

const styles = StyleSheet.create({
  headActions: { flexDirection: "row", alignItems: "center", gap: 16 },
  followAllText: { fontSize: 13, fontWeight: "600" },
  lineOnly: {
    marginHorizontal: -MINIMAL_LIST_GUTTER,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: CINEMATIC_HAIRLINE,
  },
});
