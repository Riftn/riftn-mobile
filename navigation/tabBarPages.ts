import { ScreenNames } from "./ScreenNames";

/**
 * Pages where the bottom bar has no place: the tabs (they draw the real one),
 * full-screen media and players, cameras and composers, chats with their own
 * message box, and sign-in. Everywhere else, the bar stays.
 */
export const NO_TAB_BAR = new Set<string>([
  // The stacks themselves: the current route is one of these for a frame
  // while a stack mounts (after a log-in or log-out), before its first page
  // is set, and a bar drawn then flashed over Home.
  ScreenNames.App,
  ScreenNames.Auth,
  ScreenNames.Maintenance,
  ScreenNames.Root,
  ScreenNames.Home,
  ScreenNames.DM,
  ScreenNames.UploadTab,
  ScreenNames.AIChat,
  ScreenNames.Explore,
  ScreenNames.ProfileTab,
  ScreenNames.SignIn,
  ScreenNames.SignInTv,
  // Its Allow and Deny sit where the bar would be.
  ScreenNames.ConnectApproval,
  ScreenNames.Upload,
  ScreenNames.UploadQueue,
  ScreenNames.EditProfile,
  ScreenNames.MediaEditor,
  ScreenNames.VideoRemix,
  ScreenNames.Creator,
  ScreenNames.CreatorStudio,
  ScreenNames.CreatorFlow,
  ScreenNames.CreatorFlowView,
  ScreenNames.Maboroshi,
  ScreenNames.CreatorRemake,
  ScreenNames.ImageViewer,
  ScreenNames.FullscreenVideo,
  ScreenNames.ShortsViewer,
  ScreenNames.StoryViewer,
  ScreenNames.VideoPlayer,
  ScreenNames.LiveViewer,
  ScreenNames.LiveAttendeeProfile,
  ScreenNames.LiveProducer,
  ScreenNames.LiveStudio,
  ScreenNames.Chat,
  ScreenNames.LiveChat,
  ScreenNames.StageRecording,
  ScreenNames.ArcadeGame,
  ScreenNames.Chestard,
  ScreenNames.ArcadeChessOnline,
  ScreenNames.Okey,
  ScreenNames.MiniApp,
  ScreenNames.MiniAppDev,
  ScreenNames.Cinema,
  ScreenNames.TV,
  ScreenNames.Builder,
  ScreenNames.BuilderPreview,
  ScreenNames.WorkPost,
  ScreenNames.WorkEdit,
  ScreenNames.LaunchpadCreate,
]);

/** The tabs, which draw the real bar themselves. */
export const TAB_PAGES = new Set<string>([
  ScreenNames.Root,
  ScreenNames.Home,
  ScreenNames.DM,
  ScreenNames.AIChat,
  ScreenNames.Explore,
  ScreenNames.ProfileTab,
]);
