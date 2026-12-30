import React, { memo, useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Animated, I18nManager, Image, Keyboard, Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import Avatar from "../common/Avatar";
import Icon from "../ui/Icon";
import type { IconName } from "../ui/Icon";
import { MediaControlIcon } from "../common/MediaControlGlyph";
import { formatCompactNumber } from "../../libs/numbers.util";
import { useAppTheme } from "../../context/ThemeContext";
import { MONO_TEXT } from "../../theme/skins";
import { prefetchUserProfile } from "../../hooks/useUserProfileData";
import NameBadge from "../common/NameBadge";
import { PostShopButton } from "./PostShopButton";

/** Corner controls: bare glyphs over the media, quiet squares on a theme surface. */
export const STAGE_SQUARE = 40;
export const STAGE_SQUARE_RADIUS = 10;


type GlassSquareProps = {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** Sits on a theme surface rather than over the media. */
  plain?: boolean;
  size?: number;
  flip?: boolean;
};

export function StageGlassSquare({ icon, label, onPress, plain, size = STAGE_SQUARE, flip }: GlassSquareProps) {
  const { skin } = useAppTheme();
  const radius = skin?.square ? 0 : STAGE_SQUARE_RADIUS;
  // Over the media it is a bare outlined glyph, no square behind it.
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        styles.square,
        { width: size, height: size, borderRadius: radius },
        plain
          ? { backgroundColor: "rgba(255,255,255,0.06)", borderColor: "rgba(255,255,255,0.10)" }
          : { backgroundColor: "transparent", borderWidth: 0 },
      ]}
    >
      <View style={flip && I18nManager.isRTL ? { transform: [{ scaleX: -1 }] } : undefined}>
        {plain ? <Icon name={icon} size={20} color="#FFFFFF" /> : <MediaControlIcon name={icon} size={20} />}
      </View>
    </TouchableOpacity>
  );
}

/** Leaves the post page the same way the old header did, keyboard first. */
export function useStageBack() {
  const navigation = useNavigation<any>();
  const lock = useRef(false);
  return useCallback(() => {
    if (lock.current) return;
    lock.current = true;
    setTimeout(() => { lock.current = false; }, 600);
    Keyboard.dismiss();
    if (navigation.canGoBack?.()) navigation.goBack();
  }, [navigation]);
}

/**
 * Image, video and audio posts on phones: no top bar, only this small back
 * icon over the media. It sits exactly where the mini player's back button
 * lands, so when that strip appears on scroll it grows out of the icon.
 */
export const PostStageBackIcon = memo(function PostStageBackIcon({ hidden }: { hidden: boolean }) {
  const { t } = useTranslation();
  const { skin } = useAppTheme();
  const back = useStageBack();
  const shown = useRef(new Animated.Value(hidden ? 0 : 1)).current;
  useEffect(() => {
    Animated.timing(shown, { toValue: hidden ? 0 : 1, duration: 140, useNativeDriver: true }).start();
  }, [hidden, shown]);
  return (
    <Animated.View
      pointerEvents={hidden ? "none" : "box-none"}
      style={[styles.backIcon, { opacity: shown }]}
      testID="post-stage-back-icon"
    >
      <TouchableOpacity
        onPress={back}
        activeOpacity={0.7}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={t("common.goBack")}
        style={[styles.backIconButton, { borderRadius: skin?.square ? 0 : STAGE_SQUARE_RADIUS }]}
      >
        <View style={I18nManager.isRTL ? { transform: [{ scaleX: -1 }] } : undefined}>
          <MediaControlIcon name="ArrowLeft" size={20} />
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
});

type ChromeProps = {
  onMore?: () => void;
  /** Over the media (immersive) or as a plain row above a text post. */
  overMedia: boolean;
};

/** Back and options — over the media as glass squares, or a plain row. */
export const PostStageChrome = memo(function PostStageChrome({ onMore, overMedia }: ChromeProps) {
  const { t } = useTranslation();
  const back = useStageBack();
  return (
    <View
      pointerEvents="box-none"
      style={overMedia ? styles.chromeOver : styles.chromeRow}
      testID="post-stage-chrome"
    >
      <StageGlassSquare icon="ArrowLeft" label={t("common.goBack")} onPress={back} plain={!overMedia} flip />
      <View style={{ flex: 1 }} pointerEvents="none" />
      {onMore ? <StageGlassSquare icon="Ellipsis" label={t("player.moreOptions")} onPress={onMore} plain={!overMedia} /> : null}
    </View>
  );
});

/** Video utilities belong to the details panel under the player. */
export const PostStageActions = memo(function PostStageActions({ onMore, onBoost, shopTokenId }: { onMore?: () => void; onBoost?: () => void; shopTokenId?: string | number | null }) {
  const { t } = useTranslation();
  if (!onMore && !onBoost) return null;
  return (
    <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 4, marginTop: 8 }} testID="post-panel-actions">
      {shopTokenId != null ? (
        <PostShopButton tokenId={shopTokenId}>
          {(open) => <StageGlassSquare icon="ShoppingCart" label={t("fractions.forSaleTab")} onPress={open} plain size={32} />}
        </PostShopButton>
      ) : null}
      {onBoost ? <StageGlassSquare icon="Zap" label={t("feedCard.boostPost")} onPress={onBoost} plain size={32} /> : null}
      {onMore ? <StageGlassSquare icon="Ellipsis" label={t("player.moreOptions")} onPress={onMore} plain size={32} /> : null}
    </View>
  );
});

