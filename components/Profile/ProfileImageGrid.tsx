import { MenuViewport } from "../Chat/MenuViewport";
import React, { memo, useCallback, useMemo, useRef, useState } from "react";
import { Platform, View, TouchableOpacity, StyleSheet, useWindowDimensions, type LayoutChangeEvent, type NativeSyntheticEvent, type NativeScrollEvent } from "react-native";
import SmartImage from "../common/SmartImage";
import { useTranslation } from "react-i18next";
import VisibleFeedCard, { useVisibleFeedCards } from "../Feed/VisibleFeedCard";
import { useProfileViewMode } from "../../libs/profileViewMode";
import type { UnifiedFeedItem as ImagePost } from "../../services/feed.unified.service";
import Icon from "../ui/Icon";
import MatureTileCover, { useMatureCovered } from "../Home/MatureTileCover";
import { buildFeedImageUrls, getImageUrl, getImageUrlApiSimple } from "../../libs/misc";
import { useAppTheme } from "../../context/ThemeContext";
import { useCinematicPhone } from "../../hooks/useCinematicPhone";
import { TAB_BAR_CONTENT_INSET } from "../../navigation/tabBarLayout";
import { PaneAnimatedFlatList } from "./profilePaneScroll";
import { hintedImageRatio } from "../../libs/image-size-hints";
import { profilePhotoRows } from "../../libs/profile-photo-rows";
import { profileHeaderBleed } from "./profileHeaderBleed";
import { PAGE_LEAD } from "../../libs/pageLead";
import { useAskAhead } from "../../hooks/useAskAhead";
import { ProfilePostsLoading, ProfileTilesLoading } from "./ProfileTabNote";

const imagePath = (post: ImagePost) => post.imageUrls?.[0] || post.imageUrl || post.thumbnailUrl || "";

