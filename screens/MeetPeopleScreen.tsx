/**
 * riftn.com/meet: new members and suggested people as one stack of cards.
 * Swipe right follows, left skips. Same as web MeetPeoplePage.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { Easing, interpolate, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import SkeletonBlock from "../components/Feed/SkeletonBlock";
import ScreenHeader from "../components/ScreenHeader";
import Avatar from "../components/common/Avatar";
import NameBadge from "../components/common/NameBadge";
import SmartImage from "../components/common/SmartImage";
import { KitButton, PageEmpty, useKitColors } from "../components/page/PageKit";
import { useAuth, useUser } from "../context/AuthContext";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import { joinedAgoLabel, useNewMembers } from "../hooks/useNewMembers";
import { followStatusOptions, useSearchFollowStates } from "../hooks/useSearchFollowState";
import { reportActionError } from "../libs/error-feedback";
import { haptic } from "../libs/haptics";
import { mixPeople, readSkips, saveSkips, swipeChoice, type MeetPerson } from "../libs/meet-people";
import { buildFeedImageUrls, buildImageUrl, getAvatarUrl, getCoverUrl, getDefaultBanner } from "../libs/misc";
import { canScreenshotPost } from "../libs/post-shot";
import { personHandle, personName } from "../libs/person-name";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";
import { getFeedNFTs } from "../services/feed.service";
import { followUser, getRankedSuggestions, type SuggestedAccount } from "../services/user.service";

type Choice = "follow" | "skip";
const GUTTER = 16;

/** Up to three pictures from their newest posts, only ones anyone may see. */
function usePostPictures(address: string) {
  return useQuery({
    queryKey: ["meet-people-posts", address.toLowerCase()],
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async () => {
      const { result } = await getFeedNFTs({ minter: address, unit: 9 });
      return ((result ?? []) as any[]).flatMap((post) => {
        if (!canScreenshotPost(post)) return [];
        const picture = buildFeedImageUrls(post.imageUrls?.slice(0, 1), 280)[0] || buildImageUrl(post.tokenId, post.imageUrl, 280);
        return picture ? [picture] : [];
      }).slice(0, 3) as string[];
    },
  });
}

function useReason({ user, joinedAt }: MeetPerson): string | null {
  const { t } = useTranslation();
  if (joinedAt) return t("meetPeople.joined", { defaultValue: "Joined {{when}}", when: joinedAgoLabel(joinedAt) });
  if (user.followsYou || user.reason === "follows_you") return t("copy.3457098e7042", { defaultValue: "Follows you" });
  const known = (user.mutualConnections ?? []).slice(0, 2).map((friend) => personName(friend)).join(", ");
  if (known) return t("copy.fef6a1a97127", { defaultValue: "Followed by {{value1}}", value1: known });
  if (user.reason === "engagement_overlap") return t("meetPeople.sameTaste", { defaultValue: "Likes the same posts as you" });
  return null;
}

