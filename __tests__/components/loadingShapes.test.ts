import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * A list, a sheet or a page on its way shows the shape of what comes
 * (PageContentSkeleton), not one wheel in the middle of nothing. A wheel stays
 * on a picture that is already there, on a button, at the foot of a feed, and on
 * the arcade street, a full screen 3D scene with no rows to stand in for.
 */
const ALLOWED = [
  "components/Arcade/StreetWait.tsx",
  "components/Assistant/CreditPaywallSheet.tsx",
  "components/DM/DMSettingsModal.tsx", "components/DM/DmOpenTimerMedia.tsx", "components/DM/DmVideoStudio.tsx",
  "components/DM/DmVideoTile.tsx", "components/DM/EncryptedMedia.tsx", "components/DM/MessageBubble.tsx",
  "components/DM/NotesSheet.tsx", "components/DM/SharedPostPreview.tsx",
  "components/Home/CompactVideoInfiniteList.tsx", "components/Home/ContainedFeedImage.tsx", "components/Home/FeedVideoPlayer.tsx",
  "components/Home/HomeImageGrid.tsx", "components/Home/ShortsGrid.tsx",
  "components/LiveChat/LiveChatInput.tsx", "components/LiveViewer/GuestRoom.tsx", "components/LiveViewer/LiveMiniPlayer.tsx",
  "components/PostShot/PostShotSheet.tsx", "components/Profile/GithubLinkRow.tsx", "components/Profile/PostsInfiniteList.tsx",
  "components/Profile/ProfileHeader.tsx", "components/Settings/CallAccessSheet.tsx", "components/Settings/ColdWalletRow.tsx",
  "components/Settings/DMSettingsSection.tsx", "components/Stages/SquareDoor.tsx",
  "components/Upload/FreeImagesSheet.tsx", "components/Upload/VideoTrimSheet.tsx", "components/VideoPlayer/VideoArea.tsx",
  "components/editor/EditorLayerPanels.tsx",
  "components/VideoPlayerCore/index.tsx", "components/common/EditPostCover.tsx", "components/ui/GlassFollowButton.tsx",
  "screens/AffiliateScreen.tsx", "screens/ChatScreen.tsx", "screens/CreatorFlowScreen.tsx", "screens/FullscreenVideoScreen.tsx",
  "screens/ImageViewerScreen.tsx", "screens/LiveChatScreen.tsx", "screens/MediaEditorScreen.tsx", "screens/ShortsViewerScreen.tsx",
  "screens/WrapUpScreen.tsx", "screens/auth/SetProfileScreen.tsx",
];
const LONE = /<(View|Animated\.View|Reanimated\.View)\b[^<>]*>\s*<(?:ActivityIndicator|ButtonLoader|DeHubLoader|Spinner)\b[^<>]*\/>\s*<\/\1>/;
// A wheel with room kept above and below it stands in for a list. Only the foot
// of a list that already has rows, and the sign-in and backup steps, may do that.
const ROOMY = /<ActivityIndicator\b[^<>]*(?:(?:marginVertical|paddingVertical|marginTop|padding|margin): (?:1[2-9]|[2-9]\d)|className="[^"]*\b(?:my|py|mt|p)-[3-9])[^<>]*\/>/;
const ROOMY_ALLOWED = [
  "components/Moderation/ModerationHub.tsx", "components/Post/SoundPickerSheet.tsx", "components/Settings/BackupWalletModal.tsx",
  "components/Wallet/BuyTokensSheet.tsx", "components/auth/WalletSetupScreen.tsx", "screens/JackpotScreen.tsx", "screens/Top100Screen.tsx",
];
const root = join(__dirname, "../..");
const files = ["components", "screens"]
  .flatMap((dir) => (readdirSync(join(root, dir), { recursive: true }) as string[]).map((file) => `${dir}/${file.split("\\").join("/")}`))
  .filter((file) => file.endsWith(".tsx") && !file.includes("test"));
const using = (pattern: RegExp) => files.filter((file) => pattern.test(readFileSync(join(root, file), "utf8")));

describe("loading", () => {
  it("has the shape of what is coming, not a lone wheel", () => {
    const lone = using(LONE);
    expect(lone.filter((file) => !ALLOWED.includes(file))).toEqual([]);
  });

  it("never keeps a wheel's room free where rows will come", () => {
    expect(using(ROOMY).filter((file) => !ROOMY_ALLOWED.includes(file))).toEqual([]);
  });
});