// Resize known public images only. Leave API endpoints, signed URLs and
// files on the device intact.
function thumbnailUrl(path: string, width: number) {
  if (!path) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(path)) {
    return /^https?:/i.test(path) && !/[?#]/.test(path) ? getImageUrl(path, width) : path;
  }
  if (/^\/?feed-images\/[^/?#]+$/.test(path)) return buildFeedImageUrls([path], width)[0];
  if (/^\/?images\/[^/?#]+$/.test(path)) return getImageUrl(path, width);
  return getImageUrlApiSimple(path);
}

/** Rows of tiles still to be drawn when the next page is asked for: more of them than posts, they are shorter. */
const TILE_ROWS_AHEAD = 24;

interface ProfileImageGridProps {
  images: ImagePost[];
  listRef?: React.RefObject<import("react-native").FlatList<any> | null>;
  onImagePress?: (index: number) => void;
  onBeforeNavigate?: () => void;
  onEndReached?: () => void;
  scrollEnabled?: boolean;
  /** Either a plain callback, or a Reanimated worklet scroll handler. */
  onScroll?: ((e: NativeSyntheticEvent<NativeScrollEvent>) => void) | any;
  ListHeaderComponent?: React.ReactElement | null;
  ListEmptyComponent?: React.ReactElement | null;
  /** The first page is on its way: empty tiles where the photos will be. */
  loading?: boolean;
}

// Takes the grid's own press handler and its place in the grid: a closure made
// per tile by the row was new on every render and undid this memo.
const ImageTile = memo(function ImageTile({ post, index, width, aspectRatio, radius, placeholder, onImagePress }: {
  post: ImagePost;
  index: number;
  width: number;
  aspectRatio: number;
  radius: number;
  placeholder: string;
  onImagePress?: (index: number) => void;
}) {
  const { t } = useTranslation();
  const onPress = onImagePress ? () => onImagePress(index) : undefined;
  const path = imagePath(post);
  const uri = thumbnailUrl(path, width);
  const covered = useMatureCovered(post.contentRating);
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={post.mediaDescriptions?.[0] || post.description || t("profileImage.view")}
      disabled={!onPress}
      onPress={onPress}
      style={{ width, aspectRatio, borderRadius: radius, overflow: "hidden", backgroundColor: placeholder }}
    >
      {covered ? <MatureTileCover /> : <SmartImage
        source={uri || undefined}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        recyclingKey={uri}
        cachePolicy="memory-disk"
        transition={Platform.OS === "android" ? 0 : 150}
      />}
      {(post.imageUrls?.length ?? 0) > 1 && (
        <View style={s.multiIcon}>
          <Icon name="Copy" size={14} color="#fff" />
        </View>
      )}
    </TouchableOpacity>
  );
});

const ProfileImageGrid: React.FC<ProfileImageGridProps> = ({ images, listRef, onImagePress, onBeforeNavigate, onEndReached, scrollEnabled = true, onScroll, ListHeaderComponent, ListEmptyComponent, loading }) => {
  const viewMode = useProfileViewMode();
  const { theme, isMinimal, colors } = useAppTheme();
  const cinematicPhone = useCinematicPhone();
  const cinematic = cinematicPhone && !!ListHeaderComponent;
  const { width: screenWidth } = useWindowDimensions();
  const [layoutWidth, setLayoutWidth] = useState(0);
  const onLayout = useCallback((event: LayoutChangeEvent) => setLayoutWidth(event.nativeEvent.layout.width), []);
  const gridWidth = layoutWidth || screenWidth;
  const adaptive = theme !== "system" && !isMinimal;
  const padding = cinematic || isMinimal ? 0 : 8;
  const gap = isMinimal ? 1 : adaptive ? 8 : 2;
  const radius = adaptive && !cinematicPhone ? 12 : 0;

  const rows = useMemo(() => {
    let offset = 0;
    return profilePhotoRows(images.map(post => hintedImageRatio(imagePath(post))), adaptive)
      .map(({ start, count, tracks }) => {
        const width = Math.max(0, gridWidth - 2 * padding - (tracks.length - 1) * gap);
        const height = width / tracks.reduce((total, track) => total + track, 0);
        const row = { start, count, tracks, height, offset };
        offset += height + gap;
        return row;
      });
  }, [images, adaptive, gridWidth, padding, gap]);
  const imageKey = useCallback((item: ImagePost, index: number) => String(item.tokenId ?? item.id ?? index), []);
  const { visibilityStore, viewabilityConfig, onViewableItemsChanged } = useVisibleFeedCards(imageKey);
  const ask = useCallback(() => onEndReached?.(), [onEndReached]);
  const postDrawn = useAskAhead(images.length, ask);
  const rowDrawn = useAskAhead(rows.length, ask, TILE_ROWS_AHEAD);
  // Opening the tab asks for what fills it. That far ahead only once a finger moves it.
  const reading = useRef(false);
  const onDrag = useCallback(() => { reading.current = true; }, []);

  const renderRow = useCallback(
    ({ item: row, index: place }: { item: (typeof rows)[number]; index: number }) => {
      if (reading.current) rowDrawn(place);
      return <View style={[s.row, { gap, marginBottom: gap }]}>
        {images.slice(row.start, row.start + row.count).map((post, column) => {
          const index = row.start + column;
          return (
            <ImageTile
              key={imageKey(post, index)}
              post={post}
              index={index}
              width={row.height * row.tracks[column]}
              aspectRatio={row.tracks[column]}
              placeholder={colors.card}
              radius={radius}
              onImagePress={onImagePress}
            />
          );
        })}
      </View>;
    },
    [images, imageKey, gap, colors.card, radius, onImagePress, rowDrawn],
  );

  const renderPost = useCallback(
    ({ item, index }: { item: ImagePost; index: number }) => {
      postDrawn(index);
      return (
        <View className="px-2">
          <VisibleFeedCard
            item={item}
            cinematic={cinematic}
            store={visibilityStore}
            rowKey={imageKey(item, index)}
            allowAutoplay={false}
            onBeforeNavigate={onBeforeNavigate}
          />
        </View>
      );
    },
    [postDrawn, cinematic, visibilityStore, imageKey, onBeforeNavigate],
  );

  const getItemLayout = useCallback(
    (_: unknown, index: number) => ({ length: rows[index].height + gap, offset: rows[index].offset, index }),
    [rows, gap],
  );

  const emptyComponent = !loading ? ListEmptyComponent
    : viewMode === "list" ? <ProfilePostsLoading cinematic={cinematic} inset={8} />
    : <ProfileTilesLoading columns={3} count={9} ratio={1} gap={gap} radius={radius} />;

  if (images.length === 0 && !emptyComponent) return ListHeaderComponent ?? null;

  if (viewMode === "list") {
    return (
      <MenuViewport>
      <PaneAnimatedFlatList
        key="image-list"
        ref={listRef}
        data={images}
        keyExtractor={imageKey}
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        renderItem={renderPost}
        // Whole post cards. The default keeps ten screens of them each way.
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={7}
        ListHeaderComponent={ListHeaderComponent}
        ListEmptyComponent={emptyComponent}
        contentContainerStyle={{ paddingBottom: TAB_BAR_CONTENT_INSET }}
        scrollEnabled={scrollEnabled}
        onEndReached={onEndReached}
        onEndReachedThreshold={PAGE_LEAD}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
      />
      </MenuViewport>
    );
  }

  return (
    <PaneAnimatedFlatList
      ref={listRef}
      data={rows}
      keyExtractor={(row: (typeof rows)[number]) => String(row.start)}
      renderItem={renderRow}
      // A variable-height header isn't included in the row offsets.
      getItemLayout={ListHeaderComponent ? undefined : getItemLayout}
      onLayout={onLayout}
      contentContainerStyle={{ paddingHorizontal: padding, paddingBottom: TAB_BAR_CONTENT_INSET }}
      ListHeaderComponentStyle={profileHeaderBleed(padding, 0)}
      showsVerticalScrollIndicator={false}
      initialNumToRender={6}
      maxToRenderPerBatch={6}
      windowSize={5}
      onScrollBeginDrag={onDrag}
      removeClippedSubviews={false}
      scrollEnabled={scrollEnabled}
      onEndReached={onEndReached}
      onEndReachedThreshold={PAGE_LEAD}
      onScroll={onScroll}
      ListHeaderComponent={ListHeaderComponent}
      ListEmptyComponent={emptyComponent}
      scrollEventThrottle={16}
    />
  );
};

const s = StyleSheet.create({
  row: { flexDirection: "row" },
  multiIcon: { position: "absolute", top: 4, right: 4, backgroundColor: "rgba(0,0,0,0.4)", borderRadius: 6, padding: 3 },
});

export default memo(ProfileImageGrid);
