import BadgeArtwork from "../common/BadgeArtwork";
import { PremiumMark } from "../Premium/PremiumMark";
import LoadErrorState from "../ui/LoadErrorState";
import { useSheetClosed } from '../../hooks/useSheetClosed';
import { PAGE_LEAD } from "../../libs/pageLead";
/**
 * Reaction Info Sheet
 * ===================
 * Who reacted to a post, and with what — grouped by reaction. Opened from the
 * ⓘ at the end of the reaction tray (hold the thumbs-up to get there).
 *
 * AUTHOR-ONLY, ON BOTH SIDES
 * The ⓘ only appears on your own posts, but the gate that counts is the
 * server's: /api/post-likers answers everyone else with `canViewLikers: false`
 * and an empty list. So an empty `data` is ambiguous on its own — read
 * `canViewLikers` before deciding nobody reacted.
 *
 * NEGATIVE REACTIONS ARE ANONYMOUS
 * The server never sends person rows for dislike/poo — not even to the author.
 * Those sections are skipped here rather than rendered as bare count headers;
 * their tallies still show on the post's own buttons.
 *
 * The chrome here is the same construction as CommentBottomSheet (opaque
 * overlay, pan-to-dismiss off the grabber) so the two read as one
 * family; it is a separate sheet because reactions are no longer part of the
 * comments surface at all.
 */

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  Modal,
  Platform,
  Pressable,
  SectionList,
  useWindowDimensions,
  StyleSheet,
} from "react-native";
import PageContentSkeleton from "../common/PageContentSkeleton";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  runOnJS,
  Easing,
} from "react-native-reanimated";
import DraggableSheet, { SheetScrollView } from "../ui/DraggableSheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "../ui/Icon";
import SocialAvatar from "../common/SocialAvatar";
import SmartImage from "../common/SmartImage";
import { useTranslation } from "react-i18next";
import { engagementWeight, formatEngagementWeight } from "../../libs/engagement-weight";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { getPostLikers, type LikerUser } from "../../services/nft.service";
import { NEGATIVE_REACTIONS, REACTION_LIST, type PostReaction } from "../../libs/reactions";
import { getAvatarUrl, getBadgeUrlFor } from "../../libs/misc";
import { SHEET_GLASS_FILL, SHEET_GLASS_BORDER } from "../../theme/sheetGlass";
import { SheetGlassFill } from "../ui/SheetGlass";
import SheetBackdrop, { useSheetBackdrop } from "../ui/SheetBackdrop";

import { formatCount } from '../../libs/format-count';
import ItemMenuHost from "../common/ItemMenuHost";
import SafetyHost from "../Safety/SafetyHost";
import { holdPerson } from "../../libs/item-menu";
import { personName } from "../../libs/person-name";
import SheetEmpty from "../ui/SheetEmpty";
const SHEET_FRACTION = 0.7;
const PAGE_LIMIT = 50;

interface ReactionInfoSheetProps {
  visible: boolean;
  onClose: () => void;
  tokenId: number | string;
}

interface ReactionSection {
  key: PostReaction;
  emoji: string;
  label: string;
  /** Total for the whole post — `data` is only what has loaded so far. */
  total: number;
  data: LikerUser[];
}

const PersonRow: React.FC<{ item: LikerUser; onPress: (address: string) => void }> = memo(
  ({ item, onPress }) => {
    const displayName = personName(item);
    const weight = engagementWeight(item.badgeBalance, undefined, item.username);
    const badge = item.hideBadgeAndBalance ? null : getBadgeUrlFor(item);
    const handlePress = useCallback(() => onPress(item.address), [onPress, item.address]);

    return (
      <Pressable
        onPress={handlePress}
        onLongPress={() => holdPerson(item, handlePress)}
        style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 10 }}
      >
        <SocialAvatar address={item.address} uri={getAvatarUrl(item.avatarImageUrl)} size={38} name={displayName} />
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={{ color: "#F9FBFF", fontWeight: "600", fontSize: 14 }} numberOfLines={1}>
            {displayName}
          </Text>
          {!!item.username && (
            <Text style={{ color: "#8B8D90", fontSize: 13, marginTop: 1 }} numberOfLines={1}>
              @{item.username}
            </Text>
          )}
        </View>
        {weight > 1 && !item.hideBadgeAndBalance && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginRight: 8 }}>
            <PremiumMark address={item.address} size={16}>
              {badge ? <BadgeArtwork source={badge} style={{ width: 18, height: 18 }} /> : null}
            </PremiumMark>
            <Text style={{ color: "#8B8D90", fontSize: 12 }}>{formatEngagementWeight(weight)}</Text>
          </View>
        )}
        <Icon name="ChevronRight" size={16} color="#6F7174" />
      </Pressable>
    );
  },
);

