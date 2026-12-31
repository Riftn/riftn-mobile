import { isShortKey, listingPath, storePath } from "../libs/store-links";
import { publicReplyUrl } from "../config/links";
import * as Linking from 'expo-linking';
import { parseChatMessageLink, setPendingChatLink } from '../libs/chatMessageLink';
import { LinkingOptions, getStateFromPath as stateFromPath } from '@react-navigation/native';
import { ScreenNames } from './ScreenNames';
import { keepLinkParams, readableLink } from './linkParams';
import type { RootStackParamList } from './types';
import { createLogger } from '../libs/logger';
import { emitProfileDeepLink, emitStageDeepLink, profileOpensInPlace } from '../libs/deeplink.events';
import { closeOverlaysThen } from '../libs/clear-for-navigation';
import { couldBeProfileSegment, isEnsHandle } from '../libs/ens-handle';
import { RESERVED_LINK_SEGMENTS } from '../libs/reserved-usernames';
import { hasHeldCallback, holdLaunchCallback, withoutFragment } from '../libs/oauth-cold-start';
import { Linking as RNLinking } from 'react-native';
import { DIGITAL_PURCHASES_ENABLED, iosWebPurchaseLinkAllowed } from '../config/storefront';
import { handlePerfTraceLink } from '../libs/perfTrace';
import { handleScrollTuneLink } from '../libs/scrollTuneLink';
import { handleEarlyDockLink } from '../libs/earlyDock';
import { isSharedInLink, leaveShareLink, readShareLink } from '../libs/shared-in';
import { isWrapUpPath } from '../libs/year-wrap';
import type { PostTypeOption } from '../components/Home/FeedFilterPanel';

const logger = createLogger('DeepLink');

/** Set while a link that arrived in the open app is being read. */
let linkWhileOpen = false;
const whileOpen = (run: () => void) => {
  linkWhileOpen = true;
  try { run(); } finally { linkWhileOpen = false; }
};

const getStateFromPath: typeof stateFromPath = (path, options) => {
  const state = stateFromPath(path, options);
  return state && keepLinkParams(state);
};

/**
 * Navigation state for "put the app on Home".
 *
 * Used by every link whose destination is not a screen — a profile sheet, a
 * stage modal. The surface opens over Home rather than over whatever the app
 * happened to be showing, and the modal itself is raised through
 * libs/deeplink.events.
 */
type SharedMediaLink = { kind: 'station' | 'moment'; id: string; reply?: boolean };
const homeState = (sharedMedia?: SharedMediaLink, feedTab?: PostTypeOption) =>
  ({
    routes: [
      {
        name: ScreenNames.App,
        state: {
          routes: [
            {
              name: ScreenNames.Root,
              state: {
                routes: [{ name: ScreenNames.Home, ...(sharedMedia || feedTab ? { params: { ...(sharedMedia ? { sharedMedia } : {}), ...(feedTab ? { feedTab } : {}) } } : {}) }],
              },
            },
          ],
        },
      },
    ],
  }) as any;

/** Feed pages that are a tab of Home in the app. */
const FEED_LINK_TABS: Record<string, PostTypeOption | undefined> = { shorts: 'short', videos: 'video', images: 'feed-images', live: 'live', audio: 'feed-audio' };

/** Other addresses of a page that is declared once below. */
const SAME_PAGE: Record<string, string> = {
  careers: '/app/jobs',
  radio: '/music',
  activity: '/app/fractions?tab=activity&scope=all',
};

/** Pages the app shows only to somebody signed in. */
const SIGNED_IN_PAGES: Record<string, string> = {
  // The Command screen was retired; what it showed is Earnings > Compare.
  'command-centre': '/app/earnings?initialTab=compare',
  affiliate: '/app/affiliate',
  link: '/link',
  upload: '/upload',
};

/**
 * Explore on its own tab, or a search open over Home. Only the tab is named:
 * a list of tabs is taken as a fresh set, which threw away the feed Home had
 * and left Back on a loading page. Back from a single tab still lands on Home.
 */
const exploreState = (query?: string) =>
  ({
    routes: [
      {
        name: ScreenNames.App,
        state: {
          routes: query
            ? [{ name: ScreenNames.Root }, { name: ScreenNames.Search, params: { q: query } }]
            : [{ name: ScreenNames.Root, state: { routes: [{ name: ScreenNames.Explore }] } }],
        },
      },
    ],
  }) as any;

/** Home with the sign-in screen open over it. */
const signInState = () =>
  ({
    routes: [
      {
        name: ScreenNames.App,
        state: {
          routes: [
            { name: ScreenNames.Root, state: { routes: [{ name: ScreenNames.Home }] } },
            { name: ScreenNames.SignIn },
          ],
        },
      },
    ],
  }) as any;

/**
 * Open a dehub.io page the app has no screen for in the in-app browser.
 *
 * Never Linking.openURL: the app is the verified handler for /app/*, so the OS
 * would hand the URL straight back here and it would be dropped again, in a
 * loop. Deferred a tick so the browser is not raised from inside the state
 * lookup, which on a cold start runs while the navigation container renders.
 * The browser module is loaded on first use, so the many files that import
 * this one only for ShareLinks do not pull a native module in with it.
 *
 * One open per URL every few seconds: if a browser ever handed the link back
 * to the app, that is what stops it bouncing between the two.
 */
let lastOpenOnWeb = { url: '', at: 0 };
const openOnWeb = (url: string) => {
  const now = Date.now();
  if (url === lastOpenOnWeb.url && now - lastOpenOnWeb.at < 3000) {
    logger.warn('Unrouted link came straight back; not reopening it', { url });
    return;
  }
  lastOpenOnWeb = { url, at: now };
  Promise.resolve()
    .then(() => {
      const WebBrowser: typeof import('expo-web-browser') = require('expo-web-browser');
      return WebBrowser.openBrowserAsync(url, { enableBarCollapsing: true, dismissButtonStyle: 'done', createTask: false });
    })
    .catch((error) => logger.warn('Could not open unrouted link in the browser', { url, error }));
};

/**
 * Rename query keys to the param names a screen reads, leaving the rest alone.
 *
 * Query params reach a screen as route params under their own names. Web names
 * them for its pages (?request=, ?comment=) while the screens here read
 * requestId and commentId. When two spellings map to one name, the first wins,
 * so the screen gets one id rather than an array.
 */
const renameQueryParams = (queryString: string, names: Record<string, string>): string => {
  const claimed = new Set<string>();
  return queryString
    .split('&')
    .filter(Boolean)
    .flatMap((pair) => {
      const eq = pair.indexOf('=');
      const key = eq >= 0 ? pair.slice(0, eq) : pair;
      if (!Object.prototype.hasOwnProperty.call(names, key)) return [pair];
      const name = names[key];
      if (claimed.has(name)) return [];
      claimed.add(name);
      return [`${name}${eq >= 0 ? pair.slice(eq) : ''}`];
    })
    .join('&');
};

/** 
 * Domains that should open in the app via Universal Links / App Links 
 * Add more domains as needed (e.g., 'dehub.io', 'app.dehub.io')
 */
export const UNIVERSAL_LINK_DOMAINS = [
  'riftn.com',
  'www.riftn.com',
  'dehub.io',
  'legacy.dehub.io', // backward compat
] as const;

/**
 * Extract username from a username.dehub.io subdomain URL.
 * Returns the subdomain username, or null if not a recognized subdomain.
 */
function extractSubdomainUsername(url: string): string | null {
  try {
    const { hostname } = new URL(url);
    const parts = hostname.split('.');
    // Must be exactly *.dehub.io and not www
    if (parts.length === 3 && parts[1] === 'dehub' && parts[2] === 'io' && parts[0] !== 'www') {
      return parts[0];
    }
  } catch {
    // not a valid URL — ignore
  }
  return null;
}

export const APP_SCHEME = 'dehub';

/**
 * One-segment paths that belong to a route, not to a person.
 *
 * Module scope on purpose: two places below decide "is this first segment a
 * profile?" — getStateFromPath, which actually opens the sheet, and
 * parseDeepLink, which reports what a URL is. dehubweb had the same judgement
 * in four places and they drifted apart, which is how dehub.io/mal.eth ended up
 * unfurling as the homepage there. One list, one helper, both callers.
 *
 * Any future top-level route needs an entry here. The mirror of this rule for
 * profile NAMES is libs/reserved-usernames.ts, which lists these and more.
 *
 * - 'auth-callback' is expo-web-browser's OAuth redirect target, already
 *   consumed by signInWithGoogle(). 'auth' was the redirect of the old
 *   Web3Auth account migration, which no longer exists in the app; a stray
 *   link to it is still not a profile. Both get their own branch below,
 *   which resolves nothing.
 * - 'arcade' is a one-segment product URL (dehub.io/arcade); without it the
 *   grid link reads as the username @arcade and opens an empty profile sheet.
 * - 'stage' and 'stages' are handled above whenever they carry an id, but a
 *   bare /stage would otherwise fall through and open the profile @stage.
 *   Both are reserved on the web for the same reason.
 * - 'builder' is the newest of these: the web app moved its app builder to
 *   dehub.io/builder, so a tapped link would open the profile @builder.
 * - 'usernames' is the handle marketplace, and is here for a different reason
 *   than the rest: it HAS a screen and a DeepLinkPaths entry, but the profile
 *   branch runs BEFORE getStateFromPath, so without an entry the path would be
 *   claimed as @usernames and never reach the route that exists for it.
 *   'accounts' — the account marketplace — is here for exactly the same reason.
 */