type CreatorProps = {
  avatarUrl?: string;
  displayName: string;
  username?: string;
  address?: string;
  followers?: number;
  badgeImage?: any;
  onUserPress: () => void;
  /** Hidden on the viewer's own post. */
  showFollow: boolean;
  following: boolean;
  pending: boolean;
  onFollow: () => void;
  onMore?: () => void;
  /** The post, so it gets a trolley when it is for sale. */
  shopTokenId?: string | number | null;
};

/** The creator under the media: avatar, name and badge, handle · followers, Follow. */
export const PostStageCreator = memo(function PostStageCreator({
  avatarUrl,
  displayName,
  username,
  address,
  followers,
  badgeImage,
  onUserPress,
  showFollow,
  following,
  pending,
  onFollow,
  onMore,
  shopTokenId,
}: CreatorProps) {
  const { t } = useTranslation();
  const { skin } = useAppTheme();
  const mono = skin?.mono ? MONO_TEXT : null;
  const sub = [
    username ? `@${username}` : null,
    followers != null && followers > 0 ? t("follow.countFollowers", { compact: formatCompactNumber(followers) }) : null,
  ].filter(Boolean).join(" · ");
  const followed = following || pending;
  return (
    <View style={styles.creator} testID="post-stage-creator">
      <Pressable onPress={onUserPress} onPressIn={() => prefetchUserProfile(username || address, { displayName, avatarUrl, badgeImage })} hitSlop={6} style={styles.identity} accessibilityRole="button" accessibilityLabel={displayName}>
        <Avatar
          uri={avatarUrl && avatarUrl !== "default-avatar" ? avatarUrl : undefined}
          size={40}
          name={displayName || username}
        />
        <View style={styles.identityText}>
          <View style={styles.nameRow}>
            <Text numberOfLines={1} style={[styles.name, mono]}>{displayName}</Text>
            <NameBadge address={address} badge={badgeImage} size={15.5} lineHeight={20} rowGap={4} />
          </View>
          {sub ? <Text numberOfLines={1} style={styles.handle}>{sub}</Text> : null}
        </View>
      </Pressable>
      {showFollow ? (
        <TouchableOpacity
          onPress={onFollow}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityState={{ selected: followed }}
          style={[
            styles.follow,
            { borderRadius: skin?.square ? 0 : 10 },
          ]}
        >
          <Text style={[styles.followText, followed && styles.followTextOn]}>
            {pending ? t("follow.requested") : following ? t("follow.following") : t("follow.follow")}
          </Text>
        </TouchableOpacity>
      ) : null}
      {shopTokenId != null ? (
        <PostShopButton tokenId={shopTokenId}>
          {(open) => <StageGlassSquare icon="ShoppingCart" label={t("fractions.forSaleTab")} onPress={open} plain size={34} />}
        </PostShopButton>
      ) : null}
      {onMore ? <StageGlassSquare icon="Ellipsis" label={t("player.moreOptions")} onPress={onMore} plain size={34} /> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  // Lined up with the mini player's back square (strip at top 6 / left 8,
  // 60 tall, 10 inner padding, 1px border).
  backIcon: { position: "absolute", top: 18, left: 19, zIndex: 31 },
  backIconButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  square: { alignItems: "center", justifyContent: "center", borderWidth: 1, overflow: "hidden" },
  chromeOver: {
    // Same inset from the top as from the sides, so the corner buttons sit
    // evenly in the media's corners.
    position: "absolute",
    top: 12,
    left: 12,
    right: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    zIndex: 10,
  },
  chromeRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 10, paddingBottom: 4 },
  creator: { flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 2 },
  identity: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minWidth: 0 },
  identityText: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 4, height: 20 },
  name: { color: "#F9FBFF", fontSize: 15.5, fontWeight: "700", flexShrink: 1 },
  handle: { color: "#A6A9AC", fontSize: 13, marginTop: 1 },
  // As quiet as the dots beside it: same height, no fill, one thin hairline.
  follow: { height: 34, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.22)", backgroundColor: "transparent" },
  followText: { fontSize: 13, fontWeight: "500", color: "#F4F4F5" },
  followTextOn: { color: "rgba(255,255,255,0.76)" },
});
