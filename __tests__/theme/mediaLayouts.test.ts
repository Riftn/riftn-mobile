import { readFileSync } from "fs";
import { resolve } from "path";
import { profileAvatarRadius } from "../../libs/avatar-shape";

const source = (path: string) => readFileSync(resolve(__dirname, "../..", path), "utf8");

it("limits animated Shorts images to the active foreground photo", () => {
  const viewer = source("screens/ShortsViewerScreen.tsx");
  const photos = source("components/Post/ShortsPhotoPager.tsx");
  expect(viewer).toContain("images={photoMedia.imageUrls} active={isActive}");
  expect(viewer).toContain("source={backdropSource} autoplay={false}");
  expect(viewer.match(/source=\{thumbnail\} autoplay=\{false\}/g)).toHaveLength(1);
  expect(source("components/Home/TappedPicture.tsx")).toContain("source={from.picture} autoplay={false}");
  expect(photos).toContain("<BlurSafeImage source={url} autoplay={false}");
  expect(photos).toContain("<Image source={url} autoplay={active}");
  expect(source("components/common/BlurSafeImage.tsx")).toContain("autoplay={autoplay}");
});

it("keeps Scroller tools on the permitted menu routes and page sections flat", () => {
  const drawer = source("components/Profile/ScrollerProfileDrawer.tsx");
  expect(drawer).toContain("useAllowedMenuItems()");
  expect(drawer).toContain("menuRoute(item.screen, item.params, item.tab)");
  expect(drawer).toMatch(/closeProfileSheetForLink\(\);\s*navigation\.dispatch\(menuRoute/);
  expect(drawer).toContain("screenWidth * 0.85");
  expect(drawer).toContain("initialNumToRender={Math.ceil(height / 48) + 1}");
  expect(drawer).toContain("data={tools}");
  expect(drawer).toContain("onShow={show}");
  expect(drawer).toContain("Gesture.Pan()");
  expect(drawer).toContain("cancelAnimation(progress)");
  expect(drawer).toContain("progress.value + event.translationX / width");
  expect(drawer).toContain('right: 0, top: 0, bottom: 0, width');
  expect(drawer).not.toContain('width, flex: 1');
  expect(drawer).toContain("marginBottom: insets.bottom");
  const picker = source("components/Settings/ThemeColorPicker.tsx");
  expect(picker).toContain("width: '20%', minWidth: 44, height: 44");
  expect(picker).toContain("marginVertical: 16, padding: 16");
  expect(source("components/Profile/ScrollerMenuButton.tsx")).toContain('className="dark-surface"');
  expect(source("components/page/PageKit.tsx")).toContain("const scrollerCard: ViewStyle | false = c.scroller &&");
});

it("uses the same media summary on both profile entry points", () => {
  for (const file of ["Profile/ProfileHeader", "UserProfile/UserProfileHeader"]) {
    const header = source(`components/${file}.tsx`);
    expect(header).toContain("<MediaProfileSummary");
    expect(header).toContain("open={!scroller || expanded} fixedHeight={108}");
    expect(header).toContain("open={expanded} resizeOnly");
    expect(header).toContain("numberOfLines={!media || expanded ? undefined : scroller ? 3 : 2}");
    expect(header).toContain("open={!media || expanded}");
    expect(header).toContain("profileAvatarRadius(themeChoice, PROFILE_AVATAR_SIZE)");
  }
  const skeleton = source("components/UserProfile/UserProfileSkeleton.tsx");
  expect(skeleton).toContain("const faceRadius = profileAvatarRadius(themeChoice, PROFILE_AVATAR_SIZE)");
  expect(skeleton).toContain("radius={faceRadius}");
  expect(skeleton).toContain("borderRadius: faceRadius");
  expect(source("components/Profile/ProfilePinnedBar.tsx")).toContain("profileAvatarRadius(themeChoice, 32)");
  for (const size of [96, 32]) {
    expect(profileAvatarRadius("scroller-light", size)).toBe(size / 2);
    expect(profileAvatarRadius("scroller", size)).toBe(size / 2);
    expect(profileAvatarRadius("immersive", size)).toBe(size / 2);
  }
  expect(source("components/Communities/PinnedCommunities.tsx")).toContain("!media && renderHeader");
  const summary = source("components/Profile/MediaProfileSummary.tsx");
  expect(summary).toMatch(/\{avatar\}\s*<View style=\{styles\.centre\}>\{identity\}<\/View>\s*\{counts\}\s*\{actions\}/);
  expect(summary).toContain("!scroller ? 0 : expanded ? 16 : 56");
  expect(summary).toContain("paddingTop: top.value");
  const rail = source("components/Profile/ProfileTabBar.tsx");
  expect(rail).toContain("railSelection.current = { key: item.key, x: offsetRef.current }");
  expect(rail).toContain("selection?.key === activeKey");
  expect(rail).toContain("contentOffset={initialOffset.current}");
  for (const page of ["Profile/ProfileTabs", "UserProfile/UserProfileBottomContentTabs"]) {
    expect(source(`components/${page}.tsx`)).toContain("railSelection={railSelection}");
  }
  expect(summary.split(") : (")[0]).toMatch(/\{bio\}<\/View>\s*\{more\}/);
  expect(source("components/Shorts/ShortsTimeLabel.tsx")).toContain("left: 0");
  const shorts = source("screens/ShortsViewerScreen.tsx");
  expect(shorts).toMatch(/styles\.creatorRow[\s\S]+canFollow && \([\s\S]+styles\.creatorFollowText/);
  expect(shorts).toContain("playbackInset + 44");
  expect(shorts).toMatch(/testID="shorts-playback"[\s\S]*?ShortsTimeLabel[^>]+remaining[\s\S]*?onPress=\{onCycleSpeed\}/);
  expect(source("components/Shorts/ShortsTimeLabel.tsx")).toContain("Math.ceil(total - elapsed)");
  expect(summary).toContain("open={expanded}><View style={{ paddingTop: 8 }}>{pins}");
  const playlists = source("components/Profile/PlaylistsRoute.tsx");
  expect(playlists).toContain("ListHeaderComponent={gridHeader}");
  const reveal = source("components/Profile/ProfileReveal.tsx");
  expect(reveal).toContain("useReducedMotion()");
  expect(reveal).toContain("if (next === natural.current) return;");
  expect(reveal).toContain("resizeOnly && !bioReady");
  expect(reveal).toContain('position: "absolute", left: 0, right: 0, top: 0');
  expect(reveal).toContain("collapsable={false}");
  expect(reveal).toContain("height.value < 0 ? undefined : height.value");
  expect(reveal).toContain("withTiming(target");
  expect(reveal).toContain("runOnJS(finishClose)");
  expect(source("screens/HomeScreen.tsx")).toContain('paddingBottom: Platform.OS === "android" ? insets.bottom : 0');
  expect(source("components/Profile/ProfilePinnedBar.tsx")).toContain("!media && <NavPillSurface");
});

it("keeps the first page independent of drag order and forwards Shorts from pushed screens", () => {
  const bar = source("navigation/FloatingBottomTabBar.tsx");
  expect(bar).toContain('[MEDIA_HOME, fixedFirst === "scroller" ? MEDIA_ALERTS : MEDIA_SEARCH, CREATE_ID, MEDIA_MESSAGES, MEDIA_PROFILE]');
  // Signed out, the bell stays a bell: read from the filtered list it became a second Profile.
  expect(bar).toContain("const alerts = id === MEDIA_ALERTS ? ALERTS_ITEM : undefined");
  expect(bar).toContain("else requireAuth(() => handleScrollItemPress(alerts))");
  expect(bar).toContain('feedTab: shortsKey ? "short" : "all"');
  expect(source("navigation/StandaloneTabBar.tsx")).toContain("params: { screen: name, params }");
});

it("keeps the secondary header, drawer and tab indicator out of the glass theme", () => {
  const header = source("components/page/PillHeader.tsx");
  expect(header).toContain('const media = theme === "scroller" || theme === "immersive"');
  expect(header).toContain('const bare = media || page;');
  expect(header).toContain('!open && !media && <><FeedPillSurface />');
  expect(header).toContain(') : iconUrl ? (');
  expect(header).not.toContain('iconUrl && !media');
  expect(header).toContain('!bare && <LinearGradient');
  expect(source("components/ui/FeedPillSurface.tsx")).toContain("bottom: 0, left: 8, right: 8, height: 2");
});

it("uses the custom artwork in the fixed tabs, toolbar and profile controls", () => {
  const bar = source("navigation/FloatingBottomTabBar.tsx");
  expect(bar).toContain('<Icon name={glyph}');
  for (const name of ["House", "Shorts", "Search", "MessageEnvelope", "User", "Plus"]) {
    expect(bar).toContain('"' + name + '"');
  }
  expect(bar).not.toContain("Ionicons");
  expect(source("components/Home/IslandTopBar.tsx")).toContain('<Icon name="Bell"');
  expect(source("components/Profile/ScrollerMenuButton.tsx")).toContain('<Icon name="Menu"');
  expect(source("components/Profile/MediaProfileSummary.tsx")).toContain('<Icon name="ChevronRight"');
});

it("reserves the action column and keeps Stories above the Immersive video feed", () => {
  expect(source("components/Shorts/ReelStillSlide.tsx")).toContain("sideRail && { paddingRight: EDGE + 56 }");
  const home = source("screens/HomeScreen.tsx");
  expect(home).toContain('videoHome ? "video" : undefined');
  expect(home).toContain("headerComponent={feedHeader}");
  expect(home).toMatch(/const feedHeader = useMemo[\s\S]*?feed-drawer-room[\s\S]*?{LIVE_STAGES_HEADER}/);
  expect(home).toContain("<HomeShortcuts /><StoryShelf />");
  expect(home).not.toContain("afterFirstPost=");
});