function PersonCard({ person, top, thrown, stays, onChoose, onOpen }: {
  person: MeetPerson;
  top: boolean;
  /** Set by the buttons: the card leaves as if it was swiped. */
  thrown: Choice | null;
  /** Signed out: a follow asks to sign in first, so the card slides back. */
  stays: boolean;
  onChoose: (choice: Choice) => void;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const c = useKitColors();
  const calm = useReducedMotion();
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);
  const front = useSharedValue(top ? 1 : 0);
  const left = useRef(false);
  const { user } = person;
  const { data: pictures } = usePostPictures(user.address);
  const reason = useReason(person);
  const name = personName(user);
  const away = width + 80;

  useEffect(() => { front.value = withTiming(top ? 1 : 0, { duration: 180 }); }, [front, top]);

  const leave = useCallback((choice: Choice) => {
    if (left.current) return;
    haptic.tap();
    if (stays && choice === "follow") {
      x.value = withSpring(0, { damping: 30, stiffness: 340 });
      onChoose(choice);
      return;
    }
    left.current = true;
    x.value = withTiming(choice === "follow" ? away : -away, { duration: calm ? 0 : 240, easing: Easing.in(Easing.quad) }, () => {
      runOnJS(onChoose)(choice);
    });
  }, [away, calm, onChoose, stays, x]);

  useEffect(() => { if (top && thrown) leave(thrown); }, [leave, thrown, top]);

  const letGo = useCallback((offset: number, speed: number) => {
    const choice = swipeChoice(offset, speed);
    if (choice) leave(choice);
    else x.value = withSpring(0, { damping: 30, stiffness: 340 });
  }, [leave, x]);

  const pan = useMemo(() => Gesture.Pan()
    .enabled(top)
    .activeOffsetX([-12, 12])
    .failOffsetY([-16, 16])
    .onUpdate((event) => { x.value = event.translationX; })
    .onEnd((event) => { runOnJS(letGo)(event.translationX, event.velocityX); }), [letGo, top, x]);

  const card = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value },
      { translateY: (1 - front.value) * 10 },
      { rotate: `${calm ? 0 : interpolate(x.value, [-300, 0, 300], [-9, 0, 9])}deg` },
      { scale: 0.96 + front.value * 0.04 },
    ],
  }));
  const followInk = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [30, 110], [0, 1], "clamp") }));
  const skipInk = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [-110, -30], [1, 0], "clamp") }));
  const square = c.isMinimal || c.cardMaterial?.borderRadius === 0;

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        style={[StyleSheet.absoluteFill, styles.card, { backgroundColor: c.card, borderColor: c.hairline, zIndex: top ? 2 : 1 }, square && { borderRadius: 0 }, card]}
        accessibilityElementsHidden={!top}
        importantForAccessibility={top ? "auto" : "no-hide-descendants"}
      >
        <Pressable onPress={onOpen} disabled={!top} accessibilityRole="button" accessibilityLabel={name} style={{ flex: 1 }}>
          <View style={styles.pictures}>
            {pictures?.length
              ? pictures.map((uri) => <SmartImage key={uri} source={{ uri }} contentFit="cover" style={{ flex: 1 }} />)
              : <SmartImage source={user.coverImageUrl ? { uri: getCoverUrl(user.coverImageUrl, width) } : getDefaultBanner(user.address)} contentFit="cover" style={{ flex: 1 }} />}
          </View>
          <View style={styles.who}>
            <Avatar uri={user.avatarImageUrl ? getAvatarUrl(user.avatarImageUrl, 56) : undefined} size={56} name={name} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={styles.nameRow}>
                <Text className="text-white" style={styles.name} numberOfLines={1}>{name}</Text>
                <NameBadge user={user} address={user.address} size={16} lineHeight={22} />
              </View>
              <Text className="text-theme-neutrals-400" style={styles.reason} numberOfLines={1}>{reason ?? personHandle(user)}</Text>
            </View>
          </View>
          {user.aboutMe?.trim() ? <Text className="text-theme-neutrals-300" style={styles.about} numberOfLines={2}>{user.aboutMe.trim()}</Text> : null}
        </Pressable>
        <Animated.View pointerEvents="none" style={[styles.stamp, { left: 16 }, followInk]}>
          <Text style={styles.stampText}>{t("meetPeople.follow", { defaultValue: "Follow" })}</Text>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[styles.stamp, { right: 16 }, skipInk]}>
          <Text style={styles.stampText}>{t("meetPeople.skip", { defaultValue: "Skip" })}</Text>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