// One list, from libs/reserved-usernames.ts.
//
// This was fourteen names maintained by hand while that file already held
// ninety-four and libs/dehub-links.ts a third of forty-eight. Eighty-four
// canonical names were missing here, so /docs, /music, /shorts, /tv, /work,
// /explore, /settings, /wallet, /messages, /leaderboard and /governance were
// all read as usernames and opened an empty profile sheet.
//
// The comment above about "one list, one helper, both callers" was right about
// the two callers in this file and wrong about the scope: the judgement lives
// in three files, so the list has to.
const RESERVED_PREFIXES = RESERVED_LINK_SEGMENTS;

/** `@mal` (or `%40mal`, as a URL can carry it) → `mal`. */
const stripHandleAt = (segment: string): string => segment.replace(/^(?:@|%40)/i, '');

/** riftn.com/<handle>/<title>: two segments, a possible profile handle, then a
 *  title slug (has a letter, not a number or a known sub-page). */
export function handlePostLink(segments: string[]): { handle: string; slug: string } | null {
  if (segments.length !== 2) return null;
  const handle = decodeURIComponent(stripHandleAt(segments[0]));
  const slug = segments[1].toLowerCase();
  if (!/^[a-z0-9_.-]{1,40}$/i.test(handle) || !couldBeProfileSegment(handle.toLowerCase(), RESERVED_PREFIXES)) return null;
  if (!/^[a-z0-9][a-z0-9-]{0,120}$/.test(slug) || !/[a-z]/.test(slug) || slug === 'live') return null;
  return { handle, slug };
}

export const getDeepLinkPrefix = (): string[] => {
  const prefixes = [
    // Custom scheme
    Linking.createURL('/'),
    `${APP_SCHEME}://`,
    // Universal links (HTTPS)
    ...UNIVERSAL_LINK_DOMAINS.map(domain => `https://${domain}/`),
    // HTTP fallback (for testing)
    ...UNIVERSAL_LINK_DOMAINS.map(domain => `http://${domain}/`),
  ];
  
  return prefixes;
};

/**
 * Deep link path patterns
 * Centralized for easy maintenance and documentation
 */
export const DeepLinkPaths = {
  // Content — dehub.io/app/post/:tokenId
  POST: 'app/post/:tokenId',
  POST_INFO: 'app/post/:tokenId/info',
  // Duets and reactions of one video — web's DuetsPage and PostReactionsPage.
  POST_DUETS: 'app/post/:tokenId/duets',
  POST_REACTIONS: 'app/post/:tokenId/reactions',
  POST_TEST: 'app/post/:tokenId/test',

  // An off-chain post's own slug — dehub.io/newpost/:newPostId. Top-level,
  // like the canonical share form web hands out. PostResolverScreen resolves
  // it to a tokenId through GET /newpost/:n.
  NEWPOST: 'newpost/:newPostId',

  // A posted live clip — dehub.io/clip/:clipId. Resolved to its Short.
  CLIP: 'clip/:clipId',

  // Legacy content paths (backward compat)
  LEGACY_STREAM: 'stream/:videoId',
  LEGACY_FEED: 'feeds/:postId',

  // Profile — dehub.io/:username
  PROFILE: ':username',

  // App sections — dehub.io/app/...
  NOTIFICATIONS: 'app/notifications',
  LEADERBOARD: 'app/leaderboard',
  DAO: 'dao',
  MESSAGES: 'app/messages',

  // Feature requests — dehub.io/app/features. The app's own Share button
  // hands this out; getStateFromPath renames ?feature= / ?request= and
  // ?comment= to the params the screen reads, and folds the bare /features in.
  FEATURES: 'app/features',

  // Governance — the board and one proposal, both public. The proposal path
  // first, like the community invite.
  GOVERNANCE_PROPOSAL: 'app/governance/:proposalId',
  GOVERNANCE: 'app/governance',

  SUPERPOWERS: 'app/superpowers',

  // Communities — the invite path has to be declared before the slug one, or
  // ':slug' swallows 'join' and the code is lost.
  LIST_INVITE: 'app/lists/join/:token',
  COMMUNITY_INVITE: 'app/communities/join/:code',
  COMMUNITY: 'app/communities/:slug',

  // Careers — riftn.com/jobs, /jobs/post, one company at /careers/:slug and its jobs under that
  CAREERS: 'app/jobs',
  POST_JOB: 'app/jobs/post',
  COMPANY_CAREERS: 'app/careers/:slug',
  JOB: 'app/careers/:slug/:job',

  // Commerce — dehub.io/app/stores/:storeId (+ ?listing=<id> for one item)
  STORE: 'app/stores/:storeId',

  // The converter — dehub.io/converter. /yt-dlp is the old name and web still
  // redirects it, so a link from before the rename lands here too.
  CONVERTER: 'converter',
  MIGRATE: 'migrate-youtube',

  // Pages with one address and no parts. Declared bare; the /app form is
  // tried without its prefix below. The signed-in ones ask a guest to sign in
  // first (AppNavigator's guest group).
  MUSIC: 'music',
  GLOSSARY: 'glossary',
  GUIDE: 'guide',
  STATS: 'stats',
  TOP_100: 'top-100',
  TV: 'tv',
  EDITOR: 'editor',
  FILES: 'files',
  WORK: 'work',
  BOOKMARKS: 'bookmarks',
  SETTINGS: 'settings',

  // Handle marketplace. Web canonicalises /app/usernames onto the bare path and
  // shares the bare form, so that is the one declared here. `?handle=` on a
  // shared listing link rides through as a route param and seeds the search
  // box, so the link lands on the handle rather than on the front of the shop.
  USERNAMES: 'usernames',

  // Account marketplace — dehub.io/accounts, the bare path web canonicalises
  // onto. `?handle=` on a shared listing link seeds the search box.
  ACCOUNTS: 'accounts',

  // Creator Flow — /creator/flow is your flows, /creator/flow/:id a shared
  // one. The id path first, like the community invite.
  CREATOR_FLOW_VIEW: 'creator/flow/:id',
  CREATOR_FLOW: 'creator/flow',


  // Cinema — dehub.io/cinema is the search, /cinema/film/:id and
  // /cinema/series/:id one title. Both optional segments land on one screen,
  // as they do on web.
  CINEMA: 'cinema/:filmType?/:filmId?',

  // Creator application — dehub.io/creators.
  CREATORS: 'creators',

  // Creator packs — dehub.io/packs is the hub, /packs/:slug one pack's share
  // link. The slug path is declared first, like the community invite.
  PACK: 'packs/:slug',
  PACKS: 'packs',

  // Builder — dehub.io/builder, and /builder/preview/:id is the public share
  // link for one app. The preview path is declared first, like the pack slug.
  BUILDER_PREVIEW: 'builder/preview/:id',
  BUILDER: 'builder',

  // Fraction marketplace — dehub.io/app/fractions. Web answers the bare
  // /fractions too; the /app rewrite below maps it here.
  FRACTIONS: 'app/fractions',

  // NFT market — dehub.io/nfts (bare, like web).
  NFTS: 'nfts',

  // AI agents — dehub.io/app/agents; the bare /agents is rewritten onto it.
  AGENTS: 'app/agents',

  // Events — dehub.io/app/events/:eventNumber. There is no per-event screen
  // yet, so this lands on the list; a link that opens the right part of the
  // app beats one that opens the website in a browser.
  EVENT: 'app/events/:eventNumber',

  // Arcade — dehub.io/arcade is the canonical grid URL on the web, and
  // /arcade/:slug is one game. The player-path is declared before the grid for
  // the same reason the community invite is: the more specific pattern first.
  //
  // A slug the native registry does not carry (the web lists games this app
  // deliberately omits — see config/arcade-games) lands on the player's "no
  // such game" panel, which offers the grid. That is the right end state for a
  // link to a game a phone cannot play: it says so, in the app, instead of
  // opening a world the player cannot move in.
  // King's Gambit's online lobby. Before ARCADE_GAME, which would otherwise
  // leave the trailing /online unmatched and drop the link.
  ARCADE_CHESS_ONLINE: 'arcade/kings-gambit/online',
  // Games with friends. Literal slugs, so before ARCADE_GAME's :slug.
  ARCADE_CORRESPONDENCE_CHESS: 'arcade/correspondence-chess',
  ARCADE_OKEY: 'arcade/okey',
  ARCADE_POKER: 'arcade/poker',
  ARCADE_SILLYCOIN: 'arcade/sillycoin',
  // One PlayCoin's game. The PlayCoins wallet itself is /app/playcoins
  // (web sends /arcade/playcoins there too; getStateFromPath does the same).
  ARCADE_PLAYCOIN: 'arcade/playcoins/:symbol',
  PLAYCOINS: 'app/playcoins',
  MY_WEEK: 'app/week',
  FRACTION_EARNINGS: 'app/fraction-earnings',
  // Riftn Books — dehub.io/app/books (web answers the bare /books and /book/... too;
  // APP_PREFIXED below folds those onto these). The shelf is books, one book
  // is book/:slug, so "new" can never be read as a slug.
  BOOKS: 'app/books',
  BOOK_PUBLISH: 'app/books/new',
  BOOK: 'app/book/:slug',
  BOOK_READER: 'app/book/:slug/:no',
  ARCADE_STREAMWICH: 'arcade/streamwich',
  ARCADE_GRATITUDE: 'arcade/gratitude',
  DEBATES: 'debates',
  MODERATION: 'moderation',
  JACKPOT: 'christmasjackpot',
  BOTCHECK: 'botcheck',
  MEET: 'meet',
  NFT_MARKET_PRO: 'nftmarket',
  ARCADE_SPEND: 'arcade/spend',
  ARCADE_CHESTARD: 'arcade/chestard',
  ARCADE_SPLURGE: 'arcade/splurge',
  MUSIC_BINARY_METAL: 'music/binary-metal',
  // Your own year, riftn.com/<you>/2026wrapup. Declared under a fixed first
  // segment; getStateFromPath rewrites the real address onto it.
  WRAP_UP: 'app/wrap-up/:name',
  // Mini apps. The dev runner before the player, which would otherwise read
  // "dev" as a slug and drop the /run.
  MINI_APP_DEV: 'apps/dev/run',
  MINI_APP: 'apps/:slug',
  APPS: 'apps',
  ARCADE_GAME: 'arcade/:slug',
  ARCADE: 'arcade',
  STAGES: 'stages',

  // DePin — dehub.io/depin, the community node network. Top-level on web.
  DEPIN: 'depin',

  // Launchpad — web serves it at both /launchpad and /app/launchpad; the bare
  // form is rewritten onto the /app one by APP_PREFIXED below. /create is a
  // literal segment, so it outranks the :mintId pattern.
  LAUNCHPAD_CREATE: 'app/launchpad/create',
  LAUNCHPAD_COIN: 'app/launchpad/:mintId',
  LAUNCHPAD: 'app/launchpad',

  // Connect AI — dehub.io/connect and one guide per assistant. The guides
  // are declared first, the more specific pattern before the bare hub.
  CONNECT_CHATGPT: 'connect/chatgpt',
  CONNECT_CLAUDE: 'connect/claude',
  CONNECT_APPROVAL: 'connect/approve',
  CONNECT: 'connect',

  // Premium and the AI plans — dehub.io/premium and /pricing, both top-level
  // on web. Neither screen reads a param, so ?plan= is left to the web page.
  PREMIUM: 'premium',
  PRICING: 'pricing',

  // Bounties — dehub.io/work/history and /work/disputes are app pages; the
  // edit form is the canonical /bounty/:n/edit. The legacy /work/:uuid/edit
  // and the /app/work/... forms are rewritten onto these in getStateFromPath.
  WORK_HISTORY: 'work/history',
  WORK_DISPUTES: 'work/disputes',
  WORK_EDIT: 'bounty/:jobKey/edit',
  // One bounty — dehub.io/bounty/:jobNumber, the form web shares and lists in
  // its sitemap. The detail screen takes a job_number or a uuid.
  BOUNTY: 'bounty/:jobId',
} as const;

