import React from "react";
import { StyleSheet, View } from "react-native";
import { DarkRoomProvider, useAppTheme } from "../../context/ThemeContext";
import { getAvatarUrl } from "../../libs/misc";
import { FEED_BENTO_RADIUS } from "../../libs/feed-image-layout";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";
import { PostBgLayer, ProfilePostBgArtContext, usePostOwnBg, useResolvedPostBg } from "../Profile/PostBackground";
import { gridTileKind } from "../Profile/ProfileGridTile";

/**
 * The backdrop half of FeedPostBgHost, loaded only once the reader turned the
 * setting on. The post's own backdrop wins, else the creator's profile one:
 * the look the post has on their profile and on its own page
 * (FeedDetailScreen). Not a plain text post, or no backdrop: card untouched.
 */
export default function FeedPostBgInner({ item, active = true, topChromeInset, children }: {
  item: UnifiedFeedItem;
  /** First Home row under the see-through top bar (System): keep the backdrop below it. */
  topChromeInset?: number;
  /** On screen: moving backdrops only move while this is true. */
  active?: boolean;
  children: React.ReactElement;
}) {
  const text = !(item as any).isRepost && gridTileKind(item) === "text";
  const own = usePostOwnBg(text ? (item as any) : null);
  const minter = text ? String(item.minterUser?.address ?? (item as any).minter ?? "") || undefined : undefined;
  const profileBg = useResolvedPostBg(minter, text ? item.minterUser?.customs : null);
  const bg = text ? own ?? profileBg : null;
  const { theme, skin, isMinimal } = useAppTheme();
  if (!bg) return children;
  // Only System's cinematic Home slides its first card under the top bar.
  const chrome = theme === "immersive" && !skin && !isMinimal ? topChromeInset ?? 0 : 0;
  const rawArt = item.minterUser?.avatarImageUrl ? getAvatarUrl(item.minterUser.avatarImageUrl, 96) : "";
  return (
    <ProfilePostBgArtContext.Provider value={/^https?:/.test(rawArt) ? rawArt : null}>
      {/* Drawn as in System (white words, clear card) on the backdrop in every
          theme; a light backdrop gets a veil so the words read. */}
      <DarkRoomProvider>
        <View className="dark-surface" style={[styles.host, chrome ? { marginTop: 6 + chrome } : null]}>
          <PostBgLayer bg={bg} active={active} seed={String(item.tokenId ?? item.id ?? "")} />
          {bg.tone === "light" ? <View pointerEvents="none" style={styles.veil} /> : null}
          {React.cloneElement(children as React.ReactElement<{ flat?: boolean }>, { flat: true })}
        </View>
      </DarkRoomProvider>
    </ProfilePostBgArtContext.Provider>
  );
}

const styles = StyleSheet.create({
  host: { borderRadius: FEED_BENTO_RADIUS, overflow: "hidden", marginVertical: 6 },
  veil: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.6)" },
});
