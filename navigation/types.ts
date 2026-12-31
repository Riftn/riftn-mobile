import type { AudioSpace } from "../hooks/useStages";

import type { StackScreenProps } from '@react-navigation/stack';
import type {
  NativeStackScreenProps,
  NativeStackNavigationProp,
} from '@react-navigation/native-stack';
import type {
  BottomTabScreenProps as RNBottomTabScreenProps,
  BottomTabNavigationProp,
} from '@react-navigation/bottom-tabs';
import type { CompositeScreenProps, CompositeNavigationProp, NavigatorScreenParams } from '@react-navigation/native';
import { ScreenNames } from './ScreenNames';
import type { GenerationDraft } from '../libs/editor/generationDraft';
import type { PackKind } from '../libs/creator-packs/limits';

export type RootStackParamList = {
  [ScreenNames.Maintenance]: undefined;
  [ScreenNames.App]: NavigatorScreenParams<AppStackParamList> | undefined;
  [ScreenNames.Auth]: NavigatorScreenParams<AuthStackParamList> | undefined;
};

export type RootStackScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<
  RootStackParamList,
  T
>;

export type AuthStackParamList = {
  [ScreenNames.Onboarding]: undefined;
  [ScreenNames.SignIn]: undefined;
  [ScreenNames.SetProfile]: undefined;
};

export type AuthStackScreenProps<T extends keyof AuthStackParamList> = CompositeScreenProps<
  StackScreenProps<AuthStackParamList, T>,
  RootStackScreenProps<keyof RootStackParamList>
>;

export type CreatorTab = 'explore' | 'characters' | 'library' | 'campaigns' | 'tools';

