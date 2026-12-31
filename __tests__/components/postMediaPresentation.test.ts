import { readFileSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '..', '..');
const readSource = (...path: string[]) => readFileSync(join(root, ...path), 'utf8');

describe('post media presentation', () => {
  it('hands captions and dubbed audio to the fullscreen player with its clock in milliseconds', () => {
    const feed = readSource('components', 'Home', 'FeedVideoPlayer.tsx');
    const fullscreen = readSource('screens', 'FullscreenVideoScreen.tsx');
    expect(fullscreen).toMatch(/ownsVideo && tokenId != null && [^<]*<CaptionOverlay/);
    const overlay = fullscreen.match(/<CaptionOverlay[^>]+>/)?.[0];
    expect(overlay).toContain('tokenId={tokenId}');
    expect(overlay).toContain('player={player}');
    expect(overlay).toContain('positionMs={currentTime * 1000}');
    expect(fullscreen).toContain('player.timeUpdateEventInterval = 0.5');
    expect(feed).toMatch(/!isContentGated && ownsVideo && [^<]*<CaptionOverlay/);
  });

  it('fills both loading posters and playback on the phone detail card without dropping post controls', () => {
    const detail = readSource('screens', 'FeedDetailScreen.tsx');
    const card = readSource('components', 'Home', 'FeedCard.tsx');
    const video = readSource('components', 'Home', 'FeedVideoPlayer.tsx');

    expect(detail).toMatch(/\) : item \?[\s\S]*?<FeedCard\s+item=\{item\}\s+postPage\s+inlinePostCard\s+fullContent/);
    expect(card).toContain('postPage={fullContent}');
    expect(card).toContain('inlinePostCard={inlinePostCard}');
    expect(video).toContain('inlinePostCard={props.inlinePostCard}');
    expect(video.match(/feedVideoFit\(windowSize.width, postPage, [^;]+, inlinePostCard\)/g)).toHaveLength(3);
  });

  it('shares the measured card width and reserves the strip only when controls render', () => {
    const video = readSource('components', 'Home', 'FeedVideoPlayer.tsx');
    expect(video).toContain('const inlineWidth = props.inlinePostCard ? cardWidth : props.inlineWidth');
    expect(video.match(/inlineWidth=\{inlineWidth\}/g)).toHaveLength(2);
    expect(video).toContain('splitControls ? stripHeight : thinLine ? FEED_LINE_HEIGHT : 0, !inlinePostCard || active');
    expect(video).toContain('splitControls ? stripHeight : thinLine ? FEED_LINE_HEIGHT : 0, !inlinePostCard || (!isProcessing && !isFailed)');
  });

  it('keeps image drawer backing out of static theme styles and hides the covered grid', () => {
    const drawer = readSource('components', 'Home', 'ImageFeedDrawer.tsx');
    const home = readSource('screens', 'HomeScreen.tsx');
    const staticStyles = drawer.slice(drawer.indexOf('const styles = StyleSheet.create'));

    expect(drawer).toContain('useAppTheme()');
    expect(drawer).toContain('testID="image-feed-surface"');
    expect(drawer).toContain('fullscreen ? skin.page : "transparent"');
    expect(staticStyles).not.toMatch(/(?:backgroundColor|color):\s*colors\./);
    expect(home).toContain('style={[styles.pagerViewport, feedClipStyle, drawerRevealStyle]}');
    expect(home).toContain('opacity: imageFeedOpen.value ? Math.max(drawerSwipe.value, 1 - imageFeedCover.value) : 1');
    expect(home).toContain('importantForAccessibility={imageFeed ? "no-hide-descendants" : "auto"}');
  });

  it('prioritizes the primary image on the post detail screen', () => {
    const detail = readSource('screens', 'FeedDetailScreen.tsx');
    const feedCard = readSource('components', 'Home', 'FeedCard.tsx');
    const containedImage = readSource('components', 'Home', 'ContainedFeedImage.tsx');
    const gallery = readSource('components', 'Home', 'FeedImageGallery.tsx');

    expect(detail).toContain('prioritizeMedia');
    expect(feedCard).toContain('priority={prioritizeMedia ? "high" : "normal"}');
    expect(gallery).toContain("priority={prioritizeMedia && index === 0 ? 'high' : 'normal'}");
    expect(containedImage).toContain('priority={priority}');
  });

  it('keeps breathing room inside link-preview metadata', () => {
    const preview = readSource('components', 'common', 'LinkPreviewCard.tsx');

    expect(preview).toContain('paddingHorizontal: 12, paddingBottom: 12, paddingTop: 14');
  });

  it('separates post content from its metadata row', () => {
    const feedCard = readSource('components', 'Home', 'FeedCard.tsx');

    expect(feedCard).toContain('<View className="flex-row flex-wrap items-center gap-3 pt-3">');
    expect(feedCard).not.toContain('<View className="flex-row items-center gap-2 pt-1.5">');
  });

  it('clips feed photos to the same radius as their bento on Android', () => {
    const card = readSource('components', 'Home', 'FeedCard.tsx');
    const containedImage = readSource('components', 'Home', 'ContainedFeedImage.tsx');

    expect(card).toContain('borderRadius: FEED_BENTO_RADIUS');
    // Square in the minimal theme and the cinematic system feed, where the
    // bento it matches is gone too.
    expect(containedImage).toContain('borderRadius: edgeToEdge || postPage || frame ? 0 : FEED_BENTO_RADIUS');
    expect(containedImage).toContain('const edgeToEdge = isMinimal || bleed;');
    expect(containedImage).toContain('overflow: "hidden"');
    expect(containedImage).toContain('style={{ width: "100%", height: "100%" }}');
  });

  it('runs home feed media edge to edge under the Immersive theme only', () => {
    const card = readSource('components', 'Home', 'FeedCard.tsx');
    const list = readSource('components', 'Home', 'InfiniteVideoFeed.tsx');

    expect(card).toContain('const cinematicFeed = cinematic && theme === "immersive" && !skin && !isMinimal && !immersive && !flat;');
    expect(card).toContain('<FeedBleedContext.Provider value={feedBleed}>');
    // Preserve the current 20pt spacing around the full-width separator.
    expect(card).toMatch(/paddingVertical: 20,\s+borderBottomWidth: StyleSheet\.hairlineWidth,/);
    expect(list).toContain('      cinematic\n');
  });

  it('reserves the Immersive toolbar height once above the home feed', () => {
    const home = readSource('screens', 'HomeScreen.tsx');
    const list = readSource('components', 'Home', 'InfiniteVideoFeed.tsx');
    const card = readSource('components', 'Home', 'FeedCard.tsx');

    expect(home).toContain('const islandHeight = PHONE_FEED_HEIGHT;');
    expect(home).toContain('const feedInset = island ? islandHeight : headerHeight;');
    expect(home).toContain('const postFeedInset = feedInset;');
    expect(home).toContain('headerInset={postFeedInset}');
    expect(home).not.toContain('firstRowInset={postFeedFirstRowInset}');
    expect(list).toContain('topChromeInset={item.__listKey === firstRowKey ? firstCardInset : undefined}');
    // A video keeps running to the top; its chip and buttons move to the
    // bottom of the media, and the tools menu opens upward from there.
    expect(card).toContain('const chipAtBottom = chipOverMedia && leadInset > 0;');
    expect(card).toContain('fromBottom={chipAtBottom ? bottomBand + 8 : undefined}');
    expect(card).toContain('onAskAi={handleAiPress}');
  });

  it('keeps phone video identities below playback without a contrast gradient', () => {
    const card = readSource('components', 'Home', 'FeedCard.tsx');
    expect(card).toContain('chipOverMedia && (phoneVideoRow || leadInset > 0)');
    expect(card).toContain('videoHeaderBelow && { position: "relative"');
    expect(card).toContain('!videoHeaderBelow && !chipAtBottom');
  });

  it('puts the first post chrome in the bottom corners, lifting only over the player bar', () => {
    const card = readSource('components', 'Home', 'FeedCard.tsx');
    const player = readSource('components', 'Home', 'FeedVideoPlayer.tsx');
    const chrome = readSource('components', 'Home', 'CinematicChrome.tsx');

    expect(card).toContain('const bottomBand = mediaBarUp ? CINEMATIC_BOTTOM_BAND : CINEMATIC_BOTTOM_BAND_LOW;');
    expect(card).toContain('setBarUp: chipAtBottom ? setMediaBarUp : undefined,');
    expect(card).toContain('[styles.cinematicBottom, mediaBarUp && styles.cinematicBottomLifted]');
    expect(card).toContain('cinematicBottom: { bottom: CINEMATIC_EDGE, right: 6, alignItems: "flex-end" },');
    expect(card).toContain('bare={videoHeaderBelow || chipAtBottom}');
    expect(player).toContain('const barUp = !hideControls && (splitControls || showControls);');
    expect(player).toContain('setBarUp?.(barUp);');
    // No backing behind the bare icons, and a 32pt tap area.
    expect(chrome).toContain('bare ? styles.bareButton : styles.button');
    expect(chrome).toContain('const BARE_ICON = 22;');
    expect(chrome).toContain('export const CINEMATIC_BARE_BUTTON = 32;');
  });

  it('draws one hairline at the who-to-follow row, under it', () => {
    const list = readSource('components', 'Home', 'InfiniteVideoFeed.tsx');
    const suggested = readSource('components', 'Home', 'SuggestedAccountsSection.tsx');

    expect(list).toContain('hideDivider={item.__listKey === beforeSuggestedKey || beforeShortsKeys.has(item.__listKey)}');
    expect(suggested).toContain('borderBottomColor: CINEMATIC_HAIRLINE,');
    expect(suggested).toContain('return cinematic ? <View style={styles.lineOnly} /> : null;');
  });

  it('sends the capsule mark Home instead of opening a feed menu', () => {
    const home = readSource('screens', 'HomeScreen.tsx');
    const island = readSource('components', 'Home', 'IslandTopBar.tsx');

    expect(home).toContain('const showNavPill = !island || feedProfileVisible || !!imageFeed || !!feedPost;');
    expect(home).not.toContain('<IslandFeedMenu');
    expect(home).toContain('onLogoPress={handleIslandLogo}');
    expect(island).toContain('onPress={onLogoPress}');
    expect(island).toContain('{ backgroundColor: colors.background }');
  });

  it('sends a Home tab press on another home feed back to the Home feed', () => {
    const home = readSource('screens', 'HomeScreen.tsx');
    const list = readSource('components', 'Home', 'InfiniteVideoFeed.tsx');

    expect(home).toContain('answersTabPress={feedType === "all"}');
    expect(home).toContain('if (activeIndexRef.current === 0) return;');
    expect(home).toContain('handleNavPostTypeChange("all");');
    expect(list).toContain('if (!answersTabPress || !isFocused || !active) return;');
  });

  it('keeps photos and videos within 55% of the screen and shares the picture fit', () => {
    const containedImage = readSource('components', 'Home', 'ContainedFeedImage.tsx');
    const video = readSource('components', 'Home', 'FeedVideoPlayer.tsx');

    expect(containedImage).toContain('postPageMaxHeightFor(screenHeight),');
    // Whole photo, except a shorter photo filling a framed gallery, and a very
    // tall feed photo filling the column at the cap (the post page shows it whole).
    expect(containedImage).toContain('contentFit={frame || fills || tallCrop ? "cover" : "contain"}');
    expect(containedImage).toContain('const tallCrop = !frame && !postPage && !compact');
    expect(containedImage).toContain('alignItems: postPage ? "center" : "flex-start"');
    expect(containedImage).toContain('screenHeight * 0.55');
    expect(video).toContain('const INLINE_MAX_SCREEN = 0.55;');
    expect(video).toContain('screenHeight * INLINE_MAX_SCREEN');
    expect(video).toContain('return fullWidth;');
    expect(video.match(/const posterFit = feedVideoFit/g)).toHaveLength(2);
    expect(video.match(/contentFit=\{posterFit\}/g)).toHaveLength(2);
    expect(video).toContain('feedVideoBox(measuredAspect, frameWidth, pictureHeight, videoFit)');
    expect(video).toContain('contentFit={pictureBox ? "fill" : videoFit}');
    expect(video).toContain('const frameWidth = inlineWidth ?? mediaBoxWidth(windowSize, isMinimal, mediaAspect, postPage, splitControls, lineGain)');
    expect(video).toContain('width: frameWidth');
    expect(video).toContain('height: frameHeight');
    expect(video).toContain('alignSelf: "flex-start"');
    // Explicit dimensions keep the reserved transport strip inside the cap.
    expect(video).not.toMatch(/container: \{[^}]*aspectRatio/);
  });

  it('keeps post action controls evenly inset from every bento edge', () => {
    const card = readSource('components', 'Home', 'FeedCard.tsx');

    expect(card).toContain('paddingTop: 12,');
    expect(card).toContain('paddingHorizontal: 12,');
    expect(card).toContain('paddingBottom: 12,');
    expect(card).not.toContain('paddingBottom: 24,');
  });

  it('caches recently decoded feed images and releases hidden audio players', () => {
    const containedImage = readSource('components', 'Home', 'ContainedFeedImage.tsx');
    const imageGrid = readSource('components', 'Home', 'HomeImageGrid.tsx');
    const audioPlayer = readSource('components', 'Home', 'AudioPostPlayer.tsx');
    const musicFeed = readSource('components', 'Music', 'MusicFeed.tsx');
    const home = readSource('screens', 'HomeScreen.tsx');

    expect(containedImage).toContain('cachePolicy="memory-disk"');
    expect(imageGrid).toContain('cachePolicy="memory-disk"');
    expect(audioPlayer).toContain('if (isVisible && isFocused) return;');
    expect(audioPlayer).toContain('player.remove()');
    expect(musicFeed).toContain('useRowVisibility(store, shelfKey)');
    expect(musicFeed).toContain('const playing = active && isVisible');
    expect(musicFeed).toContain('isVisible={playing} isAutoplayActive={playing}');
    expect(musicFeed).not.toContain('setVisibleIds');
    expect(imageGrid).toContain('useRowVisibility(canAnimate ? store : null, rowKey)');
    expect(imageGrid).not.toContain('animate={isVisible}');
    expect(home).toContain('active={isPlaybackActive}');
  });
});