/**
 * Main linking configuration for React Navigation
 * Maps URL paths to screens with param parsing
 */
export const linkingConfig: LinkingOptions<RootStackParamList> = {
  prefixes: getDeepLinkPrefix(),
  
  config: {
    // Initial route when no path matches
    initialRouteName: ScreenNames.App,
    
    screens: {
      [ScreenNames.Maintenance]: 'maintenance',
      [ScreenNames.App]: {
        // Home under whatever a link opens. A link that starts the app builds
        // the whole stack from the URL, and without this the page it opens is
        // alone: no back arrow, and Android back closes the app. A link that
        // arrives while the app is open still pushes onto the live stack.
        initialRouteName: ScreenNames.Root,
        // Nested screens within AppNavigator
        screens: {
          // Post resolver (detects video vs feed and redirects)
          // URL: dehub.io/app/post/:tokenId  (also handles ?c=commentId)
          [ScreenNames.PostResolver]: {
            path: DeepLinkPaths.POST,
            parse: {
              tokenId: (tokenId: string) => tokenId,
            },
          },

          // URL: dehub.io/app/post/:tokenId/info
          [ScreenNames.PostInfo]: {
            path: DeepLinkPaths.POST_INFO,
            parse: {
              tokenId: (tokenId: string) => tokenId,
            },
          },

          // URL: dehub.io/app/post/:tokenId/duets and /reactions
          [ScreenNames.RemixList]: {
            path: DeepLinkPaths.POST_DUETS,
            parse: {
              tokenId: (tokenId: string) => tokenId,
            },
          },
          [ScreenNames.RemixReactions]: {
            path: DeepLinkPaths.POST_REACTIONS,
            parse: {
              tokenId: (tokenId: string) => tokenId,
            },
          },
          [ScreenNames.PostTest]: {
            path: DeepLinkPaths.POST_TEST,
            parse: {
              tokenId: (tokenId: string) => tokenId,
            },
          },

          // URL: dehub.io/clip/:clipId — a live clip, opened as its Short.
          [ScreenNames.PostResolverClip]: {
            path: DeepLinkPaths.CLIP,
            parse: {
              clipId: (clipId: string) => clipId,
            },
          },

          // Off-chain post slug. Same resolver component; it sees newPostId
          // instead of tokenId and resolves through the API first.
          [ScreenNames.PostResolverNewPost]: {
            path: DeepLinkPaths.NEWPOST,
            parse: {
              newPostId: (n: string) => n,
            },
          },

          // Legacy: Video Player  (stream/:videoId)
          // Kept for backward compatibility with old shared links
          // Legacy /feeds/:postId is handled via getStateFromPath redirect
          [ScreenNames.VideoPlayer]: {
            path: DeepLinkPaths.LEGACY_STREAM,
            parse: {
              videoId: (videoId: string) => videoId,
            },
          },

          [ScreenNames.Notifications]: DeepLinkPaths.NOTIFICATIONS,

          [ScreenNames.Leaderboard]: DeepLinkPaths.LEADERBOARD,
          [ScreenNames.Dao]: DeepLinkPaths.DAO,

          [ScreenNames.FeatureRequests]: DeepLinkPaths.FEATURES,
          [ScreenNames.TvRequests]: 'settings/tv-requests',
          [ScreenNames.Feedback]: 'feedback',
          // riftn.com/feedbuilder (was /prompt; folded in below).
          [ScreenNames.Prompt]: 'feedbuilder',
          [ScreenNames.Advertise]: 'advertise',
          [ScreenNames.Ads]: 'ads',
          [ScreenNames.Compare]: 'compare',
          [ScreenNames.Planned]: 'app/planned',
          // dehub.io/live-studio — the same page on the web.
          [ScreenNames.LiveStudio]: 'live-studio',

          [ScreenNames.GovernanceProposal]: {
            path: DeepLinkPaths.GOVERNANCE_PROPOSAL,
            parse: { proposalId: (proposalId: string) => proposalId },
          },
          [ScreenNames.Governance]: DeepLinkPaths.GOVERNANCE,

          [ScreenNames.SuperPowers]: DeepLinkPaths.SUPERPOWERS,

          // An invite link shared from either client opens straight into the
          // join screen rather than bouncing through the website.
          [ScreenNames.CommunityInvite]: {
            path: DeepLinkPaths.COMMUNITY_INVITE,
            parse: { code: (code: string) => code },
          },

          [ScreenNames.ListInvite]: DeepLinkPaths.LIST_INVITE,

          [ScreenNames.Communities]: 'app/communities',

          [ScreenNames.CommunityDetail]: {
            path: DeepLinkPaths.COMMUNITY,
            parse: { slug: (slug: string) => slug },
          },

          // Where a copied chat message link lands (libs/chatMessageLink).
          // Web has no such pages: getStateFromPath rewrites
          // /app/messages?conversation=<id>&msg=… and ?chat=public&msg=…
          // onto these.
          [ScreenNames.Chat]: {
            path: 'app/messages/:conversationId',
            parse: { conversationId: (id: string) => id },
          },
          [ScreenNames.LiveChat]: 'app/public-chat',

          [ScreenNames.Stores]: 'app/stores',
          ...(DIGITAL_PURCHASES_ENABLED ? {
            [ScreenNames.StoreDetail]: {
              path: DeepLinkPaths.STORE,
              parse: { storeId: (storeId: string) => storeId },
            },
          } : {}),

          [ScreenNames.Converter]: DeepLinkPaths.CONVERTER,
          [ScreenNames.Migrate]: DeepLinkPaths.MIGRATE,

          [ScreenNames.Usernames]: DeepLinkPaths.USERNAMES,

          [ScreenNames.Accounts]: DeepLinkPaths.ACCOUNTS,

          [ScreenNames.CreatorFlowView]: {
            path: DeepLinkPaths.CREATOR_FLOW_VIEW,
            parse: { id: (id: string) => id },
          },
          [ScreenNames.CreatorGallery]: { path: 'creator/gallery/:id?', parse: { comment: (value: string) => value } },
          [ScreenNames.CreatorFlow]: DeepLinkPaths.CREATOR_FLOW,
          [ScreenNames.Maboroshi]: 'creator/maboroshi',
          [ScreenNames.CreatorRemake]: 'creator/remake',
          [ScreenNames.CreatorLearning]: 'creator/learn',
          [ScreenNames.CreatorStudio]: { path: 'creator', parse: { workflow: (value: string) => value === 'swap' || value === 'motion' ? value : undefined, mode: (mode: string) => ['image', 'video', 'audio', '3d'].includes(mode) ? mode : 'image' } },


          [ScreenNames.Cinema]: {
            path: DeepLinkPaths.CINEMA,
            parse: { filmType: (s: string) => s, filmId: (s: string) => s },
          },

          [ScreenNames.Creators]: DeepLinkPaths.CREATORS,
          [ScreenNames.Careers]: DeepLinkPaths.CAREERS,
          [ScreenNames.PostJob]: DeepLinkPaths.POST_JOB,
          [ScreenNames.CompanyCareers]: { path: DeepLinkPaths.COMPANY_CAREERS, parse: { slug: (slug: string) => slug } },
          [ScreenNames.Job]: DeepLinkPaths.JOB,

          [ScreenNames.Pack]: {
            path: DeepLinkPaths.PACK,
            parse: { slug: (slug: string) => slug },
          },
          [ScreenNames.Packs]: DeepLinkPaths.PACKS,

          [ScreenNames.BuilderPreview]: {
            path: DeepLinkPaths.BUILDER_PREVIEW,
            parse: { id: (id: string) => id },
          },
          [ScreenNames.Builder]: DeepLinkPaths.BUILDER,

          [ScreenNames.Fractions]: DeepLinkPaths.FRACTIONS,

          [ScreenNames.NftMarket]: DeepLinkPaths.NFTS,

          [ScreenNames.Agents]: DeepLinkPaths.AGENTS,

          [ScreenNames.Events]: { path: DeepLinkPaths.EVENT, alias: ['app/events'] },

          [ScreenNames.Music]: DeepLinkPaths.MUSIC,
          [ScreenNames.Glossary]: DeepLinkPaths.GLOSSARY,
          [ScreenNames.Guide]: DeepLinkPaths.GUIDE,
          [ScreenNames.Stats]: DeepLinkPaths.STATS,
          [ScreenNames.Top100]: DeepLinkPaths.TOP_100,
          [ScreenNames.TV]: DeepLinkPaths.TV,
          [ScreenNames.MediaEditor]: DeepLinkPaths.EDITOR,
          [ScreenNames.MyFiles]: DeepLinkPaths.FILES,
          [ScreenNames.Work]: DeepLinkPaths.WORK,
          [ScreenNames.SavedPosts]: DeepLinkPaths.BOOKMARKS,
          [ScreenNames.AccountSettings]: DeepLinkPaths.SETTINGS,

          [ScreenNames.ArcadeChessOnline]: DeepLinkPaths.ARCADE_CHESS_ONLINE,

          [ScreenNames.CorrespondenceChess]: {
            path: DeepLinkPaths.ARCADE_CORRESPONDENCE_CHESS,
            parse: { game: (game: string) => game },
          },

          [ScreenNames.Okey]: {
            path: DeepLinkPaths.ARCADE_OKEY,
            parse: { table: (table: string) => table },
          },

          [ScreenNames.Poker]: {
            path: DeepLinkPaths.ARCADE_POKER,
            parse: { table: (table: string) => table },
          },

          [ScreenNames.SillyCoin]: DeepLinkPaths.ARCADE_SILLYCOIN,
          [ScreenNames.PlayCoins]: DeepLinkPaths.PLAYCOINS,
          [ScreenNames.MyWeek]: DeepLinkPaths.MY_WEEK,
          [ScreenNames.Earnings]: 'app/earnings',
          [ScreenNames.CommandCentre]: 'app/command-centre',
          [ScreenNames.Affiliate]: 'app/affiliate',
          // Where a TV sends people to sign it in, with its code on the end.
          [ScreenNames.SignInTv]: 'link',
          [ScreenNames.Upload]: 'upload',
          [ScreenNames.FractionEarnings]: DeepLinkPaths.FRACTION_EARNINGS,
          [ScreenNames.Books]: DeepLinkPaths.BOOKS,
          [ScreenNames.BookPublish]: { path: DeepLinkPaths.BOOK_PUBLISH, parse: { edit: (edit: string) => edit } },
          [ScreenNames.Book]: DeepLinkPaths.BOOK,
          [ScreenNames.BookReader]: {
            path: DeepLinkPaths.BOOK_READER,
            parse: { no: (no: string) => Math.max(1, parseInt(no, 10) || 1) },
          },
          [ScreenNames.PlayCoin]: {
            path: DeepLinkPaths.ARCADE_PLAYCOIN,
            parse: { symbol: (symbol: string) => symbol.toUpperCase() },
          },
          [ScreenNames.StreamWich]: DeepLinkPaths.ARCADE_STREAMWICH,

          [ScreenNames.Chestard]: DeepLinkPaths.ARCADE_CHESTARD,
          [ScreenNames.Splurge]: DeepLinkPaths.ARCADE_SPLURGE,
          [ScreenNames.BinaryMetal]: DeepLinkPaths.MUSIC_BINARY_METAL,
          [ScreenNames.WrapUp]: DeepLinkPaths.WRAP_UP,

          [ScreenNames.Gratitude]: {
            path: DeepLinkPaths.ARCADE_GRATITUDE,
            parse: { game: (game: string) => game },
          },
          [ScreenNames.Moderation]: {
            path: DeepLinkPaths.MODERATION,
            parse: { tab: (tab: string) => tab },
          },
          [ScreenNames.Jackpot]: DeepLinkPaths.JACKPOT,
          [ScreenNames.BotCheck]: DeepLinkPaths.BOTCHECK,
          [ScreenNames.MeetPeople]: DeepLinkPaths.MEET,
          [ScreenNames.Debates]: {
            path: DeepLinkPaths.DEBATES,
            parse: { debate: (debate: string) => debate },
          },
          [ScreenNames.NftMarketPro]: {
            path: DeepLinkPaths.NFT_MARKET_PRO,
            parse: { c: (c: string) => c, tab: (tab: string) => tab },
          },
          [ScreenNames.Spend]: {
            path: DeepLinkPaths.ARCADE_SPEND,
            parse: { game: (game: string) => game },
          },

          [ScreenNames.ArcadeGame]: {
            path: DeepLinkPaths.ARCADE_GAME,
            parse: { slug: (slug: string) => slug, room: (room: string) => room, symbol: (symbol: string) => symbol, view: (view: string) => view },
          },

          [ScreenNames.Arcade]: DeepLinkPaths.ARCADE,

          [ScreenNames.Stages]: DeepLinkPaths.STAGES,

          [ScreenNames.MiniAppDev]: {
            path: DeepLinkPaths.MINI_APP_DEV,
            parse: { url: (url: string) => url, name: (name: string) => name },
          },
          [ScreenNames.MiniApp]: {
            path: DeepLinkPaths.MINI_APP,
            parse: { slug: (slug: string) => slug, from: (from: string) => from, url: (url: string) => url },
          },
          [ScreenNames.Apps]: DeepLinkPaths.APPS,

          [ScreenNames.ConnectChatGPT]: DeepLinkPaths.CONNECT_CHATGPT,
          [ScreenNames.ConnectClaude]: DeepLinkPaths.CONNECT_CLAUDE,
          [ScreenNames.ConnectApproval]: DeepLinkPaths.CONNECT_APPROVAL,
          [ScreenNames.Connect]: DeepLinkPaths.CONNECT,

          [ScreenNames.DePin]: DeepLinkPaths.DEPIN,
          [ScreenNames.Dpay]: 'app/wallet',
          [ScreenNames.LaunchpadCreate]: DeepLinkPaths.LAUNCHPAD_CREATE,
          [ScreenNames.LaunchpadCoin]: {
            path: DeepLinkPaths.LAUNCHPAD_COIN,
            parse: { mintId: (mintId: string) => mintId },
          },
          [ScreenNames.Launchpad]: DeepLinkPaths.LAUNCHPAD,

          [ScreenNames.Premium]: DeepLinkPaths.PREMIUM,
          [ScreenNames.Pricing]: DeepLinkPaths.PRICING,

          [ScreenNames.WorkHistory]: DeepLinkPaths.WORK_HISTORY,
          [ScreenNames.WorkPost]: 'work/post',
          [ScreenNames.WorkDisputes]: DeepLinkPaths.WORK_DISPUTES,
          [ScreenNames.WorkEdit]: {
            path: DeepLinkPaths.WORK_EDIT,
            parse: { jobKey: (jobKey: string) => jobKey },
          },
          [ScreenNames.WorkJobDetail]: {
            path: DeepLinkPaths.BOUNTY,
            parse: { jobId: (jobId: string) => jobId },
          },

          [ScreenNames.Root]: {
            screens: {
              [ScreenNames.DM]: DeepLinkPaths.MESSAGES,
              // riftn.com/app/assistant?action=<id>: a card the assistant
              // offered in a DM, opened here so it can be confirmed.
              [ScreenNames.AIChat]: {
                path: 'app/assistant',
                parse: { action: (action: string) => action, requestDraft: (id: string) => id },
              },
            },
          },
        },
      },
      
      [ScreenNames.Auth]: {
        screens: {
          [ScreenNames.SignIn]: 'signin',
          [ScreenNames.Onboarding]: 'welcome',
        },
      },
    },
  },
  
  /**
   * Custom state resolution for complex deep link scenarios
   * This runs BEFORE the default path matching
   */
  getStateFromPath: (link, options) => {
    logger.info('Processing deep link', { path: withoutFragment(link) });
    const path = readableLink(link);
    if (path === null) return undefined;

    // OAuth redirects (dehub://auth-callback#access_token=...&refresh_token=...)
    // carry their payload as a URL FRAGMENT. That fragment is already consumed
    // by WebBrowser.openAuthSessionAsync inside signInWithGoogle() — but on
    // Android the same URL can ALSO be delivered here as a second, generic
    // incoming deep link. Strip the fragment BEFORE any segment matching so it
    // can never glue onto a path segment (e.g. 'auth-callback#access_token=…'
    // failing an exact 'auth-callback' match and being misread as a profile
    // username lookup, which was interrupting sign-in mid-flow).
    const hashIndex = path.indexOf('#');
    const pathNoFragment = hashIndex >= 0 ? path.slice(0, hashIndex) : path;

    // Normalize the path
    const normalizedPath = pathNoFragment.replace(/^\/+/, '');
    const parts = normalizedPath.split('?');
    const pathOnly = parts[0] || '';
    const queryString = parts[1] || '';
    const segments = pathOnly.split('/').filter(Boolean);
    // Only open the signed-in inbox. Never take payment parameters from a scan.
    if (segments.length === 1 && segments[0] === 'link' && queryString.split('&').includes('tvTips=1')) {
      return getStateFromPath('/settings/tv-requests', options) ?? signInState();
    }

    // The phone claims every dehub.io/app link, and React Navigation drops one
    // that resolves to nothing: the app opens, or stays, on whatever page was
    // showing. So an /app link no route matches never ends there. A bare /app
    // is Home; anything else opens the web page in the in-app browser. That
    // covers the signed-in-only pages (wallet, settings, bookmarks, profile)
    // too, whose screens a signed-out navigator does not have.
    const orOpenOnWeb = (state: ReturnType<typeof getStateFromPath>) => {
      if (state || segments[0] !== 'app') return state;
      if (segments.length === 1) return homeState();
      const url = `https://${UNIVERSAL_LINK_DOMAINS[0]}/${pathOnly}${queryString ? `?${queryString}` : ''}`;
      // The App Store build never opens a web page it has no screen for in
      // the in-app browser: any of them can lead to a checkout (3.1.1). US
      // storefront: Safari, which Apple allows. Elsewhere: Home.
      if (!DIGITAL_PURCHASES_ENABLED) {
        if (iosWebPurchaseLinkAllowed()) void RNLinking.openURL(url);
        return homeState();
      }
      logger.info('Unrouted /app link opened on the web', { path, url });
      openOnWeb(url);
      return undefined;
    };

    // A copied chat message link: note which line, then open its chat. The
    // chat scrolls to the line and lights it up once its history is in.
    // Stream and community links carry on to their own pages below.
    const chatLink = parseChatMessageLink(pathOnly, queryString);
    if (chatLink) {
      setPendingChatLink(chatLink.target, chatLink.messageId);
      if (chatLink.target.kind === 'public') {
        const roomId = chatLink.target.roomId ?? 'global';
        return getStateFromPath(`/app/public-chat?roomId=${encodeURIComponent(roomId)}`, options);
      }
      if (chatLink.target.kind === 'dm') {
        return getStateFromPath(`/app/messages/${encodeURIComponent(chatLink.target.conversationId)}`, options);
      }
    }

    // The Build board, at /build (and its older /features and /requests
    // addresses, with or without /app). The app's own Share
    // button hands out ?feature=<id>, web's notifications ?request=<id> and
    // &comment=<id>; the screen pins a request by requestId and opens its
    // thread at commentId, so the names are translated on the way in.
    const appSegs = segments[0] === 'app' ? segments.slice(1) : segments;
    if (segments[0] === 'r' && segments[1]) {
      // The attribution listener keeps the first touch for native signup.
      // The web landing owns the inviter's customized destinations.
      openOnWeb(`https://riftn.com/${pathOnly}${queryString ? `?${queryString}` : ''}`);
      return homeState();
    }
    // A filter someone made (riftn.com/filter/<id>): the Moment creator opens
    // with it picked. Signed out, or a filter that is gone: its web page.
    const mediaQuery = new URLSearchParams(queryString);
    if (appSegs[0] === 'moment' && appSegs.length === 2 && /^[a-f0-9]{24}$/i.test(appSegs[1])) {
      return homeState({ kind: 'moment', id: appSegs[1], reply: mediaQuery.get('reply') === '1' });
    }
    const station = mediaQuery.get('station');
    if (appSegs[0] === 'music' && appSegs.length === 1 && station && /^[a-f0-9-]{36}$/i.test(station)) {
      return homeState({ kind: 'station', id: station });
    }
    // riftn.com/shorts and /videos, with or without /app: the Home feed on
    // that tab. They used to leave the app for the web page.
    if (appSegs.length === 1 && FEED_LINK_TABS[appSegs[0]]) {
      return homeState(undefined, FEED_LINK_TABS[appSegs[0]]);
    }
    // riftn.com/explore is the search tab; ?q= opens the search itself.
    if ((appSegs[0] === 'explore' || appSegs[0] === 'search') && appSegs.length === 1) {
      return exploreState(mediaQuery.get('q')?.trim() || undefined);
    }
    // The App Store build has no Earnings page.
    if (!DIGITAL_PURCHASES_ENABLED && appSegs.length === 1 && appSegs[0] === 'command-centre') return homeState();
    if (appSegs.length === 1 && SIGNED_IN_PAGES[appSegs[0]]) {
      // These pages are only there for somebody signed in. Anyone else reads
      // the website's, which says what the page is and asks them in.
      Promise.resolve()
        .then(async () => {
          const { getAuthToken } = require('../libs/auth.utils') as typeof import('../libs/auth.utils');
          if (!(await getAuthToken())) openOnWeb(`https://${UNIVERSAL_LINK_DOMAINS[0]}/${pathOnly}${queryString ? `?${queryString}` : ''}`);
        })
        .catch(() => {});
      const page = SIGNED_IN_PAGES[appSegs[0]];
      return getStateFromPath(`${page}${queryString ? `${page.includes('?') ? '&' : '?'}${queryString}` : ''}`, options);
    }
    if (appSegs.length === 1 && SAME_PAGE[appSegs[0]]) {
      const same = SAME_PAGE[appSegs[0]];
      return getStateFromPath(`${same}${queryString ? `${same.includes('?') ? '&' : '?'}${queryString}` : ''}`, options);
    }
    if (segments[0] === 'app' && appSegs[0] === 'clip' && appSegs.length === 2 && /^[0-9]+$/.test(appSegs[1])) {
      return getStateFromPath(`/clip/${appSegs[1]}?${queryString}`, options);
    }
    if (appSegs[0] === 'filter' && appSegs.length === 2 && /^[a-f\d]{24}$/i.test(appSegs[1])) {
      const id = appSegs[1];
      const page = `https://riftn.com/filter/${id}`;
      Promise.resolve()
        .then(async () => {
          const { getAuthToken } = require('../libs/auth.utils') as typeof import('../libs/auth.utils');
          if (!(await getAuthToken())) return openOnWeb(page);
          const { getFilter } = require('../services/made-filters.service') as typeof import('../services/made-filters.service');
          const { openFilterInCreator } = require('../store/stories.store') as typeof import('../store/stories.store');
          const { filter } = await getFilter(id, true);
          openFilterInCreator(filter);
        })
        .catch(() => openOnWeb(page));
      return homeState();
    }
    if (appSegs[0] === 'filters' && appSegs.length === 1) {
      openOnWeb('https://riftn.com/filters');
      return homeState();
    }
    // A "Share to Riftn" button on a website: the chat picker opens over
    // Home (SharedInHost). With nothing to share it is the page with the button.
    if (appSegs[0] === 'share' && appSegs.length === 1) {
      const share = readShareLink(parts.slice(1).join('?'));
      if (share) leaveShareLink(share);
      else openOnWeb('https://riftn.com/share');
      return homeState();
    }
    // The token bridge is gone; its old links open Buy, as on web.
    if (appSegs.length === 1 && ['wallet', 'buy', 'stake', 'bridge'].includes(appSegs[0])) {
      const tab = appSegs[0] === 'bridge' ? 'buy' : appSegs[0];
      return orOpenOnWeb(getStateFromPath(`/app/wallet?initialTab=${tab}`, options));
    }
    if (appSegs.length === 1 && (appSegs[0] === 'advertise' || appSegs[0] === 'ads')) {
      if (!DIGITAL_PURCHASES_ENABLED) {
        if (segments[0] === 'app') return orOpenOnWeb(undefined);
        if (iosWebPurchaseLinkAllowed()) {
          void RNLinking.openURL('https://' + UNIVERSAL_LINK_DOMAINS[0] + '/' + pathOnly + (queryString ? '?' + queryString : ''));
        }
        return homeState();
      }
      return orOpenOnWeb(getStateFromPath('/' + appSegs[0] + (queryString ? '?' + queryString : ''), options));
    }
    // The Feed Builder lived at /prompt; both, with or without /app, open it.
    if (['prompt', 'feedbuilder'].includes(appSegs[0]) && appSegs.length === 1) {
      return orOpenOnWeb(getStateFromPath(`/feedbuilder${queryString ? `?${queryString}` : ''}`, options));
    }
    if (['build', 'features', 'requests'].includes(appSegs[0]) && appSegs.length === 1) {
      const query = renameQueryParams(queryString, {
        request: 'requestId',
        feature: 'requestId',
        comment: 'commentId',
      });
      return orOpenOnWeb(getStateFromPath(`/app/features${query ? `?${query}` : ''}`, options));
    }
    // Web's Requests board shared its cards as /app/post/<request id> for a
    // while. Posts are numbers or slugs, never UUIDs, so a UUID there is
    // always a request: open it on the board instead of a missing post.
    if (
      (appSegs[0] === 'post' || appSegs[0] === 'posts') &&
      appSegs.length === 2 &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(appSegs[1])
    ) {
      const query = renameQueryParams(
        `feature=${encodeURIComponent(appSegs[1])}${queryString ? `&${queryString}` : ''}`,
        { feature: 'requestId', comment: 'commentId' },
      );
      return orOpenOnWeb(getStateFromPath(`/app/features?${query}`, options));
    }

    // Web's proposal notifications carry ?comment=<id>; the screen reads
    // commentId.
    if (appSegs[0] === 'governance' && appSegs.length === 2 && queryString) {
      const query = renameQueryParams(queryString, { comment: 'commentId' });
      return orOpenOnWeb(getStateFromPath(`/app/governance/${appSegs[1]}?${query}`, options));
    }

    // Web answers every /app section at the bare path as well, canonicalises
    // onto it and shares it — a store link is handed out as dehub.io/stores/<id>
    // now, not dehub.io/app/stores/<id>. The routes below are declared with the
    // prefix, so put it back before matching rather than declaring each path
    // twice; a bare form that reached the default matcher resolved to nothing
    // and the link opened the website instead of the app.
    const APP_PREFIXED = new Set([
      'post', 'notifications', 'leaderboard', 'messages', 'assistant', 'communities',
      ...(DIGITAL_PURCHASES_ENABLED || segments.length === 1 ? ['stores'] : []), 'events', 'fractions', 'agents', 'launchpad',
      'governance', 'books', 'book', 'jobs', 'careers',
    ]);
    // Short item link /stores/<shop>/<item>: the store screen opens the item itself.
    const shop = segments[0] === 'app' ? segments.slice(1) : segments;
    if (DIGITAL_PURCHASES_ENABLED && shop[0] === 'stores' && shop.length === 3 && isShortKey(shop[2])) {
      return getStateFromPath(`/app/stores/${shop[1]}?listing=${shop[2]}`, options);
    }
    // The App Store build has no Earnings page (its menu opens the week instead).
    if (!DIGITAL_PURCHASES_ENABLED && (segments[0] === 'app' ? segments[1] : segments[0]) === 'earnings') {
      return homeState();
    }
    // riftn.com/chat is web's full-screen Messages. The app's Messages is
    // already full screen, so the link lands there.
    if (segments[0] === 'chat' || (segments[0] === 'app' && segments[1] === 'chat')) {
      return getStateFromPath(`/app/messages${queryString ? `?${queryString}` : ''}`, options);
    }

    // The PlayCoins wallet is shared as riftn.com/arcade/playcoins (its share
    // card lives there) and web forwards that to /app/playcoins. Without this
    // the bare link would match ARCADE_GAME's :slug and say "no such game".
    if (segments[0] === 'arcade' && segments[1] === 'playcoins' && segments.length === 2) {
      return getStateFromPath(`/app/playcoins${queryString ? `?${queryString}` : ''}`, options);
    }

    // Builder lived at /app/builder before it took the top-level URL; web
    // redirects the old links, so do the same here.
    if (segments[0] === 'app' && segments[1] === 'builder') {
      const newPath = `/${segments.slice(1).join('/')}${queryString ? `?${queryString}` : ''}`;
      return orOpenOnWeb(getStateFromPath(newPath, options));
    }

    // The same the other way round: these routes are declared at the bare path
    // web canonicalises onto, so the /app spelling a link copied from the
    // address bar can still carry is folded back onto them.
    // Older invitations used /app/jackpot. The bare /jackpot belongs to a player.
    if (segments.length === 2 && segments[0] === 'app' && segments[1] === 'jackpot') {
      return getStateFromPath(`/${DeepLinkPaths.JACKPOT}${queryString ? `?${queryString}` : ''}`, options);
    }
    // Prize draws are gone: old links open the arcade, as they do on the web.
    const retired = segments[0] === 'app' ? segments.slice(1) : segments;
    if (retired[0] === 'raffle' && retired.length === 1) {
      return getStateFromPath(`/${DeepLinkPaths.ARCADE}`, options);
    }
    // The NFT market is a tab of Fractions, and account and username sales are
    // pages of their own. Going there first and being sent on drew two pages.
    const sales = segments[0] === 'app' ? segments.slice(1) : segments;
    if (sales[0] === 'nfts' && sales.length === 1) {
      const q = new URLSearchParams(queryString);
      const view = q.get('tab');
      q.set('tab', 'nfts');
      if (view && view !== 'browse' && !q.has('view')) q.set('view', view);
      return getStateFromPath(`/app/fractions?${q.toString()}`, options);
    }
    if (DIGITAL_PURCHASES_ENABLED && sales[0] === 'fractions' && sales.length === 1) {
      const q = new URLSearchParams(queryString);
      const asked = q.get('tab');
      const sub = q.get('sub');
      if (asked === 'accounts' || asked === 'usernames') {
        return orOpenOnWeb(getStateFromPath(`/${asked}${sub ? `?tab=${encodeURIComponent(sub)}` : ''}`, options));
      }
    }
    const BARE_ROUTED = new Set(['usernames', 'accounts', 'packs', 'feedback', 'compare', 'nfts', DeepLinkPaths.JACKPOT]);
    if (segments[0] === 'app' && BARE_ROUTED.has(segments[1])) {
      const newPath = `/${segments.slice(1).join('/')}${queryString ? `?${queryString}` : ''}`;
      logger.info('/app section rewritten onto its bare route', { from: path, to: newPath });
      return orOpenOnWeb(getStateFromPath(newPath, options));
    }

    // dehub.io/apps/dev is web's developer page, not an app; without this the
    // mini app player reads "dev" as a slug and says there is no such app.
    if (segments[0] === 'apps' && segments[1] === 'dev' && segments.length === 2) {
      return getStateFromPath('/apps', options);
    }

    if (segments.length > 0 && APP_PREFIXED.has(segments[0])) {
      const newPath = `/app/${segments.join('/')}${queryString ? `?${queryString}` : ''}`;
      logger.info('Bare /app section rewritten', { from: path, to: newPath });
      return getStateFromPath(newPath, options);
    }

    // Web serves the bounty pages under /app/work too; the canonical form is
    // the bare one. /work/:uuid/edit is the pre-job-number edit link.
    const workSegs = segments[0] === 'app' && segments[1] === 'work' ? segments.slice(1) : segments;
    if (workSegs[0] === 'work' && workSegs[1] && workSegs[2] === 'edit') {
      const newPath = `/bounty/${workSegs[1]}/edit`;
      logger.info('Legacy bounty edit link rewritten', { from: path, to: newPath });
      return orOpenOnWeb(getStateFromPath(newPath, options));
    }
    if (workSegs !== segments) {
      const newPath = `/${workSegs.join('/')}${queryString ? `?${queryString}` : ''}`;
      return orOpenOnWeb(getStateFromPath(newPath, options));
    }

    if (segments[0] === 'feeds' && segments[1]) {
      const newPath = `/app/post/${segments[1]}${queryString ? `?${queryString}` : ''}`;
      logger.info('Legacy feed redirect', { from: path, to: newPath });
      return getStateFromPath(newPath, options);
    }

    // Web's short post URL: /posts/:tokenId, with /b for the author's thread
    // and /b/:commentId for one entry in it. There is no thread view here, so
    // all three open the post, the last one on that comment (?c=).
    if (segments[0] === 'posts' && segments[1]) {
      const commentId = segments[2] === 'b' ? segments[3] : undefined;
      const query = [queryString, commentId ? `c=${commentId}` : ''].filter(Boolean).join('&');
      const newPath = `/app/post/${segments[1]}${query ? `?${query}` : ''}`;
      logger.info('Short post link rewritten', { from: path, to: newPath });
      return getStateFromPath(newPath, options);
    }

    // Stage invite links, both shapes the web app hands out. A link has to do
    // two things — land on the Stages hub and then join the room it names — and
    // only the first half is a route, so both go through the same event bus
    // profiles use, with the app itself sent to Home so the hub has something
    // to sit on and Back has somewhere to go.
    const seconds = mediaQuery.get('t') || '';
    const quote = /^[0-9]{1,6}$/.test(seconds) ? { startSeconds: Number(seconds) } : {};
    if (segments[0] === 'stage' && segments[1]) {
      const id = decodeURIComponent(segments[1]);
      logger.info('Stage deep link', { id });
      emitStageDeepLink({ id, ...quote });
      return homeState();
    }
    if (segments[0] === 'stages') {
      // Only the numeric shape is one stage; a bare /stages is the hub, a page
      // of its own that opens over whatever was showing, like the arcade.
      if (!segments[1] || !/^\d+$/.test(segments[1])) return getStateFromPath('/stages', options);
      const rawShortId = Number(segments[1]);
      // Stage 15 was replaced by stage 18; old links open the new one.
      const shortId = rawShortId === 15 ? 18 : rawShortId;
      logger.info('Stage deep link', { shortId });
      emitStageDeepLink({ shortId, ...quote });
      return homeState();
    }

    // Already consumed in-flight by the sign-in promise that opened it (see
    // RESERVED_PREFIXES). It must never be read as a profile username, and must
    // never trigger a navigation reset that could unmount the sign-in screen
    // mid-flow, so this resolves nothing at all rather than resolving Home.
    // The exception is a launch link: Android closed the app while the page
    // was open, so nothing is waiting for it and the sign-in screen finishes
    // it instead (libs/oauth-cold-start).
    if (segments[0] === 'auth-callback' && hasHeldCallback()) {
      logger.info('Sign-in page came back to a fresh launch; opening sign-in to finish it');
      return signInState();
    }
    // An assistant asking to use the account, or to pay with its Tokens. Web
    // answers both on /connect/chatgpt; here they are one screen of their own.
    if (segments[0] === 'connect' && (mediaQuery.get('authorization') || mediaQuery.get('payment'))) {
      return getStateFromPath(`/connect/approve?${queryString}`, options);
    }
    // Android hands over every riftn.com link, so the page an assistant starts
    // sign-in on lands here too. It is the server's, not a screen.
    if (segments[0] === 'mcp') {
      openOnWeb(`https://riftn.com/${pathOnly}${queryString ? `?${queryString}` : ''}`);
      return undefined;
    }
    // Verified GitHub (components/Profile/GithubLinkRow) comes back here; the
    // in-app browser that opened GitHub already read it.
    if (segments[0] === 'github-connected') return undefined;
    if (segments[0] === 'auth-callback' || segments[0] === 'auth') {
      logger.info('Ignoring OAuth callback deep link (already consumed in-flight)', { path: withoutFragment(path) });
      return undefined;
    }
    // couldBeProfileSegment carries two rules this branch was missing.
    //
    // A dotted segment is a file, not a person — /favicon.ico and
    // /apple-app-site-association.json were opening an empty profile sheet for
    // @favicon.ico, because the only test here was the reserved list.
    // Usernames cannot contain a dot, so nothing real is refused by adding it.
    //
    // Except a `.eth` handle, which IS a person. A verified ENS name is an
    // alias on the account (accounts.ensName — the username is untouched), and
    // dehub.io/mal.eth is a real profile URL that web already serves. The
    // decoded segment goes straight through to account_info exactly as a
    // username does; that endpoint answers for either.
    //
    // dehub.io/@mal is the same profile as dehub.io/mal on web (its canonical
    // is the bare form), so the @ comes off before either test.
    // A creator's own post address, riftn.com/<handle>/<title>. Opens the post
    // resolver with the handle, which finds that creator's post with the title
    // (theirs may carry a number when someone used the title first).
    // riftn.com/<you>/2026wrapup would read as one of your posts.
    if (isWrapUpPath(segments)) return getStateFromPath(`/app/wrap-up/${segments[0]}`, options);

    const byHandle = handlePostLink(segments);
    if (byHandle) {
      const query = [queryString, `by=${encodeURIComponent(byHandle.handle)}`].filter(Boolean).join('&');
      const newPath = `/app/post/${byHandle.slug}?${query}`;
      logger.info('Handle post link rewritten', { from: path, to: newPath });
      return getStateFromPath(newPath, options);
    }

    const profileSegment = segments.length === 1 ? stripHandleAt(segments[0]) : '';
    if (profileSegment && couldBeProfileSegment(profileSegment, RESERVED_PREFIXES)) {
      const username = decodeURIComponent(profileSegment);
      logger.info('Profile deep link', { username, ens: isEnsHandle(username) });
      // Emit event so UserProfileSheetProvider can open the profile bottom sheet
      emitProfileDeepLink(username);
      // A link that comes in while the app is open leaves the page where it is.
      return linkWhileOpen && profileOpensInPlace() ? undefined : homeState();
    }
    
    // Use default path matching for everything else
    const state = getStateFromPath(path, options);
    
    if (state) {
      logger.info('Deep link resolved', { 
        path, 
        routes: state.routes?.map(r => r.name) 
      });
    } else {
      // Web's address bar also carries /app in front of pages whose screen is
      // declared bare (/app/arcade, /app/stages, /app/cinema): those opened
      // the website inside the app instead of the screen.
      if (segments[0] === 'app' && segments.length > 1 && RESERVED_PREFIXES.has(segments[1])) {
        const bare = linkingConfig.getStateFromPath?.(`/${segments.slice(1).join('/')}${queryString ? `?${queryString}` : ''}`, options);
        if (bare) return bare;
      }
      // And the other way round: riftn.com/week for a screen declared /app/week.
      if (segments[0] !== 'app' && RESERVED_PREFIXES.has(segments[0])) {
        const under = getStateFromPath(`/app/${segments.join('/')}${queryString ? `?${queryString}` : ''}`, options);
        if (under) return under;
      }
      logger.warn('Deep link could not be resolved', { path });
    }
    
    return orOpenOnWeb(state);
  },
  
  /**
   * Subscribe to incoming deep links
   * This handles links opened while the app is running
   */
  subscribe: (listener) => {
    const subscription = Linking.addEventListener('url', ({ url }) => {
      // The profiling switch (libs/perfTrace) is not a page: it must not close
      // an open profile or move the app.
      if (handlePerfTraceLink(url) || handleScrollTuneLink(url) || handleEarlyDockLink(url) || isSharedInLink(url)) return;
      logger.info('Received deep link while app open', { url: withoutFragment(url) });
      // Rewrite username.dehub.io → dehub.io/:username so getStateFromPath handles it
      const subdomain = extractSubdomainUsername(url);
      if (subdomain) {
        const rewritten = `https://riftn.com/${subdomain}`;
        logger.info('Subdomain deep link rewritten', { from: url, to: rewritten });
        closeOverlaysThen(() => whileOpen(() => listener(rewritten)));
        return;
      }
      closeOverlaysThen(() => whileOpen(() => listener(url)));
    });
    return () => { subscription.remove(); };
  },

  /**
   * Get the initial URL that launched the app
   */
  getInitialURL: async () => {
    const url = await Linking.getInitialURL();
    if (!url) return url;
    if (handlePerfTraceLink(url) || handleScrollTuneLink(url) || handleEarlyDockLink(url) || isSharedInLink(url)) return null;

    logger.info('App launched with deep link', { url: withoutFragment(url) });
    await holdLaunchCallback(url);

    // Rewrite username.dehub.io → dehub.io/:username
    const subdomain = extractSubdomainUsername(url);
    if (subdomain) {
      const rewritten = `https://riftn.com/${subdomain}`;
      logger.info('Subdomain launch rewritten', { from: url, to: rewritten });
      return rewritten;
    }
    return url;
  },
};