export type AppStackParamList = {
  [ScreenNames.Creator]: { tab?: CreatorTab } | undefined;
  [ScreenNames.CreatorGallery]: { id?: string; commentId?: string; comment?: string } | undefined;
  [ScreenNames.Maboroshi]: { preset?: string; clip?: string } | undefined;
  [ScreenNames.CreatorRemake]: { preset?: string; clip?: string } | undefined;
    [ScreenNames.CreatorStudio]: { mode?: 'image' | 'video' | 'audio' | '3d'; workflow?: 'swap' | 'motion'; clip?: string; effect?: string; initialPrompt?: string; editorDraft?: GenerationDraft; marketingHandoff?: import('../hooks/useMarketingStudioDraft').MarketingHandoff } | undefined;
  [ScreenNames.CreatorLearning]: { lesson?: string } | undefined;
    [ScreenNames.CreatorFlow]: undefined;
  /** `flow` is set when opened from your own list, so a private flow renders
   *  without the public lookup; a shared link carries only `id`. */
  [ScreenNames.CreatorFlowView]: {
    id: string;
    flow?: import('../services/creator-flows.service').RemoteFlow;
  };
  [ScreenNames.MediaEditor]: { projectId?: string; importMedia?: import('../libs/editor/importGeneratedMedia').GeneratedMediaSource } | undefined;
  [ScreenNames.VideoRemix]: { mode: 'green-screen' | 'collab' | 'sound' | 'cut'; tokenId: string | number; videoUrl: string; sourceUrl: string; title: string; creator?: string };
  [ScreenNames.Root]: NavigatorScreenParams<BottomTabParamList> | undefined;
  [ScreenNames.BinaryMetal]: { text?: string; style?: string } | undefined;
  /** Always the signed-in person's own; the name is only what the link said. */
  [ScreenNames.WrapUp]: { name?: string } | undefined;
  [ScreenNames.Upload]: {
    tab?: 'feed' | undefined;
    draft?: import('../hooks/useDrafts').Draft;
    quotedTokenId?: number | string;
    lyricSong?: boolean;
    quotedPost?: Record<string, unknown>;
    /** Open with Mint on, e.g. Fractions > Create > Fraction. */
    mint?: boolean;
    /** Open with "Who can see this" on one of your saved lists. */
    list?: string;
    /** Body text to open the composer with, e.g. a scheduled stage announcement. */
    initialText?: string;
    /**
     * Going live from an arcade game: opens on Live with "Playing <game>", the
     * game's cover and the gaming category, and the producer shares the screen
     * and offers "Back to game" once on air.
     */
    liveGame?: import('../libs/arcade-live').LiveGame;
    /** Pictures to open the composer with, e.g. an export from the editor. */
    images?: { uri: string; width: number; height: number; mimeType?: string }[];
    /** A video to open the composer with, e.g. an export from the editor. Duration in ms, like the picker's. */
    video?: { uri: string; width: number; height: number; duration?: number; mimeType?: string; fileName?: string };
    /** Keep a video opened from Files separate from the existing new-post draft. */
    sharedVideoId?: string;
    /** Keep shared photos in a separate composer draft. */
    sharedPhotoId?: string;
    /** A sound file to open the composer with, e.g. a Binary Metal riff. */
    audio?: import('../hooks/useUploadPost').PickedAudio;
    playlistUpload?: {
      id: string;
      owner: string;
      remaining: import('../hooks/useUploadPost').PickedAudio[];
    };
    /** Open on Livestream, e.g. from the + button while the home feed is on Live. */
    live?: boolean;
    /** A post's song to start with, from tapping the song on that post. */
    sound?: import('../hooks/usePostSound').AttachedSound;
  } | undefined;
  [ScreenNames.VideoPlayer]: {
    videoId?: string;
    sourceUrl?: string;
    title?: string;
    autoplay?: boolean;
  };
  [ScreenNames.LiveProducer]: {
    streamId?: string;
    tokenId?: number;
    ingestUrl?: string;
    streamKey?: string;
    game?: import('../libs/arcade-live').LiveGame;
  } | undefined;
  [ScreenNames.LiveViewer]: {
    poster?: string;
    card?: import('../libs/videoOpening').OpenFrom;
    startWithControlsHidden?: boolean;
    streamId?: string;
    playbackId?: string;
    hostUsername?: string;
    // The post behind the stream. Its chat room is keyed on this, so passing
    // it means the viewer joins the right room on the first render instead of
    // waiting on the stream request.
    tokenId?: string | number;
    isLive?: boolean;
    nft?: any;
    accessInfo?: any;
  };
  [ScreenNames.LiveAttendeeProfile]: { identifier: string };
  [ScreenNames.Leaderboard]: undefined;
  [ScreenNames.Notifications]: { filtered?: boolean } | undefined;
  [ScreenNames.NotificationSettings]: undefined;
  [ScreenNames.Feed]: undefined;
  [ScreenNames.PostResolver]: {
    fromGlobalChat?: boolean;
    tokenId?: string;
    postId?: string;
    commentId?: string;
    /** Opened from a Moment: the post goes over the Moments viewer, which stays under it. */
    fromStory?: boolean;
  };
  [ScreenNames.StoryViewer]: undefined;
  /**
   * Same component as PostResolver, registered a second time because
   * react-navigation allows one deep-link path per screen and /newpost/:n
   * needs its own. It carries the slug rather than a tokenId — the resolver
   * exchanges one for the other before forwarding to FeedDetail.
   */
  [ScreenNames.PostResolverNewPost]: {
    fromGlobalChat?: boolean;
    newPostId?: string;
    commentId?: string;
  };
  [ScreenNames.PostResolverClip]: {
    clipId?: string;
  };
  [ScreenNames.FeedDetail]: {
    postId?: string;
    tokenId?: string;
    commentId?: string;
    /** The post's kind when the opener knows it, for the loading skeleton. */
    postType?: string;
    /** Opened from the notification drawer or a Moment, which stays mounted under it. */
    overDrawer?: boolean;
    /** Takes over from the page a link waited on, with no entrance. Cleared once it is up. */
    inPlace?: boolean;
    /** One profile tap carried to the regular post route as the drawer closes. */
    profileAfterDrawer?: { id: string; options?: { initialHeightPct?: number; source?: string } };
    /** Set when the avatar menu was tapped on a post over the notifications drawer. */
    menuAfterDrawer?: boolean;
  };
  /** dehub.io/app/post/:tokenId/info */
  [ScreenNames.PostInfo]: { tokenId: string; tab?: 'ownership'; mint?: boolean; offerId?: string; offerEntry?: number };
  [ScreenNames.ImageViewer]: {
    galleryKey?: string;
    imageUrl?: string;
    images?: (string | { uri: string })[];
    initialIndex?: number;
    index?: number;
    allowDownload?: boolean;
    /** The card that opened it (libs/photoViewerPost): author, caption and actions over the photo. */
    postKey?: string;
  };
  [ScreenNames.Chat]: {
    conversationId?: string;
    targetAddress?: string;
    targetUser?: Record<string, unknown>;
    title?: string;
    /** Sent on open, once — the Builder lander's request to @assistant. */
    autoSendText?: string;
    /** Something shared from another app, waiting in the box (libs/shared-in). */
    sharedIn?: string;
  };
  [ScreenNames.Search]: {
    q?: string;
    /** `newMembers` scrolls the idle Explore view to the New members rail. */
    section?: "newMembers";
  } | undefined;
  [ScreenNames.AccountSettings]: { initialTab?: string } | undefined;
  /** `recap`: a stream just ended, whose recap to open. */
  [ScreenNames.LiveStudio]: { recap?: string } | undefined;
  [ScreenNames.ActiveSessions]: undefined;
  [ScreenNames.TvRequests]: undefined;
  [ScreenNames.SignInTv]: { code?: string } | undefined;
  [ScreenNames.YourVideos]: undefined;
  [ScreenNames.LikedVideos]: undefined;
  [ScreenNames.SavedPosts]: undefined;
  [ScreenNames.ChatMedia]: { communityId?: string } | undefined;
  [ScreenNames.EditProfile]: undefined;
  /** `initialTab` lets the drawer's Staking entry deep-link straight to the stake tab. */
  [ScreenNames.Dpay]: { initialTab?: "wallet" | "buy" | "stake" | "solana" } | undefined;
  [ScreenNames.Dex]: undefined;
  /** A community pool: `chain` is base | ethereum | robinhood | solana, `address` the token contract or mint. */
  [ScreenNames.DexPool]: { chain: string; address: string };
  [ScreenNames.PrivacySettings]: undefined;
  [ScreenNames.UploadQueue]: undefined;
  [ScreenNames.Drafts]: undefined;
  [ScreenNames.SignIn]: undefined; // Modal sign-in from app
  [ScreenNames.FollowList]: {
    address: string;
    username?: string;
    initialTab?: 'friends' | 'followers' | 'following' | 'lists';
    hideFollowers?: boolean;
    isOwnProfile?: boolean;
  };
  [ScreenNames.RemixList]: {
    tokenId: string;
    kind?: import('../services/remix-links.service').RemixKind;
  };
  [ScreenNames.RemixReactions]: {
    tokenId: string;
  };
  [ScreenNames.PostTest]: { tokenId: string };
  [ScreenNames.RepostQuoteList]: {
    tokenId: number | string;
    initialTab?: 'reposts' | 'quotes';
    repostCount?: number;
    quoteCount?: number;
  };
  [ScreenNames.LiveChat]: { sharedLiveTokenId?: string; sharedText?: string; sharedIn?: string; roomId?: string } | undefined;
  [ScreenNames.LiveChatInfo]: {
    room?: import('../services/livechat.service').LiveChatRoom;
    isModerator?: boolean;
    onlineCount?: number;
    participants?: import('../services/livechat.service').LiveChatUser[];
  } | undefined;
  /** No params = the signed-in user's own profile (drawer); push taps pass a target. */
  /**
   * Your OWN profile. It takes no params and never has — the screen reads none.
   *
   * The declaration used to accept `{ address, username }`, which made
   * `navigate(Profile, { address })` compile while doing nothing with it. Three
   * callers believed it and sent people to their own page instead of the one
   * they tapped. Somebody else's profile is the sheet: `useUserProfileSheet()`
   * in a component, `emitProfileDeepLink()` outside one.
   */
  [ScreenNames.Profile]: { tab?: string } | undefined;
  [ScreenNames.Earnings]: { initialTab?: "overview" | "supporters" | "insights" | "sources" | "posts" | "transactions" | "audience" | "compare" } | undefined;
  /** Menu entries deep-link to a tab: Bookmarks opens "saved". */
  [ScreenNames.MyLibrary]: { initialTab?: "saved" | "folders" | "liked" | "watched" } | undefined;
  [ScreenNames.FullscreenVideo]: {
    /** The source the feed card was playing: the HLS ladder when the post has one. */
    videoUrl: string;
    /** The post's MP4. What the download saves, and the fallback if the ladder fails. */
    downloadUrl?: string;
    startTime?: number;
    isMuted?: boolean;
    thumbnail?: string;
    tokenId?: string | number;
    isSignedIn?: boolean;
    /** Open turned sideways, filling the screen. */
    landscape?: boolean;
    /** Opened by turning the phone: turning it upright again closes it. */
    turned?: boolean;
    /** The song picked for the video; it plays with the picture. */
    soundtrackUrl?: string;
  };
  [ScreenNames.ShortsViewer]: {
    initialItemKey?: string;
    initialIndex?: number;
    initialItems?: import('../services/feed.unified.service').UnifiedFeedItem[];
    feedParams?: Record<string, any>;
    /** The card's picture the viewer grows out of. Cleared once it has. */
    from?: import('../libs/videoOpening').OpenFrom;
  };
  [ScreenNames.ImageFeed]: {
    initialIndex?: number;
    initialItems?: import('../services/feed.unified.service').UnifiedFeedItem[];
    feedParams?: Record<string, any>;
  };
  [ScreenNames.Communities]: undefined;
  [ScreenNames.Stats]: undefined;
  [ScreenNames.Feedback]: { source?: 'converter' | 'migration' } | undefined;
  [ScreenNames.Planned]: undefined;
  /** tab 'chat' opens straight on the chat, where a chat notification lands. */
  [ScreenNames.CommunityDetail]: { slug: string; tab?: 'chat' | 'posts'; manage?: 'members'; sharedIn?: string };
  [ScreenNames.CommunityInvite]: { code: string };
  [ScreenNames.ListInvite]: { token: string };
  [ScreenNames.Converter]: undefined;
  [ScreenNames.Migrate]: undefined;
  [ScreenNames.Glossary]: undefined;
  [ScreenNames.MyFiles]: undefined;
  /** Riftn Books: the shelf, one book, the reader (chapter `no`) and publishing (`edit` = a book's slug). */
  [ScreenNames.Books]: undefined;
  [ScreenNames.Book]: { slug: string; title?: string };
  [ScreenNames.BookReader]: { slug: string; no: number };
  [ScreenNames.BookPublish]: { edit?: string } | undefined;
  [ScreenNames.Compare]: { platform?: string; category?: string; q?: string; view?: string } | undefined;
  /** `section` opens that guide section first, e.g. fraction-ownership. */
  [ScreenNames.Guide]: { section?: string } | undefined;
  [ScreenNames.Connect]: undefined;
  [ScreenNames.ConnectChatGPT]: undefined;
  [ScreenNames.ConnectClaude]: undefined;
  [ScreenNames.ConnectApproval]: { authorization?: string; payment?: string };
  [ScreenNames.Arcade]: undefined;
  [ScreenNames.Music]: undefined;
  /** `slug` keys into ARCADE_GAMES; an unknown one renders the "no such game" panel. */
  /** `onAir`: opened from the producer while live; the corner pill goes back to it. */
  [ScreenNames.ArcadeGame]: { slug: string; lobby?: string; room?: string; symbol?: string; view?: string; onAir?: boolean };
  [ScreenNames.ArcadeChessOnline]: undefined;
  /** `game` opens one board; without it, the lobby. */
  [ScreenNames.CorrespondenceChess]: { game?: string; play?: 'computer' } | undefined;
  /** `table` opens one Okey table; without it, the room list. */
  [ScreenNames.Okey]: { table?: string } | undefined;
  /** `table` opens one poker table; without it, the rooms. */
  [ScreenNames.Poker]: { table?: string } | undefined;
  [ScreenNames.SillyCoin]: undefined;
  /** The PlayCoins wallet: your play coins, make your own, the most held. */
  [ScreenNames.PlayCoins]: undefined;
  /** Your week: tips, likes and views on your posts over the last 7 days (Money > Earnings). */
  [ScreenNames.MyWeek]: { initialTab?: "overview" | "supporters" | "insights" } | undefined;
  [ScreenNames.FractionEarnings]: undefined;
  /** One PlayCoin's game, by symbol. */
  [ScreenNames.PlayCoin]: { symbol: string };
  [ScreenNames.StreamWich]: undefined;
  [ScreenNames.Gratitude]: { game?: string } | undefined;
  /** `moveLine` + `topic`: a Public Chat moderator starting a debate from that chat line. */
  [ScreenNames.Debates]: { debate?: string; moveLine?: string; topic?: string } | undefined;
  [ScreenNames.Moderation]: { tab?: string } | undefined;
  [ScreenNames.Jackpot]: undefined;
  /** `q`: @handle or X post link. `vs`: a second handle to compare with. */
  [ScreenNames.BotCheck]: { q?: string; vs?: string } | undefined;
  [ScreenNames.MeetPeople]: undefined;
  [ScreenNames.NftMarketPro]: { c?: string; tab?: string } | undefined;
  [ScreenNames.Spend]: { game?: string } | undefined;
  [ScreenNames.Chestard]: undefined;
  [ScreenNames.Splurge]: undefined;
  [ScreenNames.Apps]: undefined;
  /** `slug` keys into miniapp_apps; `from` is the launch source the app sees. */
  [ScreenNames.MiniApp]: { slug: string; from?: string; url?: string; query?: string };
  [ScreenNames.MiniAppDev]: { url: string; name?: string };
  [ScreenNames.Events]: { eventNumber?: string; fromProfile?: boolean } | undefined;
  [ScreenNames.Stages]: { scheduledId?: string } | undefined;
  /** `space` paints the page at once; the row is still re-read by `spaceId`. */
  [ScreenNames.StageRecording]: { spaceId: string; startSeconds?: number; space?: AudioSpace };
  [ScreenNames.Careers]: undefined;
  [ScreenNames.CompanyCareers]: { slug: string };
  /** `job` is the end of its link: a name, one it had before, or an id. */
  [ScreenNames.Job]: { slug: string; job: string };
  [ScreenNames.PostJob]: undefined;
  /** With no `filmId` the search hub; with one, that title (`filmType` is `film` or `series`). */
  [ScreenNames.Cinema]: { filmType?: string; filmId?: string } | undefined;
  [ScreenNames.Creators]: undefined;
  [ScreenNames.DePin]: undefined;
  [ScreenNames.Launchpad]: undefined;
  [ScreenNames.LaunchpadCoin]: { mintId: string };
  [ScreenNames.LaunchpadCreate]: undefined;
  [ScreenNames.Premium]: undefined;
  [ScreenNames.Pricing]: undefined;
  [ScreenNames.Affiliate]: { guide?: boolean } | undefined;
  /** `requestId` is a notification's deep link into one request, `commentId`
   *  the comment inside it the row was about. */
  [ScreenNames.FeatureRequests]: { composeRequest?: boolean | "bug"; requestId?: string; commentId?: string; tab?: "requests" | "shipping" | "shipped" | "git"; hqFloor?: string; hqFrom?: "arcade" } | undefined;
  /** `handle` is the shared-listing deep link (`dehub.io/usernames?handle=x`);
   *  `tab` opens a panel directly (an offer notification lands on `offers`). */
  [ScreenNames.Usernames]: { handle?: string; tab?: "browse" | "mine" | "sell" | "offers" } | undefined;
  /** `handle` is the shared-listing deep link (`dehub.io/accounts?handle=x`). */
  [ScreenNames.Accounts]: { handle?: string } | undefined;
  [ScreenNames.Fractions]: { tab?: "collect" | "mine" | "marketplace" | "browse" | "nfts" | "drops" | "accounts" | "usernames" | "portfolio" | "activity"; sub?: string; kind?: string; scope?: "all"; view?: string; make?: string; chain?: string; contract?: string; token?: string } | undefined;
  /** `chain`/`contract`/`token` open one NFT (dehub.io/nfts?chain=&contract=&token=). */
  [ScreenNames.NftMarket]: { chain?: string; contract?: string; token?: string; tab?: string } | undefined;
  [ScreenNames.Packs]: { kind: PackKind } | undefined;
  /** `slug` is the pack's share slug (`dehub.io/packs/<slug>`). */
  [ScreenNames.Pack]: { slug: string };
  [ScreenNames.Builder]: undefined;
  [ScreenNames.BuilderPreview]: { id: string };
  [ScreenNames.Stores]: undefined;
  /** `listing` is the shared-item deep link (`/app/stores/<id>?listing=<id>`). */
  [ScreenNames.StoreDetail]: { storeId: string; listing?: string };
  /** `listing` seeds the detail screen from the browse grid so it paints instantly. */
  [ScreenNames.ListingDetail]: {
    listingId: string;
    listing?: import('../hooks/useStores').StoreListing;
  };
  [ScreenNames.CommandCentre]: undefined;
  [ScreenNames.Top100]: undefined;
  [ScreenNames.Agents]: undefined;
  [ScreenNames.Advertise]: undefined;
  [ScreenNames.Ads]: { budget?: string } | undefined;
  [ScreenNames.Prompt]: undefined;
  /** `c`: the channel to open on, like riftn.com/tv?c=. */
  [ScreenNames.TV]: { c?: string } | undefined;
  [ScreenNames.Work]: undefined;
  /** `job` seeds the detail screen from the browse list so it paints instantly. */
  [ScreenNames.WorkJobDetail]: {
    jobId: string;
    job?: import('../hooks/useWork').WorkJob;
  };
  [ScreenNames.WorkPost]: undefined;
  /** `jobKey` is a job_number (/bounty/7/edit) or the legacy uuid. */
  [ScreenNames.WorkEdit]: {
    jobKey: string;
    job?: import('../hooks/useWork').WorkJob;
  };
  [ScreenNames.WorkHistory]: undefined;
  [ScreenNames.WorkDisputes]: undefined;
  /** `proposalId` is an older deep link into one proposal; the board hands it on. */
  [ScreenNames.Governance]: { proposalId?: string } | undefined;
  /** One proposal and its discussion. `commentId` is the comment a
   *  notification was about, opened and lit inside the thread. */
  [ScreenNames.GovernanceProposal]: { proposalId: string; commentId?: string };
  [ScreenNames.Dao]: { proposalId?: string } | undefined;
  /** `team`: open Team up searching that team (a badge card's team line). */
  [ScreenNames.SuperPowers]: { team?: string } | undefined;
};

