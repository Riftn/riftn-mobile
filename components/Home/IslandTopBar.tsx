import { useFeedPillRefreshing, setFeedPillMounted } from '../../libs/feed-pill-refresh';
import { useUprightWindow } from "../../hooks/useUprightWindow";
import React, { memo, useCallback, useEffect, useRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { menuEnter, menuExit } from './feedDrawerMotion';
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import ElectricLogo from "../common/ElectricLogo";
import DockLogoTarget from "../common/DockLogoTarget";
import Avatar from "../common/Avatar";
import Icon, { type IconName } from "../ui/Icon";
import NotificationBell from "../common/NotificationBell";
import { XmasFaceSnow, useChristmasDecor } from "../Christmas/XmasDecor";
import NavPillSurface, { NAV_PILL_RADIUS, NAV_PILL_SHADOW } from "../ui/NavPillSurface";
import { ScreenNames } from "../../navigation/ScreenNames";
import { useUser, useAuthState, useAuthActions } from "../../context/AuthContext";
import { getAvatarUrl } from "../../libs/misc";
import { useFeedNavItems } from "./FeedNavBar";
import FeedPillPullEffect from './FeedPillPullEffect';
import type { HomePullMotion } from '../../context/HomePullRefreshContext';
import { HeaderAccountButton } from "./HeaderAccountButton";
import { avatarRadius } from "../../libs/avatar-shape";
import { useAppTheme } from "../../context/ThemeContext";

// Use the same padded artwork and image box as the web capsule.
const MARK = require("../../assets/web-icons/dehub-island-logo.png");
const WORDMARK = require("../../assets/web-icons/riftn-wordmark-white.png");
export const PHONE_FEED_HEIGHT = 96;
const MARK_HEIGHT = 36;
export const ISLAND_CAPSULE_WIDTH = 147.5;
const HIT = { top: 8, bottom: 8, left: 8, right: 8 };
// The brand name, spoken for the mark. Not translated.
const BRAND_NAME = "Riftn";

/** Height of the capsule. */
const ISLAND_CAPSULE_HEIGHT = 44;
/** Clear space above and below it. */
export const ISLAND_CAPSULE_GAP = 6;
/** Room the capsule takes at the top of the screen; the first post clears it. */
export const ISLAND_BAR_HEIGHT = ISLAND_CAPSULE_HEIGHT + ISLAND_CAPSULE_GAP * 2;
/** The capsule's corner. */
const CAPSULE_RADIUS = NAV_PILL_RADIUS;
/** Riftn's soft corner (the badge plate, the tab pill): not a full circle. */
const RADIUS = 15;
/** The avatar, and the rows of the feed menu. */
const AVATAR_SIZE = 28;
const AVATAR_RADIUS = avatarRadius(AVATAR_SIZE);

/**
 * The system theme's home top bar: one centred capsule floating over the feed
 * with nothing painted around it (HomeScreen slides it away on a scroll down
 * and back on a scroll up). Laid out as a crest, three columns with the mark
 * dead centre: [avatar] [mark] [bell]. It hugs
 * its contents, with both side columns as wide as the wider one. The mark
 * goes Home (on Home: back to the top with a fresh feed); the avatar opens
 * the drawer; signed out, the bell asks you to log in.
 */
export const IslandCapsule = memo(function IslandCapsule({
  activeIndex,
  menuOpen,
  onSelectFeed,
  onShortsFilters,
  onLogoPress,
  onAvatarPress,
  pullMotion,
}: {
  activeIndex: number;
  menuOpen: boolean;
  onSelectFeed?: (index: number) => void;
  onShortsFilters?: () => void;
  /** Old feed-menu toggle; the mark no longer opens a menu. */
  onToggleMenu?: () => void;
  /** The mark: Home, or on Home back to the top with a fresh feed. */
  onLogoPress: () => void;
  /** Avatar: opens the drawer. */
  onAvatarPress?: () => void;
  pullMotion?: HomePullMotion;
}) {
  const refreshing = useFeedPillRefreshing();
  const pillId = useRef(Symbol("feed-pill")).current;
  useEffect(() => { setFeedPillMounted(pillId, true); return () => setFeedPillMounted(pillId, false); }, [pillId]);
  const { t } = useTranslation();
  // Christmas decorations: a Santa hat on your avatar (the bell wears its own).
  const xmas = useChristmasDecor();
  const { isSignedIn } = useAuthState();
  const user = useUser();
  const navigation = useNavigation<any>();
  const { width: screenWidth } = useUprightWindow();
  const { colors } = useAppTheme();
  const unread = user?.notificationCount || 0;
  const { requireAuth } = useAuthActions();
  // Signed out, the centre mark and the bell ask you to log in first.
  const onLeftPress = useCallback(
    () => (isSignedIn ? onAvatarPress?.() : requireAuth(() => {})),
    [isSignedIn, onAvatarPress, requireAuth],
  );
  const onBellPress = useCallback(
    () => requireAuth(() => navigation.navigate(ScreenNames.Notifications)),
    [navigation, requireAuth],
  );
  const feedNavItems = useFeedNavItems();
  const rail = useRef<ScrollView>(null);
  const positions = useRef<number[]>([]);
  useEffect(() => {
    const x = positions.current[activeIndex];
    if (x != null) rail.current?.scrollTo({ x: Math.max(0, x - screenWidth / 3), animated: true });
  }, [activeIndex, screenWidth]);
  if (onSelectFeed && onShortsFilters) {
    return <View style={styles.actions} pointerEvents="box-none">
      <Pressable onPress={() => onSelectFeed(0)} style={styles.action} accessibilityRole="button" accessibilityLabel={t("common.goBack")}>
        <Icon name="ArrowLeft" size={22} color={colors.foreground} />
      </Pressable>
      <View style={{ flex: 1 }} pointerEvents="none" />
      <Pressable onPress={onShortsFilters} style={styles.action} accessibilityRole="button" accessibilityLabel={t("filters.filters")}>
        <Icon name="SlidersHorizontal" size={22} color={colors.foreground} />
      </Pressable>
    </View>;
  }
  if (onSelectFeed) {
    return (
      <View style={[styles.phoneHeader, { backgroundColor: colors.background }]}>
        <View style={styles.actions}>
          <DockLogoTarget tint="#FFFFFF" style={styles.brand}>
            <ElectricLogo refreshing={refreshing} pullDistance={pullMotion?.distance} onPress={onLogoPress}
              source={WORDMARK} width={96} height={32} tint="#FFFFFF" label={BRAND_NAME} />
          </DockLogoTarget>
          <View style={{ flex: 1 }} />
          <Pressable onPress={isSignedIn ? onLeftPress : onAvatarPress} style={styles.action} accessibilityRole="button" accessibilityLabel={t("common.openMenu")}>
            {isSignedIn ? (
              <View>
                <Avatar uri={getAvatarUrl(user?.avatarImageUrl)} size={26} radius={13} name={user?.displayName || user?.username} />
              </View>
            ) : <Icon name="LayoutGrid" size={22} color="#fff" />}
          </Pressable>
          <Pressable onPress={onBellPress} style={styles.action} accessibilityRole="button"
            accessibilityLabel={unread > 0 ? t("common.notificationsUnread", { unread }) : t("nav.notifications")}>
            <Icon name="Bell" size={23} color="#fff" />
            {unread > 0 && <View style={styles.unreadDot} />}
          </Pressable>
          <Pressable onPress={() => navigation.navigate(ScreenNames.Explore)} style={styles.action} accessibilityRole="button" accessibilityLabel={t("common.search")}>
            <Icon name="Search" size={23} color="#fff" />
          </Pressable>
        </View>
        <ScrollView ref={rail} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.topics}>
          {feedNavItems.map((item, index) => (
            <Pressable key={item.postType} accessibilityRole="tab" accessibilityState={{ selected: index === activeIndex }}
              onLayout={e => {
                const x = e.nativeEvent.layout.x;
                positions.current[index] = x;
                if (index === activeIndex) rail.current?.scrollTo({ x: Math.max(0, x - screenWidth / 3), animated: false });
              }}
              onPress={() => {
                // Home is first: tapping it also brings the strip back to its start.
                if (item.postType === "all") rail.current?.scrollTo({ x: 0, animated: true });
                onSelectFeed(index);
              }} style={styles.topic}>
              <Text numberOfLines={1} style={[styles.topicText, index === activeIndex && styles.selectedTopic]}>
                {item.tooltip}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    );
  }
  const side = isSignedIn ? AVATAR_SIZE : 44;
  const capsuleWidth = ISLAND_CAPSULE_WIDTH + 2 * (side - AVATAR_SIZE);
  return (
    <View pointerEvents="box-none" style={styles.wrap}>
      <View style={[styles.capsule, { width: capsuleWidth, maxWidth: screenWidth - 32 }]}>
        <NavPillSurface />
        <View style={[styles.left, { width: side }]}>
          <View style={styles.sideInner}>
            {isSignedIn && <Pressable
              onPress={onLeftPress}
              hitSlop={HIT}
              accessibilityRole="button"
              accessibilityLabel={t("common.openMenu")}
              style={styles.avatarButton}
            >
              <View style={styles.avatar}>
                <Avatar
                  uri={getAvatarUrl(user?.avatarImageUrl)}
                  size={AVATAR_SIZE}
                  name={user?.displayName || user?.username}
                />
              </View>
              {xmas ? <XmasFaceSnow /> : null}
            </Pressable>}
            {!isSignedIn && <HeaderAccountButton action="signup" color="#FFFFFF" />}
          </View>
        </View>
        <DockLogoTarget tint="#FFFFFF" style={styles.mark}>
        <ElectricLogo refreshing={refreshing} pullDistance={pullMotion?.distance} onPress={onLogoPress} source={MARK} width={42}
          height={MARK_HEIGHT} tint="#FFFFFF" label={BRAND_NAME} style={styles.mark}
          hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }} />
        </DockLogoTarget>
        <View style={[styles.right, { width: side }]}>
          <View style={styles.sideInner}>
            {isSignedIn ? <Pressable
              onPress={onBellPress}
              hitSlop={HIT}
              accessibilityRole="button"
              accessibilityLabel={unread > 0 ? t("common.notificationsUnread", { unread }) : t("nav.notifications")}
              style={styles.bell}
            >
              <NotificationBell unread={unread} color="#FFFFFF" active={!menuOpen} />
            </Pressable> : <HeaderAccountButton action="signin" color="#FFFFFF" />}
          </View>
        </View>
        {pullMotion && !menuOpen ? <FeedPillPullEffect motion={pullMotion} refreshing={refreshing} width={capsuleWidth} /> : null}
      </View>
    </View>
  );
});

/**
 * The capsule's dropdown: one row per feed (a pick switches the pager, as a
 * swipe would), then Filters, which opens the current feed's filter panel.
 * Drawn in the capsule's own material.
 */
export const IslandFeedMenu = memo(function IslandFeedMenu({
  activeIndex,
  onSelect,
  phone = false,
  onFilters,
  onMenu,
  onClose,
}: {
  activeIndex: number;
  onSelect: (index: number) => void;
  phone?: boolean;
  onFilters: () => void;
  onMenu: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { requireAuth } = useAuthActions();
  const { isSignedIn: isAuthed } = useAuthState();
  const navigation = useNavigation<any>();
  const feedNavItems = useFeedNavItems();
  return (
    <Animated.View entering={menuEnter} exiting={menuExit} pointerEvents="box-none" style={[styles.menuWrap, phone && { top: PHONE_FEED_HEIGHT - ISLAND_CAPSULE_HEIGHT }]}>
      <View style={styles.menu}>
        <NavPillSurface />
        {feedNavItems.map((item, index) => {
          const current = index === activeIndex;
          return (
            <Pressable
              key={item.postType}
              onPress={() => onSelect(index)}
              accessibilityRole="menuitem"
              accessibilityState={{ selected: current }}
              style={({ pressed }) => [styles.menuRow, (pressed || current) && styles.menuRowOn]}
            >
              <Icon name={item.icon as IconName} size={16} color="#FFFFFF" strokeWidth={current ? 2.2 : 1.8} />
              <Text style={styles.menuLabel}>
                {item.tooltip}
              </Text>
              {current ? <Icon name="Check" size={16} color="#FFFFFF" strokeWidth={2.2} /> : null}
            </Pressable>
          );
        })}
        <View style={styles.menuDivider} />
        <View style={{ flexDirection: "row" }}>
          <Pressable onPress={onFilters} accessibilityRole="menuitem" accessibilityLabel={t("filters.filters")} style={styles.footerButton}>
            <Icon name="SlidersHorizontal" size={16} color="#FFFFFF" />
          </Pressable>
          <Pressable onPress={onMenu} accessibilityRole="menuitem" accessibilityLabel={t("common.openMenu")} style={styles.footerButton}>
            <Icon name="LayoutGrid" size={16} color="#FFFFFF" />
          </Pressable>
          <Pressable onPress={() => { onClose(); if (isAuthed) navigation.navigate(ScreenNames.Upload); else requireAuth(() => {}); }} accessibilityRole="menuitem" accessibilityLabel={t("sidebar.post")} style={styles.footerButton}>
            <Icon name="Plus" size={16} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  phoneHeader: { height: PHONE_FEED_HEIGHT, zIndex: 2 },
  actions: { height: 50, flexDirection: "row", alignItems: "center", paddingLeft: 12, paddingRight: 8 },
  brand: { width: 96, height: 44, justifyContent: "center" },
  action: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  unreadDot: { position: "absolute", right: 9, top: 8, width: 9, height: 9, borderRadius: 5, backgroundColor: "#f22" },
  topics: { alignItems: "center", paddingHorizontal: 12, gap: 8 },
  topic: { height: 44, justifyContent: "center" },
  topicText: { fontSize: 14, fontWeight: "600", color: "#f5f5f5", paddingHorizontal: 12, paddingVertical: 7, backgroundColor: "#272727", borderRadius: 8, overflow: "hidden" },
  selectedTopic: { backgroundColor: "#f5f5f5", color: "#101010" },
  wrap: {
    height: ISLAND_BAR_HEIGHT,
    zIndex: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  capsule: {
    height: ISLAND_CAPSULE_HEIGHT,
    borderRadius: CAPSULE_RADIUS,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    zIndex: 2,
    ...NAV_PILL_SHADOW,
  },
  left: { minWidth: AVATAR_SIZE, flexDirection: "row", alignItems: "center", justifyContent: "flex-start" },
  right: { minWidth: AVATAR_SIZE, flexDirection: "row", alignItems: "center", justifyContent: "flex-end" },
  sideInner: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatarButton: { width: AVATAR_SIZE, height: AVATAR_SIZE, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  avatar: { width: AVATAR_SIZE, height: AVATAR_SIZE, borderRadius: AVATAR_RADIUS, overflow: "hidden" },
  mark: { width: 71.5, height: ISLAND_CAPSULE_HEIGHT, flexShrink: 0, justifyContent: "center", alignItems: "center" },
  bell: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  menuWrap: { position: "absolute", top: ISLAND_CAPSULE_GAP, left: 0, right: 0, alignItems: "center", zIndex: 1, overflow: "hidden" },
  menu: {
    width: ISLAND_CAPSULE_WIDTH,
    padding: 6,
    paddingTop: ISLAND_CAPSULE_HEIGHT + 6,
    borderRadius: CAPSULE_RADIUS,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  footerButton: { flex: 1, height: 40, alignItems: "center", justifyContent: "center" },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 40,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  menuRowOn: { backgroundColor: "rgba(255,255,255,0.15)" },
  menuLabel: { flex: 1, color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  menuDivider: { height: 1, marginVertical: 4, marginHorizontal: 8, backgroundColor: "rgba(255,255,255,0.15)" },
});