const SHARE_BASE = `https://${UNIVERSAL_LINK_DOMAINS[0]}`;

/**
 * Generate a deep link URL for sharing
 * 
 * @example
 * createDeepLink('POST', { tokenId: 'abc123' })
 * // Returns: 'https://riftn.com/app/post/abc123'
 */
export const createDeepLink = (
  type: keyof typeof DeepLinkPaths,
  params: Record<string, string>
): string => {
  let path: string = DeepLinkPaths[type];
  
  // Replace path parameters
  Object.entries(params).forEach(([key, value]) => {
    path = path.replace(`:${key}`, encodeURIComponent(value));
  });
  
  return `${SHARE_BASE}/${path}`;
};

export const ShareLinks = {
  /** Feed post or video — dehub.io/app/post/:tokenId */
  stream: (id: string | number, slug?: unknown): string => {
    if (typeof slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug)) return ShareLinks.post(id);
    if (/^(soundtrack-|untitled-|vid-|img-|dsc-)|-(mp4|mp3|webm|mov|jpeg|jpg|png)(-|$)/i.test(slug) && /^\d+$/.test(String(id))) {
      return `${SHARE_BASE}/posts/${id}`;
    }
    return ShareLinks.post(slug);
  },
  post: (tokenId: string | number) => `${SHARE_BASE}/app/post/${encodeURIComponent(String(tokenId))}`,
  /**
   * Profile — dehub.io/@:username (a wallet address works in place of the name).
   *
   * The `@` form, not bare /:username: Android app links can only claim a path
   * prefix, so /@ is what opens the app, and web serves both shapes.
   */
  profile: (username: string) => `${SHARE_BASE}/@${encodeURIComponent(username.replace(/^@+/, ''))}`,
  /**
   * The same profile at its verified ENS name — dehub.io/mal.eth.
   *
   * A second URL for one profile, not a replacement: the username is what the
   * account is called, while a `.eth` name is a claim on something that can be
   * sold or left to expire. Web's profile header offers both for the same
   * reason, and its canonical still points at /username.
   */
  // Android's legacy pathPattern matches through the first dot. The @ route
  // also opens multi-label and mixed-case names on earlier Android releases.
  ensProfile: (ensName: string) => {
    const prefix = /^[^.]+\.eth$/.test(ensName) ? "/" : "/@";
    return SHARE_BASE + prefix + encodeURIComponent(ensName);
  },
  /** Comment on a post — dehub.io/app/post/:tokenId?c=commentId */
  comment: (tokenId: string | number, commentId: string | number) =>
    publicReplyUrl(tokenId, commentId),
  /** Notifications */
  notifications: () => `${SHARE_BASE}/app/notifications`,
  /** Leaderboard */
  leaderboard: () => `${SHARE_BASE}/app/leaderboard`,
  /** Messages */
  messages: () => `${SHARE_BASE}/app/messages`,
  /** A company's jobs, at the short address web shows and copies. */
  careers: (slug: string) => `${SHARE_BASE}/careers/${encodeURIComponent(slug)}`,
  /** One job, at the short address web shows and copies. */
  job: (slug: string, job: string) => `${SHARE_BASE}/careers/${encodeURIComponent(slug)}/${encodeURIComponent(job)}`,
  /** Community — dehub.io/app/communities/:slug */
  community: (slug: string) => `${SHARE_BASE}/app/communities/${encodeURIComponent(slug)}`,
  /** Invite to a Friends list. */
  listInvite: (token: string) => `${SHARE_BASE}/app/lists/join/${encodeURIComponent(token)}`,
  /** Community invite — dehub.io/app/communities/join/:code */
  communityInvite: (code: string) => `${SHARE_BASE}/app/communities/join/${encodeURIComponent(code)}`,
  /** Share the public store URL used by the sitemap and Android app links. */
  store: (store: Parameters<typeof storePath>[0]) => `${SHARE_BASE}${storePath(store)}`,
  /** Shop item — riftn.com/stores/<shop name>/<item name>-a1b2c3, the same link web shares. */
  listing: (listing: Parameters<typeof listingPath>[0]) => `${SHARE_BASE}${listingPath(listing)}`,
  // Use the HTTPS prefix claimed by installed Android builds. Bare links remain readable.
  usernameListing: (handle: string) =>
    `${SHARE_BASE}/app/usernames?handle=${encodeURIComponent(handle.replace(/^@/, ''))}`,
  accountListing: (handle: string) =>
    `${SHARE_BASE}/app/accounts?handle=${encodeURIComponent(handle.replace(/^@/, ''))}`,
  /** Fraction marketplace — dehub.io/app/fractions */
  fractions: () => `${SHARE_BASE}/app/fractions`,
  /** NFT market — dehub.io/nfts */
  nfts: () => `${SHARE_BASE}/fractions?tab=nfts`,
  /** Event — dehub.io/app/events/:eventNumber */
  event: (eventNumber: string | number) =>
    `${SHARE_BASE}/app/events/${encodeURIComponent(String(eventNumber))}`,
  /**
   * Stage invite / announcement — dehub.io/stages/:n, or dehub.io/stage/:uuid
   * for a row that predates short ids.
   *
   * Top-level, not under /app: that is the shape web's invite route already
   * serves, and a link shared from here has to open there. Pass the row rather
   * than a bare id wherever one is to hand — web's share sheet prefers the
   * short form, so a mobile link built from the uuid is the odd one out.
   */
  stage: (stage: string | { id: string; short_id?: number | null }) => {
    if (typeof stage === 'string') return `${SHARE_BASE}/stage/${encodeURIComponent(stage)}`;
    return stage.short_id != null
      ? `${SHARE_BASE}/stages/${stage.short_id}`
      : `${SHARE_BASE}/stage/${encodeURIComponent(stage.id)}`;
  },
  /** Bounty detail — dehub.io/bounty/:jobNumber */
  bounty: (jobNumber: string | number) => `${SHARE_BASE}/bounty/${encodeURIComponent(String(jobNumber))}`,
  /** Creator application — dehub.io/creators */
  creators: () => `${SHARE_BASE}/creators`,
  /** One film or series — dehub.io/cinema/film/:id or /cinema/series/:id */
  film: (objectType: 'movie' | 'show', id: string | number) =>
    `${SHARE_BASE}/cinema/${objectType === 'show' ? 'series' : 'film'}/${encodeURIComponent(String(id))}`,
  /** A shared Creator Flow — dehub.io/creator/flow/:id */
  creatorFlow: (id: string) => `${SHARE_BASE}/creator/flow/${encodeURIComponent(id)}`,
  /** Arcade grid — dehub.io/arcade */
  arcade: () => `${SHARE_BASE}/arcade`,
  /** One game — dehub.io/arcade/:slug */
  arcadeGame: (slug: string) => `${SHARE_BASE}/arcade/${encodeURIComponent(slug)}`,
  /** King's Gambit online lobby — dehub.io/arcade/kings-gambit/online */
  arcadeChessOnline: () => `${SHARE_BASE}/arcade/kings-gambit/online`,
};