export type AppStackScreenProps<T extends keyof AppStackParamList> = CompositeScreenProps<
  NativeStackScreenProps<AppStackParamList, T>,
  RootStackScreenProps<keyof RootStackParamList>
>;

export type AppStackNavigationProp<T extends keyof AppStackParamList> = CompositeNavigationProp<
  NativeStackNavigationProp<AppStackParamList, T>,
  NativeStackNavigationProp<RootStackParamList>
>;

export type BottomTabParamList = {
  [ScreenNames.Home]: {
    /** Return from a retained post pill to the existing feed and selected tab. */
    sharedMedia?: { kind: "moment" | "station"; id: string; reply?: boolean };
    feedTab?: import("../components/Home/FeedFilterPanel").PostTypeOption;
    openFeedFilters?: boolean;
  } | undefined;
  [ScreenNames.DM]: undefined;
  [ScreenNames.UploadTab]: undefined;
  /** `initialPrompt` seeds the composer — used by the Prompt entry screen. */
  /** `autoSend` (profile Ask AI) starts a fresh chat and sends it; `askId` makes a repeat ask count. */
  [ScreenNames.AIChat]: { lyricsPostId?: number; initialPrompt?: string; autoSend?: boolean; askId?: number } | undefined;
  /** `section: "newMembers"` is the Live Stats heading's deep link to the rail. */
  [ScreenNames.Explore]: { section?: "newMembers" } | undefined;
  [ScreenNames.ProfileTab]: undefined;
};

export type BottomTabScreenProps<T extends keyof BottomTabParamList> = CompositeScreenProps<
  RNBottomTabScreenProps<BottomTabParamList, T>,
  AppStackScreenProps<keyof AppStackParamList>
>;

export type AppNavigationProp = AppStackNavigationProp<keyof AppStackParamList>;

export type UseNavigationType = AppStackNavigationProp<keyof AppStackParamList>;

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