const ReactionInfoSheetComponent: React.FC<ReactionInfoSheetProps> = ({
  visible,
  onClose,
  tokenId,
}) => {
  const { t } = useTranslation();
  const pendingProfile = useRef<string | null>(null);
  const [sheetHidden, setSheetHidden] = useState(false);
  const insets = useSafeAreaInsets();
  const { showUserProfile } = useUserProfileSheet();
  const { height: screenHeight } = useWindowDimensions();
  const SHEET_HEIGHT = screenHeight * SHEET_FRACTION;
  const translateY = useSharedValue(SHEET_HEIGHT);
  const backdropOpacity = useSharedValue(0);
  const backdrop = useSheetBackdrop();
  const [isFullyClosed, setIsFullyClosed] = useSheetClosed(visible);

  const [people, setPeople] = useState<LikerUser[]>([]);
  const [counts, setCounts] = useState<Partial<Record<PostReaction, number>> | null>(null);
  const [anonymousCount, setAnonymousCount] = useState(0);
  const [weightedTotal, setWeightedTotal] = useState<number | undefined>();
  const [canView, setCanView] = useState(true);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);

  const fetchPage = useCallback(
    async (pageNum: number) => {
      if (pageNum === 0) { setLoading(true); setFailed(false); }
      else setLoadingMore(true);
      try {
        const res = await getPostLikers({ tokenId, page: pageNum, limit: PAGE_LIMIT });
        setCanView(res.canViewLikers);
        setCounts(res.reactionCounts);
        if (pageNum === 0) setWeightedTotal(res.weightedTotalCount);
        if (pageNum === 0) setAnonymousCount(res.anonymousBadgeHolderCount ?? 0);
        setPeople((prev) => (pageNum === 0 ? res.data : [...prev, ...res.data]));
        setPage(pageNum);
        setHasMore(!!res.pagination?.hasMore);
      } catch (e) {
        console.error("[ReactionInfoSheet] fetch error:", e);
        if (pageNum === 0) { setPeople([]); setFailed(true); }
        setHasMore(false);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [tokenId],
  );

  useEffect(() => {
    if (visible) {
      setSheetHidden(false);
      setIsFullyClosed(false);
      fetchPage(0);
      translateY.value = withTiming(0, { duration: 300, easing: Easing.out(Easing.cubic) });
      backdropOpacity.value = withTiming(1, { duration: 250 });
    } else if (translateY.value >= SHEET_HEIGHT - 1) {
      // Its own swipe or close button already slid it off: drop the window now.
      backdropOpacity.value = 0;
      setIsFullyClosed(true);
    } else {
      // Closed from outside (a pick, a send): slide it away before the window goes.
      translateY.value = withTiming(
        SHEET_HEIGHT,
        { duration: 220, easing: Easing.in(Easing.cubic) },
        () => {
          runOnJS(setIsFullyClosed)(true);
        },
      );
      backdropOpacity.value = withTiming(0, { duration: 180 });
    }
    // fetchPage is stable per tokenId; re-running on every render would refetch
    // the list underneath the reader. SHEET_HEIGHT stays out for the same
    // reason: a split-screen or fold resize must not refetch an open sheet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, translateY, backdropOpacity, fetchPage]);

  const closeSheet = useCallback(() => {
    translateY.value = withTiming(
      SHEET_HEIGHT,
      { duration: 220, easing: Easing.in(Easing.cubic) },
      () => {
        runOnJS(onClose)();
      },
    );
    backdropOpacity.value = withTiming(0, { duration: 180 });
  }, [translateY, backdropOpacity, onClose, SHEET_HEIGHT]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropOpacity.value }));

  const openPendingProfile = useCallback(() => {
    const address = pendingProfile.current;
    pendingProfile.current = null;
    if (!address) return;
    onClose();
    showUserProfile(address);
  }, [onClose, showUserProfile]);

  // Android slides out in JS and sends no onDismiss. iPhone waits for
  // onDismiss, with a backstop in case it never arrives, so a tapped name
  // always opens its profile (Requests board 17a853f0).
  useEffect(() => {
    if (!sheetHidden) return;
    const timer = setTimeout(openPendingProfile, Platform.OS === "ios" ? 700 : 220);
    return () => clearTimeout(timer);
  }, [sheetHidden, openPendingProfile]);

  const handlePersonPress = useCallback((address: string) => {
    if (pendingProfile.current) return;
    pendingProfile.current = address;
    setSheetHidden(true);
  }, []);

  /**
   * The server hands rows back already in taxonomy order, so sections only ever
   * gain members as later pages land — nothing reshuffles mid-scroll.
   */
  const sections = useMemo<ReactionSection[]>(() => {
    const byReaction = new Map<PostReaction, LikerUser[]>();
    people.forEach((person) => {
      const key = (person.reaction ?? "like") as PostReaction;
      const bucket = byReaction.get(key);
      if (bucket) bucket.push(person);
      else byReaction.set(key, [person]);
    });
    return REACTION_LIST
      // Negative reactions are anonymous — the server never sends their
      // person rows, so they could only render as a bare count header here.
      // Their tallies still show on the post's own buttons.
      .filter((meta) => !NEGATIVE_REACTIONS.includes(meta.key))
      .map((meta) => ({
        key: meta.key,
        emoji: meta.emoji,
        label: meta.label,
        total: counts?.[meta.key] ?? byReaction.get(meta.key)?.length ?? 0,
        data: byReaction.get(meta.key) ?? [],
      }))
      .filter((section) => section.total > 0 || section.data.length > 0);
  }, [people, counts]);

  const totalReactions = useMemo(
    () => weightedTotal ?? sections.reduce((sum, section) => sum + section.total, 0),
    [sections, weightedTotal],
  );

  if (!visible && isFullyClosed) return null;

  return (
    <Modal visible={(visible || (Platform.OS === "android" && !isFullyClosed)) && !sheetHidden} onDismiss={openPendingProfile} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={closeSheet}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
          <SheetBackdrop backdrop={backdrop} />
          <Pressable style={{ flex: 1 }} onPress={closeSheet} />
        </Animated.View>

        <DraggableSheet
          offset={translateY}
          onPullClose={closeSheet}
          enabled={visible}
          headerHeight={56}
          style={[glassStyles.sheet, { height: SHEET_HEIGHT, paddingBottom: insets.bottom }]}
        >
          <SheetGlassFill backdropBlurred={backdrop.blurred} style={[StyleSheet.absoluteFill, glassStyles.overlay]} />

          <Animated.View className="items-center py-2.5">
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.2)" }} />
            <Text style={{ color: "#F9FBFF", fontSize: 18, fontWeight: "700", marginTop: 8, alignSelf: "stretch", paddingHorizontal: 16 }}>
              {t("reactionInfo.title")}
              {totalReactions > 0 && <Text style={{ color: "#8B8D90", fontWeight: "400" }}> · {formatCount(totalReactions)}</Text>}
            </Text>
          </Animated.View>

          {loading ? (
            <PageContentSkeleton section round count={7} style={{ paddingTop: 12 }} />
          ) : !canView ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <SheetEmpty icon="lock" text={t("reactionInfo.privateTitle")} />
            </View>
          ) : failed ? (
            <LoadErrorState compact onRetry={() => fetchPage(0)} />
          ) : sections.length === 0 && anonymousCount === 0 ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <SheetEmpty icon="profile" text={t("reactionInfo.empty")} />
            </View>
          ) : (
            <SectionList
              renderScrollComponent={(props) => <SheetScrollView {...props} />}
              sections={sections}
              keyExtractor={(item, index) => `${item.address}-${index}`}
              renderItem={({ item }) => <PersonRow item={item} onPress={handlePersonPress} />}
              renderSectionHeader={({ section }) => (
                <View style={glassStyles.sectionHeader}>
                  <Text style={{ fontSize: 15 }}>{section.emoji}</Text>
                  <Text style={{ color: "#F9FBFF", fontSize: 13, fontWeight: "600", marginLeft: 8 }}>
                    {t(`reactionInfo.labels.${section.key}`, section.label)}
                  </Text>
                  <Text style={{ color: "#8B8D90", fontSize: 13, marginLeft: 6 }}>{section.total}</Text>
                </View>
              )}
              ListHeaderComponent={anonymousCount > 0 ? (
                <View style={glassStyles.anonymousRow}>
                  <Icon name="EyeOff" size={16} color="#A1A1AA" />
                  <Text style={{ color: "#D4D4D8", fontSize: 13, marginLeft: 8 }}>
                    {t("reactionInfo.privateLikes", { total: formatCount(anonymousCount) })}
                  </Text>
                </View>
              ) : null}
              stickySectionHeadersEnabled={false}
              onEndReached={() => {
                if (hasMore && !loadingMore && !loading) fetchPage(page + 1);
              }}
              onEndReachedThreshold={PAGE_LEAD}
              ListFooterComponent={
                loadingMore ? (
                  <PageContentSkeleton section round count={1} style={{ paddingVertical: 12 }} />
                ) : null
              }
              contentContainerStyle={{ paddingBottom: 24 }}
            />
          )}
        </DraggableSheet>
      <ItemMenuHost nested active={visible && !sheetHidden} />
      <SafetyHost nested active={visible && !sheetHidden} />
      </GestureHandlerRootView>
    </Modal>
  );
};

const glassStyles = StyleSheet.create({
  sheet: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: "hidden",
  },
  overlay: {
    backgroundColor: SHEET_GLASS_FILL,
    borderTopWidth: 1,
    borderColor: SHEET_GLASS_BORDER,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  anonymousRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
});

export const ReactionInfoSheet = memo(ReactionInfoSheetComponent);
export default ReactionInfoSheet;