/**
 * Parse a URL to extract the deep link type and params
 * Useful for analytics or custom handling
 */
export const parseDeepLink = (url: string): { type: string; params: Record<string, string> } | null => {
  try {
    const parsed = Linking.parse(url);
    
    if (!parsed.path) {
      return null;
    }
    
    const pathParts = parsed.path.split('/').filter(Boolean);
    // The /app sections answer at the bare path too and web shares the bare
    // form, so the branches for those read this instead of pathParts: it is the
    // path with the prefix taken off when it is there. Everything below that is
    // top-level on the web (arcade, stream, newpost, a profile) keeps reading
    // pathParts, which is unchanged.
    const appParts = pathParts[0] === 'app' ? pathParts.slice(1) : pathParts;
    const qp = (parsed.queryParams || {}) as Record<string, string>;

    // New canonical:  /app/post/:tokenId
    if (appParts[0] === 'post' && appParts[1]) {
      return { type: 'post', params: { tokenId: appParts[1], ...qp } };
    }

    // /app/notifications
    if (appParts[0] === 'notifications') {
      return { type: 'notifications', params: qp };
    }

    // /app/leaderboard
    if (appParts[0] === 'leaderboard') {
      return { type: 'leaderboard', params: qp };
    }

    // /app/messages (and web's full-screen /chat)
    if (appParts[0] === 'messages' || appParts[0] === 'chat') {
      return { type: 'messages', params: qp };
    }

    // /app/communities/join/:code  — checked before the slug form below
    if (appParts[0] === 'communities' && appParts[1] === 'join' && appParts[2]) {
      return { type: 'communityInvite', params: { code: appParts[2], ...qp } };
    }

    // /app/communities/:slug
    if (appParts[0] === 'communities' && appParts[1]) {
      return { type: 'community', params: { slug: appParts[1], ...qp } };
    }

    // /app/stores/:storeId — with ?listing= it is one item, without it the shop
    if (appParts[0] === 'stores' && appParts.length === 1) {
      return { type: 'stores', params: qp };
    }
    if (DIGITAL_PURCHASES_ENABLED && appParts[0] === 'stores' && isShortKey(appParts[2])) {
      return { type: 'listing', params: { storeId: appParts[1], ...qp, listing: appParts[2] } };
    }
    if (DIGITAL_PURCHASES_ENABLED && appParts[0] === 'stores' && appParts[1]) {
      return qp.listing
        ? { type: 'listing', params: { storeId: appParts[1], ...qp } }
        : { type: 'store', params: { storeId: appParts[1], ...qp } };
    }

    // /app/fractions
    if (appParts[0] === 'fractions') {
      return { type: 'fractions', params: qp };
    }

    // /app/agents
    if (appParts[0] === 'agents') {
      return { type: 'agents', params: qp };
    }

    // /app/launchpad, /app/launchpad/create and /app/launchpad/:mintId
    if (appParts[0] === 'launchpad') {
      if (appParts[1] === 'create') return { type: 'launchpadCreate', params: qp };
      return appParts[1]
        ? { type: 'launchpadCoin', params: { mintId: appParts[1], ...qp } }
        : { type: 'launchpad', params: qp };
    }

    // /app/events/:eventNumber
    if (appParts[0] === 'events' && appParts[1]) {
      return { type: 'event', params: { eventNumber: appParts[1], ...qp } };
    }

    // /arcade/:slug and /arcade — checked before the single-segment profile
    // branch below, which would otherwise report the grid as the user @arcade.
    if (pathParts[0] === 'arcade') {
      if (pathParts[1] === 'kings-gambit' && pathParts[2] === 'online') {
        return { type: 'arcadeChessOnline', params: qp };
      }
      return pathParts[1]
        ? { type: 'arcadeGame', params: { slug: pathParts[1], ...qp } }
        : { type: 'arcade', params: qp };
    }

    // /creators — the creator application
    if (pathParts[0] === 'creators' && pathParts.length === 1) {
      return { type: 'creators', params: qp };
    }

    // /cinema, /cinema/film/:id, /cinema/series/:id
    if (pathParts[0] === 'cinema') {
      return pathParts[2]
        ? { type: 'film', params: { filmType: pathParts[1], filmId: pathParts[2], ...qp } }
        : { type: 'cinema', params: qp };
    }

    // Prize draws are gone: old links open the arcade.
    if (pathParts[0] === 'raffle' && pathParts.length === 1) {
      return { type: 'arcade', params: qp };
    }

    if (pathParts[0] === 'creator' && pathParts[1] === 'gallery') {
      return { type: 'creatorGallery', params: { id: pathParts[2], commentId: qp.comment, ...qp } };
    }

    // /creator/flow and /creator/flow/:id
    if (pathParts[0] === 'creator' && pathParts[1] === 'flow') {
      return pathParts[2]
        ? { type: 'creatorFlow', params: { id: pathParts[2], ...qp } }
        : { type: 'creatorFlows', params: qp };
    }

    // Legacy: /stream/:videoId
    if (pathParts[0] === 'stream' && pathParts[1]) {
      return { type: 'stream', params: { videoId: pathParts[1] } };
    }
    
    // Legacy: /feeds/:postId
    if (pathParts[0] === 'feeds' && pathParts[1]) {
      return { type: 'feed', params: { postId: pathParts[1] } };
    }

    // Short post URL: /posts/:tokenId, /posts/:tokenId/b/:commentId
    if (pathParts[0] === 'posts' && pathParts[1]) {
      const c = pathParts[2] === 'b' ? pathParts[3] : undefined;
      return { type: 'post', params: { tokenId: pathParts[1], ...(c ? { c } : {}), ...qp } };
    }

    // /bounty/:jobNumber (the /edit form is the edit screen, not the bounty)
    if (pathParts[0] === 'bounty' && pathParts[1] && !pathParts[2]) {
      return { type: 'bounty', params: { jobId: pathParts[1], ...qp } };
    }

    // Profile: /:username, /@:username or /:name.eth (single segment). Shares
    // the reserved list and the dot rule with getStateFromPath above — this
    // used to exclude 'app' and nothing else, so it reported /arcade as the
    // user @arcade.
    if (isWrapUpPath(pathParts)) return { type: 'wrap-up', params: { name: stripHandleAt(pathParts[0]) } };

    const byHandle = handlePostLink(pathParts);
    if (byHandle) {
      return { type: 'post', params: { tokenId: byHandle.slug, by: byHandle.handle, ...qp } };
    }

    const profileSegment = pathParts.length === 1 ? stripHandleAt(pathParts[0]) : '';
    if (profileSegment && couldBeProfileSegment(profileSegment, RESERVED_PREFIXES)) {
      return { type: 'profile', params: { username: profileSegment } };
    }
    
    // Fallback
    return {
      type: pathParts[0] || 'unknown',
      params: qp,
    };
  } catch (error) {
    logger.error('Failed to parse deep link', { url, error });
    return null;
  }
};

export default linkingConfig;
