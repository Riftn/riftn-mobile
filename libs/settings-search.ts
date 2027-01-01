/**
 * Settings search — the index, the matcher and the jump.
 *
 * Mirrors web's `src/lib/settings-search.ts` (dehubweb). Picking a result
 * switches to the tab the setting lives in, scrolls that section into view and
 * flashes it, so the answer to "where is that?" is the setting itself rather
 * than the tab it happens to be on.
 *
 * The index is a static list: only the open tab is mounted, so there is
 * nothing to scan in the other seven. Every `anchor` must match a
 * `<SettingsAnchor id="...">` in a panel — a test reads the panels and fails
 * if one goes missing.
 *
 * Matching runs against the row's translated label, its English label and a
 * keyword list, so it behaves the same in every language and needs no new
 * i18n keys. Several entries may share one anchor when a section holds more
 * than one setting worth finding by name (Auto-play and Data Saver both live
 * under Media); the label is what the reader sees, the anchor is where they
 * land.
 *
 * The reveal half is a module singleton rather than a context: there is one
 * settings screen at a time, and the screen that needs to trigger a jump is
 * the same one that renders the provider would have to be.
 */
import type { TFunction } from 'i18next';
import { isChristmasDecorSeason } from './christmasDecor';

export interface SettingsSearchEntry {
  /** Tab key in AccountSettingsScreen. */
  tab: string;
  /** Matches a `<SettingsAnchor id>` in that tab's panel. */
  anchor: string;
  /** English label, and the fallback for `labelKey`. */
  label: string;
  /** i18n key the section or row renders with, if it has one. */
  labelKey?: string;
  /** Extra English terms people search for instead of the label. */
  keywords?: string;
  /** Rows that only exist part of the year: no hit while this is false. */
  shown?: () => boolean;
}