export default function MeetPeopleScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const queryClient = useQueryClient();
  const { requireAuth } = useAuth();
  const { showUserProfile } = useUserProfileSheet();
  const me = useUser() as { address?: string; walletAddress?: string } | null;
  const viewer = me?.walletAddress || me?.address || "";
  const viewerRef = useRef(viewer);
  viewerRef.current = viewer;
  const [skips, setSkips] = useState(readSkips);
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set());
  const [thrown, setThrown] = useState<{ address: string; choice: Choice } | null>(null);

  const newcomers = useNewMembers(60);
  const suggested = useInfiniteQuery({
    queryKey: ["meet-people-suggested", viewer.toLowerCase()],
    queryFn: ({ pageParam }) => getRankedSuggestions("active", pageParam, 10),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    initialPageParam: null as string | null,
    enabled: !!viewer,
    staleTime: 5 * 60_000,
  });
  const statuses = useSearchFollowStates(viewer, newcomers.data?.map((member) => member.address) ?? []);

  const people = useMemo(() => {
    const fresh = (newcomers.data ?? []).filter((member) => {
      const status = statuses[member.address.toLowerCase()];
      return viewer ? !!status && !status.isFollowing && !status.isFollowRequestPending : true;
    });
    return mixPeople(
      fresh.map((member) => ({
        user: { address: member.address, username: member.username ?? undefined, displayName: member.displayName, avatarImageUrl: member.avatarUrl, badgeBalance: member.badgeBalance } as SuggestedAccount,
        joinedAt: member.joinedAt,
      })),
      suggested.data?.pages.flatMap((page) => page.items) ?? [],
    ).filter(({ user }) => !done.has(user.address.toLowerCase()) && !skips[user.address.toLowerCase()]);
  }, [done, newcomers.data, skips, statuses, suggested.data, viewer]);

  // Keep a few cards ahead.
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = suggested;
  useEffect(() => {
    if (people.length < 5 && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [people.length, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  const back = useCallback((key: string) => setDone((before) => { const next = new Set(before); next.delete(key); return next; }), []);

  const choose = useCallback((person: MeetPerson, choice: Choice) => {
    const { address } = person.user;
    const key = address.toLowerCase();
    setThrown(null);
    if (choice === "skip" || viewerRef.current) setDone((before) => new Set(before).add(key));
    if (choice === "skip") {
      setSkips((before) => {
        const next = { ...before, [key]: Date.now() };
        saveSkips(next);
        return next;
      });
      return;
    }
    const follow = async () => {
      const wallet = viewerRef.current;
      if (!wallet) return;
      setDone((before) => new Set(before).add(key));
      try {
        const answer = await followUser(wallet, address);
        queryClient.setQueryData(followStatusOptions(wallet, address).queryKey, {
          isFollowing: answer.status === "following",
          isFollowRequestPending: answer.status === "pending",
        });
      } catch (error) {
        back(key);
        reportActionError(error, t("copy.a78d6408b3da", { defaultValue: "Couldn't follow this member" }));
      }
    };
    requireAuth(() => { void follow(); });
  }, [back, queryClient, requireAuth, t]);

  const first = people[0];
  const press = (choice: Choice) => { if (first) setThrown({ address: first.user.address, choice }); };
  const waiting = newcomers.isLoading || suggested.isLoading || isFetchingNextPage || (!!viewer && !!newcomers.data?.some((member) => !statuses[member.address.toLowerCase()]));
  const failed = newcomers.isError && (suggested.isError || !viewer);
  const cardWidth = Math.min(width - GUTTER * 2, 440);

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={t("meetPeople.title", { defaultValue: "Meet people" })} icon="communities" />
      {first ? (
        <View style={[styles.page, { width: cardWidth, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }]}>
          <View style={styles.stack}>
            {people.slice(0, 2).reverse().map((person) => {
              const top = person === first;
              return (
                <PersonCard
                  key={person.user.address.toLowerCase()}
                  person={person}
                  top={top}
                  thrown={top && thrown?.address === person.user.address ? thrown.choice : null}
                  stays={!viewer}
                  onChoose={(choice) => choose(person, choice)}
                  onOpen={() => showUserProfile(person.user.address)}
                />
              );
            })}
          </View>
          <View style={styles.buttons}>
            <KitButton variant="quiet" label={t("meetPeople.skip", { defaultValue: "Skip" })} onPress={() => press("skip")} style={{ flex: 1 }} />
            <KitButton label={t("meetPeople.follow", { defaultValue: "Follow" })} onPress={() => press("follow")} style={{ flex: 1 }} />
          </View>
        </View>
      ) : waiting ? (
        <View style={[styles.page, { width: cardWidth, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }]}>
          <SkeletonBlock area style={[styles.stack, { borderRadius: 16 }]} />
          <View style={styles.buttons}><View style={{ height: 44 }} /></View>
        </View>
      ) : failed ? (
        <PageEmpty icon="communities" title={t("common.failedToLoad")} action={<KitButton variant="quiet" label={t("common.tryAgain", { defaultValue: "Try again" })} onPress={() => { void newcomers.refetch(); if (viewer) void suggested.refetch(); }} />} />
      ) : (
        <PageEmpty
          icon="communities"
          title={t("meetPeople.done", { defaultValue: "You have met everyone for now" })}
          action={Object.keys(skips).length ? <KitButton label={t("meetPeople.again", { defaultValue: "Show skipped people" })} onPress={() => { saveSkips({}); setSkips({}); setDone(new Set()); }} /> : undefined}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignSelf: "center", paddingTop: 8 },
  stack: { flex: 1, maxHeight: 600 },
  buttons: { flexDirection: "row", gap: 12, marginTop: 24, marginBottom: 8 },
  card: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  pictures: { flex: 1, flexDirection: "row", gap: 2 },
  who: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16 },
  nameRow: { flexDirection: "row", alignItems: "center" },
  name: { fontSize: 16, lineHeight: 22, fontWeight: "600", flexShrink: 1 },
  reason: { fontSize: 14, lineHeight: 19 },
  about: { fontSize: 14, lineHeight: 20, paddingHorizontal: 16, paddingBottom: 16, marginTop: -4 },
  stamp: { position: "absolute", top: 16, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: "rgba(0,0,0,0.7)" },
  stampText: { color: "#FFFFFF", fontSize: 16, fontWeight: "600" },
});