export const SETTINGS_SEARCH_INDEX: SettingsSearchEntry[] = [
  // Profile
  { tab: 'profile', anchor: 'profile-settings', label: 'Profile', labelKey: 'settings.profileSettings', keywords: 'edit avatar picture display name username bio' },
  { tab: 'profile', anchor: 'profile-settings', label: 'Social Links', labelKey: 'settings.socialLinks', keywords: 'twitter x instagram tiktok youtube discord telegram' },
  { tab: 'profile', anchor: 'badge-museum', label: 'Badge Museum', labelKey: 'badgeMuseum.title', keywords: 'badges milestones museum medals trophies achievements show on my profile hide view my badges progress' },
  { tab: 'profile', anchor: 'account-type', label: 'Account type', labelKey: 'accountType.title', keywords: 'personal creator business category contact email professional brand shop' },
  { tab: 'profile', anchor: 'github-link', label: 'GitHub', keywords: 'github git code developer connect verify link account' },
  { tab: 'profile', anchor: 'daily-allowance', label: 'Daily allowance', labelKey: 'dailyAllowance.title', keywords: 'posts home feed left today uploads replays storage gb limit quota reset badge tier' },
  { tab: 'profile', anchor: 'sign-in', label: 'Ways to sign in', labelKey: 'settings.signInWays.title', keywords: 'phone number telegram email backup locked out login log in sign in code password without wallet' },
  { tab: 'profile', anchor: 'ens',label: 'ENS name', labelKey: 'settings.ensHandle', keywords: 'ens domain eth alias verified handle' },
  { tab: 'profile', anchor: 'fediverse', label: 'Fediverse', labelKey: 'fediverse.title', keywords: 'mastodon activitypub federation handle follow decentralised' },
  { tab: 'profile', anchor: 'connected-apps', label: 'Connected apps', labelKey: 'mastodonApps.connectedTitle', keywords: 'mastodon ivory tusky elk ice cubes apps sign in signed in oauth revoke remove access' },
  { tab: 'profile', anchor: 'stream-key', label: 'Stream key', labelKey: 'settings.streamKey.section', keywords: 'obs encoder rtmp stream key ingest server xbox twitch aircast go live broadcast' },
  { tab: 'profile', anchor: 'twitch-mirror', label: 'Twitch mirroring', labelKey: 'twitchMirror.title', keywords: 'twitch mirror relay console xbox ps5 playstation aircast automatic stream broadcast' },
  { tab: 'profile', anchor: 'your-content', label: 'Your Content', labelKey: 'settings.yourContent', keywords: 'videos saved posts drafts library' },
  { tab: 'profile', anchor: 'profiles', label: 'Profiles', labelKey: 'settings.profiles', keywords: 'accounts switch add account multiple' },
  { tab: 'profile', anchor: 'delete-account', label: 'Delete account', labelKey: 'accountDeletion.title', keywords: 'delete remove close erase account data personal information' },
  { tab: 'profile', anchor: 'subscription-plans', label: 'Create a subscription plan', labelKey: 'monetization.createPlanAction', keywords: 'subscriptions subs plan members paid monthly price fans earn' },
  { tab: 'profile', anchor: 'creator', label: 'Creator', labelKey: 'commandCentre.creator', keywords: 'creator studio create image video song music 3d generate' },

  // Appearance
  { tab: 'appearance', anchor: 'theme', label: 'Theme', labelKey: 'settings.theme', keywords: 'minimal look style dark black square flat cosmic hazy nights swarms lava lamp winter war osaka jungle background animated' },
  { tab: 'appearance', anchor: 'auto-translate', label: 'Auto-translate', labelKey: 'autoTranslate.title', keywords: 'translate auto-translate automatic off on original language translation' },
  { tab: 'appearance', anchor: 'read-languages', label: 'Don\'t translate these languages', labelKey: 'readLanguages.title', keywords: 'languages i read translate auto-translate skip don\'t translate original languages read speak fluent' },
  { tab: 'appearance', anchor: 'feed-separator', label: 'Bento cards', labelKey: 'settings.feedSeparatorBento', keywords: 'bento cards line divider separator borders spacing posts feed chat messages inbox plain list' },
  { tab: 'appearance', anchor: 'feed-post-backgrounds', label: 'Post backgrounds in feeds', labelKey: 'feedPostBg.title', keywords: 'post background backdrop text posts home feed profile colour wallpaper' },
  { tab: 'appearance', anchor: 'double-tap-reaction', label: 'Double tap reaction', labelKey: 'settings.doubleTapReaction', keywords: 'double tap reaction heart love like emoji quick react posts shorts' },
  { tab: 'appearance', anchor: 'share-icon', label: 'Share icon', labelKey: 'settings.shareIcon', keywords: 'share button classic distribute' },
  { tab: 'appearance', anchor: 'bottom-bar-colour', label: 'Bottom bar colour', labelKey: 'settings.navBarColour', keywords: 'bottom bar nav navigation menu tab bar gold golden colour color glow yellow' },
  { tab: 'appearance', anchor: 'bottom-bar-icons', label: 'Bottom bar icons', labelKey: 'settings.navIcons', keywords: 'navigation bar menu arrange order reorder move sort drag icons buttons' },
  { tab: 'appearance', anchor: 'bottom-bar-fives', label: 'Bottom bar moves five buttons per swipe', labelKey: 'settings.navFives', keywords: 'navigation bar menu scroll swipe page snap five 5 at a time' },
  { tab: 'appearance', anchor: 'bottom-bar-shrink', label: 'Shrink bottom bar on scroll', labelKey: 'settings.navShrink', keywords: 'navigation fold collapse small compact home button scrolling' },
  { tab: 'appearance', anchor: 'bottom-bar-middle', label: 'Middle button', labelKey: 'settings.navCentre', keywords: 'bottom bar middle centre center button plus create camera photo icon' },
  { tab: 'appearance', anchor: 'post-landing', label: 'After you post', labelKey: 'settings.postLanding', keywords: 'animation post ghost morph pill drop motion' },
  { tab: 'appearance', anchor: 'chat-text-size', label: 'Chat text size', labelKey: 'settings.chatTextSize', keywords: 'font size bigger larger text zoom accessibility vision read chat messages small' },
  { tab: 'appearance', anchor: 'chat-people-colours', label: 'Colours in Public Chat', labelKey: 'chatBubble.publicTitle', keywords: 'chat colour color names bubbles people everyone automatic public global general my own pick violet blue teal green pink orange' },
  { tab: 'appearance', anchor: 'chat-own-bubble', label: 'Bubbles for my messages in Public Chat', labelKey: 'settings.chatOwnBubble', keywords: 'chat bubble own messages mine general public global colour highlight box card' },
  { tab: 'appearance', anchor: 'chat-delete-choice', label: 'When you delete a message', labelKey: 'settings.chatDeleteChoice', keywords: 'delete message chat dm remove for me everyone both remember choice ask' },
  { tab: 'appearance', anchor: 'chat-reaction-style', label: 'Reactions in chat', labelKey: 'settings.chatReactionStyle', keywords: 'reaction emoji animation motion fly pop burst off chat dm live moving animate' },
  { tab: 'appearance', anchor: 'christmas-decor', label: 'Christmas decorations', labelKey: 'settings.christmasDecor', keywords: 'xmas holiday festive december snow lights decor', shown: isChristmasDecorSeason },
  { tab: 'appearance', anchor: 'shorts', label: 'Show Shorts', labelKey: 'settings.shortsEnabled', keywords: 'shorts tab hide short videos' },
  { tab: 'appearance', anchor: 'messages-pills', label: 'Pill tabs in Messages', labelKey: 'settings.messagesPills', keywords: 'messages inbox chat list tabs pills chips filled black white round unread badge count redesign clean' },
  { tab: 'appearance', anchor: 'theme-color', label: 'Theme Color', labelKey: 'settings.themeColor', keywords: 'hue colour color accent brand rainbow tint' },
  { tab: 'appearance', anchor: 'arrival-look', label: 'Loading screen', labelKey: 'settings.arrivalLook.title', keywords: 'after you sign in login welcome animation rift trace picture frame orbit arrival loading profile photo' },
  { tab: 'appearance', anchor: 'dim-lights', label: 'Dim Lights', labelKey: 'settings.dimLights', keywords: 'brightness blue light night filter' },
  { tab: 'appearance', anchor: 'language', label: 'Language', labelKey: 'settings.language', keywords: 'translate locale english' },
  { tab: 'appearance', anchor: 'menu-layout', label: 'Menu layout', labelKey: 'settings.menuLayout', keywords: 'menu tabs sections folders groups categories buttons icons grid organise layout' },
  { tab: 'appearance', anchor: 'tap-vibration', label: 'Vibration on taps', labelKey: 'settings.tapVibration', keywords: 'vibration vibrate haptic haptics buzz feedback bottom bar menu tap touch' },
  { tab: 'appearance', anchor: 'default-feed', label: 'Default feed', labelKey: 'settings.defaultFeed', keywords: 'home shorts videos images music audio live open start tab layout' },
  { tab: 'appearance', anchor: 'feed-toggles', label: 'Reset feed filters', labelKey: 'settings.feedToggles', keywords: 'filters sort default remember clear' },
  { tab: 'appearance', anchor: 'media', label: 'Media', labelKey: 'settings.media', keywords: 'video images playback' },
  { tab: 'appearance', anchor: 'media', label: 'Auto-play', labelKey: 'settings.autoPlay', keywords: 'autoplay play automatically' },
  { tab: 'appearance', anchor: 'media', label: 'Data Saver', labelKey: 'settings.dataSaver', keywords: 'bandwidth mobile data quality' },
  { tab: 'appearance', anchor: 'media', label: 'High quality images', labelKey: 'settings.highQualityImages', keywords: 'resolution sharp' },
  { tab: 'appearance', anchor: 'media', label: 'Playback Speed Per Channel', labelKey: 'settings.channelSpeed', keywords: 'speed rate' },

  // Notifications
  { tab: 'notifications', anchor: 'master-controls', label: 'Master controls', labelKey: 'settings.masterControls', keywords: 'push in-app enable disable all' },
  { tab: 'notifications', anchor: 'notify-read-button', label: 'Mark all read button', labelKey: 'notifications.readButton', keywords: 'clear all notifications thumb double check left right' },
  { tab: 'notifications', anchor: 'muted-notification-accounts', label: 'Muted accounts', labelKey: 'notifications.mutedAccounts', keywords: 'alerts unmute silence muted users accounts' },
  { tab: 'notifications', anchor: 'notify-engagement', label: 'Engagement', labelKey: 'settings.categoryEngagement', keywords: 'likes reactions comments replies' },
  { tab: 'notifications', anchor: 'notify-liked-request-completion', label: 'Notify me when a liked request is completed.', labelKey: 'settings.notifyLikedRequestCompletion', keywords: 'build feature shipped request alert' },
  { tab: 'notifications', anchor: 'private-message-push-only', label: 'Private messages: push only', labelKey: 'settings.privateMessagePushOnly', keywords: 'direct message dm alerts inbox history' },
  { tab: 'notifications', anchor: 'notify-event-reminders', label: 'Event reminders', labelKey: 'settings.eventReminders', keywords: 'events calendar remind' },
  { tab: 'notifications', anchor: 'notify-social', label: 'Social', labelKey: 'settings.categorySocial', keywords: 'followers mentions tagged' },
  { tab: 'notifications', anchor: 'notify-monetization', label: 'Earnings', labelKey: 'settings.categoryEarnings', keywords: 'tips subscriptions ppv sales' },
  { tab: 'notifications', anchor: 'notify-content', label: 'Content', labelKey: 'settings.categoryContent', keywords: 'livestream milestones announcements' },
  { tab: 'notifications', anchor: 'chat', label: 'Chat', labelKey: 'settings.chatSection', keywords: 'buy bot messages' },
  { tab: 'notifications', anchor: 'chat', label: 'Public chat', labelKey: 'settings.publicChatAlerts', keywords: 'public chat room global alerts rate limit per hour raid spam' },
  { tab: 'notifications', anchor: 'quiet-hours', label: 'Quiet Hours', labelKey: 'settings.quietHours', keywords: 'silence mute schedule night' },
  { tab: 'notifications', anchor: 'notification-filters', label: 'Filter notifications', labelKey: 'notificationFilters.title', keywords: 'filter strangers new accounts spam followers people you follow mute' },

  // Privacy
  { tab: 'privacy', anchor: 'account-visibility', label: 'Account Visibility', labelKey: 'settings.accountVisibility', keywords: 'private account lock approve requests' },
  { tab: 'privacy', anchor: 'account-visibility', label: 'Hide badge and balance', labelKey: 'settings.hideBadgeAndBalance' },
  { tab: 'privacy', anchor: 'post-visibility', label: 'Post Visibility', labelKey: 'settings.postVisibility', keywords: 'default public private posts license licence creative commons cc copyright reuse' },
  { tab: 'privacy', anchor: 'default-profile-tab', label: 'Default profile tab', labelKey: 'settings.defaultProfileTab', keywords: 'landing tab visitors profile open first' },
  { tab: 'privacy', anchor: 'default-profile-view', label: 'Profile posts layout', labelKey: 'settings.defaultProfileView', keywords: 'grid list view layout profile posts tiles visitors' },
  { tab: 'privacy', anchor: 'reader-profile-view', label: 'Open other profiles as', labelKey: 'settings.readerProfileView', keywords: 'grid list view layout other profiles open everyone' },
  { tab: 'privacy', anchor: 'show-online', label: "Show when I'm online", labelKey: 'settings.showOnline', keywords: 'online status presence green dot active messages' },
  { tab: 'privacy', anchor: 'show-last-seen', label: 'Show when I was last seen', labelKey: 'settings.showLastSeen', keywords: 'last seen active ago online status privacy son görülme son görünme görülme ultima vez visto vu dernière connexion laatst gezien آخر ظهور' },
  { tab: 'privacy', anchor: 'show-listening', label: "Show what I'm listening to", labelKey: 'settings.showListening', keywords: 'listening now playing music song radio spotify listen along dinliyor şu an çalan escuchando écoute luistert يستمع' },
  { tab: 'privacy', anchor: 'live-entrance', label: 'Announce me when I join a live', labelKey: 'liveOverlay.fx.announceMe', keywords: 'live entrance greet stream join privacy' },
  { tab: 'privacy', anchor: 'auto-chapters', label: 'Automatic chapters on my videos', labelKey: 'settings.autoChapters', keywords: 'chapters video timestamps parts sections' },
  { tab: 'privacy', anchor: 'tip-name', label: 'Show my name when I tip', labelKey: 'settings.showTipName', keywords: 'tips tipping anonymous name hide private someone' },
  { tab: 'privacy', anchor: 'tv-tips', label: 'Tip straight from my TV', labelKey: 'settings.tvTips', keywords: 'tv television tip tips tipping remote daily limit bahşiş televizyon propina televisión pourboire télé fooi تلفاز إكرامية' },
  { tab: 'privacy', anchor: 'show-likes', label: 'Show my likes to everyone', labelKey: 'settings.showLikes', keywords: 'likes liked posts thumbs up hearts profile tab public private hide' },
  { tab: 'privacy', anchor: 'show-replies', label: 'Show my replies on my profile', labelKey: 'settings.showReplies', keywords: 'replies reply comments posts profile tab public private hide' },
  { tab: 'privacy', anchor: 'show-visits', label: 'Show my name when I visit a profile', labelKey: 'settings.showVisits', keywords: 'show me in profile visitors visits visitors premium profile name viewed public private hide' },
  { tab: 'privacy', anchor: 'profile-cards', label: 'Show my streamer level', labelKey: 'profileCards.level', keywords: 'streamer level xp streak cards stream pet profile hide remove yayıncı seviye ilk ışık evcil yavru tok' },
  { tab: 'privacy', anchor: 'profile-cards', label: 'Show my books', labelKey: 'profileCards.books', keywords: 'books book writer author chapters profile row hide show libros livres boeken kitap kitaplar كتب' },
  { tab: 'privacy', anchor: 'show-dislikes', label: 'Show my dislikes to everyone', labelKey: 'settings.showDislikes', keywords: 'dislikes thumbs down disliked posts profile tab public private' },
  { tab: 'privacy', anchor: 'ai-scraping', label: 'Allow AI training', labelKey: 'settings.aiScraping.label', keywords: 'ai scraping training llm crawler bot noai' },
  { tab: 'privacy', anchor: 'follower-visibility', label: 'Follower Visibility', labelKey: 'settings.followerVisibilitySection', keywords: 'followers following hide counts list who follows me who i follow private' },
  { tab: 'privacy', anchor: 'profile-visibility', label: 'Profile Visibility', labelKey: 'settings.profileVisibility', keywords: 'new member welcome' },
  { tab: 'privacy', anchor: 'account-security', label: 'Account Security', labelKey: 'settings.accountSecurity', keywords: 'two-factor 2fa mfa security tv sign in biometric fingerprint face id wallet unlock android passkey' },
  { tab: 'privacy', anchor: 'account-security', label: 'Cold wallet', labelKey: 'coldWallet.title', keywords: 'cold outside external hardware wallet ledger trezor safepal metamask link recover recovery lost account code eth billetera fria' },
  { tab: 'privacy', anchor: 'account-security', label: 'Linked wallets', labelKey: 'linkedWallets.title', keywords: 'linked several multiple wallets combine count tokens leaderboard rank badge ledger metamask' },
  { tab: 'privacy', anchor: 'account-security', label: 'Active sessions', labelKey: 'settings.activeSessions', keywords: 'devices logged in revoke' },
  { tab: 'privacy', anchor: 'account-security', label: 'Blocked accounts', labelKey: 'settings.blockedAccounts', keywords: 'block unblock mute not interested fewer hidden' },
  { tab: 'privacy', anchor: 'account-security', label: 'Close friends', labelKey: 'stories.closeFriends', keywords: 'close friends story stories audience list who can see' },
  { tab: 'privacy', anchor: 'account-security', label: 'Muted words', labelKey: 'keywordFilters.title', keywords: 'filter keyword word phrase hide spoiler mute' },
  { tab: 'privacy', anchor: 'your-data', label: 'Your Data', labelKey: 'settings.yourData', keywords: 'export download import gdpr' },

  // Content
  { tab: 'content', anchor: 'post-settings', label: 'Posting chain', labelKey: 'settings.postingChain', keywords: 'post settings mint blockchain network base bnb ethereum solana database default post visibility auto-save drafts' },
  { tab: 'content', anchor: 'content-filtering', label: 'Content Filtering', labelKey: 'settings.contentFiltering', keywords: 'filter' },
  { tab: 'content', anchor: 'content-filtering', label: 'Show Mature Content', labelKey: 'settings.matureContent', keywords: 'nsfw adult sensitive explicit' },
  { tab: 'content', anchor: 'content-filtering', label: 'Show stories on Home', labelKey: 'settings.showStories', keywords: 'moments stories hide shelf hikaye hikâyeler' },
  { tab: 'content', anchor: 'content-filtering', label: "Show What’s on today?", labelKey: 'settings.todayBar', keywords: "what's on today whats bar background show restore hide home composer" },
  { tab: 'content', anchor: 'content-filtering', label: 'Hide Watched Videos', labelKey: 'settings.hideWatched', keywords: 'seen history' },
  { tab: 'content', anchor: 'content-filtering', label: 'Skip Sponsors And Intros', labelKey: 'settings.skipSegments', keywords: 'sponsorblock ads intro' },

  // Messages
  { tab: 'messages', anchor: 'dm-access', label: 'Direct Message Access', labelKey: 'settings.directMessageAccess', keywords: 'who can message fee do not disturb dnd allow dms' },
  { tab: 'messages', anchor: 'dm-access', label: 'Who can call me', labelKey: 'settings.whoCanCall', keywords: 'call calls calling voice video ring block chosen people list allow nobody' },
  { tab: 'messages', anchor: 'dm-access', label: 'Call ringtone', labelKey: 'ringtone.title', keywords: 'ring tone sound call melody song music upload vibrate incoming' },
  { tab: 'messages', anchor: 'free-dm-access', label: 'Free DM Access List', labelKey: 'screens.freeDmAccessList', keywords: 'bypass fee list free add remove username' },
  { tab: 'messages', anchor: 'message-preferences', label: 'Show status bar', labelKey: 'notes.showStatusBar', keywords: 'restore hidden statuses' },
  { tab: 'messages', anchor: 'message-preferences', label: 'Bubble colour for all chats', labelKey: 'chatBubble.allTitle', keywords: 'chat bubble colour color message private dm violet blue teal green pink orange' },
  { tab: 'messages', anchor: 'message-preferences', label: 'Suggested replies', labelKey: 'settings.smartReplies', keywords: 'ai smart reply drafts orb suggestions' },
  { tab: 'messages', anchor: 'message-preferences', label: 'Preferences', labelKey: 'settings.preferences', keywords: 'encryption' },
  { tab: 'team', anchor: 'team', label: 'Team', labelKey: 'teamAccess.title', keywords: 'team members helpers manager assistant staff admin editor contributor roles permissions share account delegate access invite agency social media manager' },

  // Assets
  { tab: 'assets', anchor: 'assets', label: 'Assets', labelKey: 'settings.assets', keywords: 'wallet address balance dhb gas earnings export private key back up backup recovery phrase seed words' },
  { tab: 'assets', anchor: 'assets', label: 'Solana wallet', labelKey: 'settings.solanaWallet', keywords: 'solana sol phantom connect disconnect unlink tips payments' },
  { tab: 'assets', anchor: 'fractions', label: 'Fractions', labelKey: 'settings.fractionsOwn', keywords: 'shares owned' },
  { tab: 'assets', anchor: 'owned-usernames', label: 'Owned Usernames', labelKey: 'settings.usernamesOwn', keywords: 'handles marketplace' },
  { tab: 'assets', anchor: 'offers-made', label: 'Offers Made', labelKey: 'settings.offersMade', keywords: 'bids offers' },
  { tab: 'multipost', anchor: 'multipost', label: 'Multi-posting', labelKey: 'multiPost.title', keywords: 'cross post crosspost share x twitter youtube facebook instagram tiktok linkedin threads pinterest reddit schedule credits' },

  // Support
  { tab: 'support', anchor: 'support', label: 'Support', labelKey: 'settings.support', keywords: 'report bug help terms privacy policy rate review' },
  { tab: 'support', anchor: 'about', label: 'About', labelKey: 'settings.about', keywords: 'version build' },
];

export interface SettingsSearchHit extends SettingsSearchEntry {
  /** The label as the reader sees it, in their language. */
  displayLabel: string;
}

/**
 * Rank matches so the closest label wins: a label that starts with the query
 * beats one that merely contains it, and both beat a keyword-only hit.
 */
export function searchSettings(query: string, t: TFunction, limit = 8): SettingsSearchHit[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [];
  const terms = trimmed.split(/\s+/).filter(Boolean);
  // Built once per search, not once per label of every row.
  const wordStart = new RegExp(`\\b${escapeRegExp(trimmed)}`);

  const scored: { hit: SettingsSearchHit; score: number; order: number }[] = [];

  SETTINGS_SEARCH_INDEX.forEach((entry, order) => {
    if (entry.shown && !entry.shown()) return;
    const displayLabel = entry.labelKey ? t(entry.labelKey, entry.label) : entry.label;
    const labels = [String(displayLabel).toLowerCase(), entry.label.toLowerCase()];
    const haystack = `${labels.join(' ')} ${(entry.keywords ?? '').toLowerCase()}`;

    // Every word typed has to land somewhere, so "message fee" does not match
    // every row with "message" in it.
    if (!terms.every((term) => haystack.includes(term))) return;

    // Keyword-only hit: the whole phrase beats the same words scattered about.
    let score = new RegExp(`\\b${escapeRegExp(trimmed)}\\b`).test((entry.keywords ?? '').toLowerCase()) ? 3.5 : 4;
    for (const label of labels) {
      if (label === trimmed) score = Math.min(score, 0);
      else if (label.startsWith(trimmed)) score = Math.min(score, 1);
      else if (wordStart.test(label)) score = Math.min(score, 2);
      else if (label.includes(trimmed)) score = Math.min(score, 3);
    }

    scored.push({ hit: { ...entry, displayLabel: String(displayLabel) }, score, order });
  });

  return scored
    .sort((a, b) => a.score - b.score || a.order - b.order)
    .slice(0, limit)
    .map((s) => s.hit);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* ------------------------------------------------------------------------ */
/* Reveal                                                                    */
/* ------------------------------------------------------------------------ */

export interface SettingsHighlight {
  anchor: string;
  /** Bumped on every reveal so picking the same row twice re-runs the flash. */
  nonce: number;
}

type Scroller = { scrollTo: (options: { y: number; animated?: boolean }) => void } | null;
type Listener = (highlight: SettingsHighlight | null) => void;

/** How long the flash stays up. */
export const SETTINGS_HIGHLIGHT_MS = 2000;
/**
 * How long a pending jump waits for its section to lay out. The panel it lives
 * in only mounts after the tab switch, and some panels fetch first.
 */
const WAIT_MS = 6000;

type MeasureAnchor = (done: (y: number) => void) => void;
const positions = new Map<string, { y: number; measure?: MeasureAnchor }>();
let requestId = 0;
const listeners = new Set<Listener>();
let scroller: Scroller = null;
let pending: { anchor: string; until: number } | null = null;
let highlight: SettingsHighlight | null = null;
let nonce = 0;
let clearTimer: ReturnType<typeof setTimeout> | null = null;

function publish(next: SettingsHighlight | null) {
  highlight = next;
  listeners.forEach((listener) => listener(next));
}

function jump(anchor: string): boolean {
  const position = positions.get(anchor);
  const owner = scroller;
  if (!position || !owner) return false;
  const request = ++requestId;
  const move = (y: number) => {
    if (request !== requestId || owner !== scroller || !positions.has(anchor)) return;
    owner.scrollTo({ y: Math.max(0, y - 12), animated: true });
    if (clearTimer) clearTimeout(clearTimer);
    nonce += 1;
    publish({ anchor, nonce });
    clearTimer = setTimeout(() => {
      clearTimer = null;
      publish(null);
    }, SETTINGS_HIGHLIGHT_MS);
  };
  if (position.measure) position.measure(move);
  else move(position.y);
  return true;
}

/** The panel's ScrollView, so a jump knows what to scroll. */
export function setSettingsScroller(next: Scroller) {
  scroller = next;
}

/** A section reports where it sits inside the current panel. */
export function registerSettingsAnchor(anchor: string, y: number, measure?: MeasureAnchor) {
  positions.set(anchor, { y, measure });
  if (pending && pending.anchor === anchor && Date.now() < pending.until) {
    pending = null;
    jump(anchor);
  }
}

export function unregisterSettingsAnchor(anchor: string) {
  positions.delete(anchor);
}

/**
 * Scroll one setting into view and flash it. Safe to call straight after
 * switching tab — the jump waits for the section to lay out.
 */
export function revealSetting(anchor: string) {
  cancelPendingSettingsReveal();
  if (jump(anchor)) return;
  pending = { anchor, until: Date.now() + WAIT_MS };
}

export function cancelPendingSettingsReveal() {
  requestId++;
  pending = null;
}

/** Dropped when the settings screen unmounts so nothing leaks into the next. */
export function resetSettingsReveal() {
  positions.clear();
  scroller = null;
  pending = null;
  if (clearTimer) clearTimeout(clearTimer);
  clearTimer = null;
  publish(null);
}

export function subscribeSettingsHighlight(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSettingsHighlight(): SettingsHighlight | null {
  return highlight;
}
