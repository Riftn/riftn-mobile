/**
 * Device-local app preferences — mobile counterpart of web's preference
 * contexts (`AutoplayContext`, `AnimationsContext`, `ShortsEnabledContext`,
 * `ThemeContext` dim lights, `use-buy-bot-hidden`) plus the localStorage-backed
 * quiet-hours block in web's SettingsPage.
 *
 * Storage keys are copied verbatim from web so a value written by one client
 * means the same thing on the other if these ever move to a synced store.
 * Today they are device-local on both clients (AsyncStorage here,
 * localStorage there) and deliberately NOT sent to the server — they describe
 * this device, not the account.
 *
 * `useDataSaver` stays in its own module: it also listens to NetInfo, which
 * none of these need.
 */
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isAppThemeName, type AppThemeName } from '../theme/colors';
import { isPostLandingStyle, type PostLandingStyle } from '../libs/postLandingStyle';
import { isFeedSeparator, type FeedSeparator } from '../libs/feedSeparator';
import { isShareIconStyle, type ShareIconStyle } from '../libs/shareIconStyle';
import { DEFAULT_MENU_LAYOUT, isMenuLayout, type MenuLayout } from '../libs/menuLayout';
import { isChatColourMode, type ChatColourMode } from '../libs/chat-people-colours';
import { CHAT_TEXT_SCALE, isChatTextSize, type ChatTextSize } from '../libs/chatTextSize';
import { isChatDeleteChoice, type ChatDeleteChoice } from '../libs/chatDeleteChoice';
import { isChatReactionStyle, type ChatReactionStyle } from '../libs/chatReactionStyle';
import { asReaction, isPositiveReaction, type PostReaction } from '../libs/reactions';
import { claimMinimalLaunch } from '../libs/minimalBootGuard';
import { bootRevealed } from '../libs/bootReveal';
import { getDefaultChainId, loadDefaultChains, subscribeDefaultChain } from '../libs/defaultChain';

/** Web key names — see dehubweb src/contexts/*.tsx and src/hooks/use-buy-bot-hidden.ts. */
const KEYS = {
  theme: 'dehub.theme',
  autoplay: 'autoplay-videos',
  // Videos that start themselves always start silent, whatever the speaker
  // was last left on. Web's key name.
  autoplayMuted: 'autoplay-muted',
  animations: 'show-animations',
  shorts: 'shorts-enabled',
  dimLights: 'dehub.dimLights',
  dimStrength: 'dehub.dimStrength',
  buyBotHidden: 'dehub_hide_buy_bot',
  // Suggested replies in DMs. The x on the tray switches them off; the
  // Messages settings tab switches them back on. Web's key name.
  smartReplies: 'dehub_smart_replies',
  // Coaching suggestions in the comment composer ("Check my tone" and the
  // last step of a Common Ground reply). Web's key name.
  coach: 'dehub.coach.enabled',
  quietHoursEnabled: 'dehub_qh_enabled',
  quietHoursStart: 'dehub_qh_start',
  quietHoursEnd: 'dehub_qh_end',
  // Content tab. The three content-filter keys that used to sit here were
  // device-local switches that filtered nothing; the one real filter is the
  // account-level showMatureContent (see hooks/useMatureContent.ts).
  autoSaveDrafts: 'dehub_auto_save_drafts',
  postingChainId: 'dehub_posting_chain',
  // Hide watched videos in the feeds. Same key web writes, so the two clients
  // mean the same thing by it if these ever move to a synced store.
  hideWatched: 'feed-hide-watched',
  // Photo posts with a song mixed into Shorts. Web's key name.
  shortsPhotos: 'dehub.shortsPhotos',
  // Shorts show the whole picture instead of filling the phone. Web's key name.
  shortsWhole: 'dehub.shortsWhole',
  // Mature posts stay covered until tapped, even with Show Mature Content on.
  // Web's key name.
  matureWarning: 'dehub.matureWarning',
  // Skip crowdsourced sponsor reads and intros. Web's key, same meaning.
  skipSegments: 'skip-video-segments',
  geoBlockedCountries: 'dehub_geo_blocked',
  // Mirrors the post reactions bar so the like sits under a left thumb.
  // Web's key name.
  leftHanded: 'left-handed-mode',
  postLanding: 'dehub.postLanding',
  // Feed posts in bento cards or split by a thin line (libs/feedSeparator), web's key.
  feedSeparator: 'dehub.feedSeparator',
  // Post Share button glyph (libs/shareIconStyle), web's key.
  shareIconStyle: 'dehub.shareIconStyle',
  // Chat text size, web's key (lib/chat-text-size).
  chatTextSize: 'riftn.chat.textSize',
  // Saved answer to "Delete message?" (ask / me / everyone), web's key
  // (lib/chat-delete-choice).
  chatDeleteChoice: 'riftn.chat.deleteChoice',
  // How reactions move when they land in a chat (libs/chatReactionStyle), web's key.
  chatReactionStyle: 'riftn.chat.reactionStyle',
  // Theme Color per customisable theme, and the Brand palette. Web's keys and
  // value shapes (see theme/themeColor.ts).
  themeHues: 'dehub.themeHues',
  brandColors: 'dehub.brandColors',
  halloweenOptOut: 'dehub.halloween2026.optOut',
  // Your own lines in Public Chat on a bubble, web's key (lib/chat-own-bubble).
  chatOwnBubble: 'riftn.chat.ownBubble',
  // People's colours in Public Chat, web's key (lib/chat-people-colours).
  chatPeopleColours: 'riftn.chat.peopleColours',
  // Messages tabs as filled pills + round unread counts, web's key (lib/messages-pills).
  messagesPills: 'riftn.messages.pills',
  postHeart: 'riftn.posts.heart',
  // What a double tap on a post sends, web's key (lib/double-tap-reaction).
  doubleTapReaction: 'riftn.posts.doubleTapReaction',
  // Bottom bar look, web's keys (lib/nav-bar-style): 'theme' | 'gold' and 'plus' | 'camera'.
  navBarColour: 'riftn.nav.barColour',
  navShrink: 'riftn.nav.shrink',
  navFives: 'riftn.nav.fives',
  navCentre: 'riftn.nav.centre',
  // Groups switch at the top of Messages, web's key (lib/messages-groups).
  messagesGroups: 'riftn.messages.groups',
  // December snow intro on open (libs/christmasIntro), web's key.
  christmasIntro: 'riftn.christmasIntro',
  // Christmas decorations until 6 January (libs/christmasDecor), web's key.
  christmasDecor: 'riftn.christmasDecor',
  // Menu drawer grouping (libs/menuLayout), web's key.
  menuLayout: 'menu-layout',
} as const;

export type AppPrefKey = keyof typeof KEYS;

export interface AppPrefs {
  theme: AppThemeName;
  autoplay: boolean;
  autoplayMuted: boolean;
  animations: boolean;
  shorts: boolean;
  dimLights: boolean;
  dimStrength: number;
  buyBotHidden: boolean;
  smartReplies: boolean;
  coach: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: number;
  quietHoursEnd: number;
  autoSaveDrafts: boolean;
  postingChainId: number;
  hideWatched: boolean;
  shortsPhotos: boolean;
  shortsWhole: boolean;
  matureWarning: boolean;
  skipSegments: boolean;
  geoBlockedCountries: string[];
  leftHanded: boolean;
  /** How a new post of your own lands in the Home feed (libs/postLanding). */
  postLanding: PostLandingStyle;
  /** Feed posts in bento cards or split by a thin line (libs/feedSeparator). */
  feedSeparator: FeedSeparator;
  /** Post Share button glyph (libs/shareIconStyle). */
  shareIconStyle: ShareIconStyle;
  /** Size of text in every chat (libs/chatTextSize). */
  chatTextSize: ChatTextSize;
  /** Saved answer to "Delete message?": ask every time, or always for me / for everyone. */
  chatDeleteChoice: ChatDeleteChoice;
  /** How a reaction moves when it lands in a chat (libs/chatReactionStyle). */
  chatReactionStyle: ChatReactionStyle;
  /** How the menu drawer groups its pages (libs/menuLayout). */
  menuLayout: MenuLayout;
  themeHues: Record<string, number>;
  brandColors: string[];
  /** Picked a theme on Halloween 2026, so skip the Horror override (libs/halloweenOverride). */
  halloweenOptOut: boolean;
  /** Your own lines in Public Chat sit on a bubble, like private chats. Off by default. */
  chatOwnBubble: boolean;
  /** Public Chat: people's names or bubbles in their own colours. Null until picked: Colourful starts on bubbles, the rest off. */
  chatPeopleColours: ChatColourMode | null;
  /** Messages: filled pill tabs, round unread counts, no lit bar. Off by default. */
  messagesPills: boolean;
  /** Heart on posts, Shorts and comments, on by default; thumbs is the opt-out. */
  postHeart: boolean;
  /** The reaction a double tap on a post sends. Hold still opens the picker. */
  doubleTapReaction: PostReaction;
  /** Bottom bar in the theme's colours, or gold (rim, icons, glow). Theme by default. */
  navBarColour: 'theme' | 'gold' | 'badge';
  /** The bottom bar's middle Create button uses the theme default unless an icon was selected. */
  navShrink: boolean;
  /** A swipe on the bottom bar moves on to the next five buttons. */
  navFives: boolean;
  navCentre: 'theme' | 'plus' | 'camera' | 'riftn';
  /** Group, channel and community chats listed in Messages. On by default. */
  messagesGroups: boolean;
  /** December snow intro when the app opens (libs/christmasIntro). On by default. */
  christmasIntro: boolean;
  /** Christmas icons, hats, bow and lights on the nav (libs/christmasDecor). Off by default. */
  christmasDecor: boolean;
}

/** What a phone that never picked a theme wears once its preferences load. */
export const DEFAULT_THEME: AppThemeName = 'winter';

/** Set once the Winter Drops notice or the festive invite has shown (components/theme/WinterDefaultToastHost). */
export const WINTER_NOTICE_KEY = 'dehub.winterNotice';

/** Same defaults web falls back to when a key is absent. */
export const DEFAULT_APP_PREFS: AppPrefs = {
  // Only until storage answers, behind the launch cover; then DEFAULT_THEME.
  theme: 'system',
  // Feed playback waits for scrolling to settle and allocates only the
  // autoplay candidate, with a capped buffer. A saved opt-out still wins.
  autoplay: true,
  autoplayMuted: false,
  animations: true,
  shorts: true,
  dimLights: false,
  dimStrength: 50,
  buyBotHidden: false,
  // Off until the user turns it on in Settings > Messages. Only an explicit
  // "true" (written by the switch) keeps it on.
  smartReplies: false,
  coach: true,
  quietHoursEnabled: false,
  quietHoursStart: 22,
  quietHoursEnd: 8,
  autoSaveDrafts: true,
  // Until Settings stores a pick: BNB, or Base for a wallet that already held
  // Base tokens (libs/defaultChain).
  postingChainId: 56,
  hideWatched: false,
  shortsPhotos: true,
  shortsWhole: false,
  matureWarning: false,
  // Off by default: skipping a sponsor read is a decision about someone
  // else's income, so it is one the viewer makes deliberately rather than one
  // they discover has been made for them.
  skipSegments: false,
  geoBlockedCountries: [],
  leftHanded: false,
  postLanding: 'ghost',
  feedSeparator: 'bento',
  shareIconStyle: 'classic',
  chatTextSize: 'default',
  chatDeleteChoice: 'ask',
  chatReactionStyle: 'fly',
  menuLayout: DEFAULT_MENU_LAYOUT,
  themeHues: {},
  brandColors: [],
  halloweenOptOut: false,
  chatOwnBubble: false,
  chatPeopleColours: null,
  messagesPills: false,
  postHeart: true,
  doubleTapReaction: 'love',
  navBarColour: 'theme',
  navShrink: false,
  navFives: false,
  navCentre: 'theme',
  messagesGroups: true,
  christmasIntro: true,
  christmasDecor: false,
};

let cache: AppPrefs = { ...DEFAULT_APP_PREFS };
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => {
    try { l(); } catch { /* a bad listener must not stop the rest */ }
  });
}

function parseBool(raw: string | null, fallback: boolean): boolean {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return fallback;
}

function parseNum(raw: string | null, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

let initialised = false;
/** True while the theme on screen is the default rather than a pick. */
let themeIsDefault = false;
export function isDefaultTheme(): boolean {
  return themeIsDefault;
}
/** True once a posting chain was stored by Settings; then the default never moves it. */
let postingChainExplicit = false;
function followDefaultChain() {
  if (postingChainExplicit) return;
  const next = getDefaultChainId();
  if (cache.postingChainId === next) return;
  cache = { ...cache, postingChainId: next };
  emit();
}
function init() {
  if (initialised) return;
  initialised = true;
  subscribeDefaultChain(followDefaultChain);
  void loadDefaultChains();

  AsyncStorage.multiGet([...Object.values(KEYS), 'riftn.chat.cards'])
    .then((entries) => {
      const map = new Map(entries);
      const get = (k: AppPrefKey) => map.get(KEYS[k]) ?? null;
      if (get('theme') === 'light') {
        AsyncStorage.setItem(KEYS.theme, 'system').catch(() => { /* best effort migration */ });
      }
      // A themed launch that never reached the screen falls back to System
      // for good, rather than repeating on every launch (libs/minimalBootGuard).
      // Minimal first needed it; the canvas themes, which also start a WebView
      // behind the app, get the same net.
      const stored = get('theme');
      const wanted: AppThemeName | null = stored === null ? DEFAULT_THEME
        : isAppThemeName(stored) && stored !== 'system' ? stored : null;
      const wantsThemed = wanted !== null;
      const theme: AppThemeName = wanted !== null && claimMinimalLaunch(bootRevealed) ? wanted : 'system';
      if (wantsThemed && theme === 'system') {
        AsyncStorage.setItem(KEYS.theme, 'system').catch(() => { /* best effort */ });
        // Winter did not come up on this phone, so never invite it back.
        if (wanted === 'winter') AsyncStorage.setItem(WINTER_NOTICE_KEY, '1').catch(() => { /* best effort */ });
      }
      themeIsDefault = stored === null && theme === DEFAULT_THEME;
      cache = {
        theme,
        autoplay: parseBool(get('autoplay'), DEFAULT_APP_PREFS.autoplay),
        autoplayMuted: parseBool(get('autoplayMuted'), DEFAULT_APP_PREFS.autoplayMuted),
        animations: parseBool(get('animations'), DEFAULT_APP_PREFS.animations),
        shorts: parseBool(get('shorts'), DEFAULT_APP_PREFS.shorts),
        dimLights: parseBool(get('dimLights'), DEFAULT_APP_PREFS.dimLights),
        dimStrength: parseNum(get('dimStrength'), DEFAULT_APP_PREFS.dimStrength),
        buyBotHidden: parseBool(get('buyBotHidden'), DEFAULT_APP_PREFS.buyBotHidden),
        smartReplies: parseBool(get('smartReplies'), DEFAULT_APP_PREFS.smartReplies),
        coach: parseBool(get('coach'), DEFAULT_APP_PREFS.coach),
        quietHoursEnabled: parseBool(get('quietHoursEnabled'), DEFAULT_APP_PREFS.quietHoursEnabled),
        quietHoursStart: parseNum(get('quietHoursStart'), DEFAULT_APP_PREFS.quietHoursStart),
        quietHoursEnd: parseNum(get('quietHoursEnd'), DEFAULT_APP_PREFS.quietHoursEnd),
        autoSaveDrafts: parseBool(get('autoSaveDrafts'), DEFAULT_APP_PREFS.autoSaveDrafts),
        postingChainId: (() => {
          const stored = get('postingChainId');
          postingChainExplicit = stored !== null && Number.isFinite(Number(stored));
          return postingChainExplicit ? Number(stored) : getDefaultChainId();
        })(),
        hideWatched: parseBool(get('hideWatched'), DEFAULT_APP_PREFS.hideWatched),
        shortsPhotos: parseBool(get('shortsPhotos'), DEFAULT_APP_PREFS.shortsPhotos),
        shortsWhole: parseBool(get('shortsWhole'), DEFAULT_APP_PREFS.shortsWhole),
        matureWarning: parseBool(get('matureWarning'), DEFAULT_APP_PREFS.matureWarning),
        skipSegments: parseBool(get('skipSegments'), DEFAULT_APP_PREFS.skipSegments),
        leftHanded: parseBool(get('leftHanded'), DEFAULT_APP_PREFS.leftHanded),
        halloweenOptOut: parseBool(get('halloweenOptOut'), DEFAULT_APP_PREFS.halloweenOptOut),
        chatOwnBubble: parseBool(get('chatOwnBubble'), DEFAULT_APP_PREFS.chatOwnBubble),
        chatPeopleColours: (() => {
          const stored = get('chatPeopleColours');
          return isChatColourMode(stored) ? stored : DEFAULT_APP_PREFS.chatPeopleColours;
        })(),
        messagesPills: parseBool(get('messagesPills'), DEFAULT_APP_PREFS.messagesPills),
        // The heart is the only base reaction now; an old thumbs choice is ignored.
        postHeart: true,
        doubleTapReaction: (() => {
          const stored = asReaction(get('doubleTapReaction'));
          return stored && stored !== 'like' && isPositiveReaction(stored) ? stored : DEFAULT_APP_PREFS.doubleTapReaction;
        })(),
        navBarColour: get('navBarColour') === 'gold' ? 'gold' : get('navBarColour') === 'badge' ? 'badge' : 'theme',
        navShrink: parseBool(get('navShrink'), DEFAULT_APP_PREFS.navShrink),
        navFives: parseBool(get('navFives'), DEFAULT_APP_PREFS.navFives),
        navCentre: get('navCentre') === 'riftn' ? 'riftn' : get('navCentre') === 'camera' ? 'camera' : get('navCentre') === 'plus' ? 'plus' : 'theme',
        messagesGroups: parseBool(get('messagesGroups'), DEFAULT_APP_PREFS.messagesGroups),
        christmasIntro: parseBool(get('christmasIntro'), DEFAULT_APP_PREFS.christmasIntro),
        christmasDecor: parseBool(get('christmasDecor'), DEFAULT_APP_PREFS.christmasDecor),
        postLanding: (() => {
          const stored = get('postLanding');
          return isPostLandingStyle(stored) ? stored : DEFAULT_APP_PREFS.postLanding;
        })(),
        feedSeparator: (() => {
          const stored = get('feedSeparator');
          if (isFeedSeparator(stored)) return stored;
          return map.get('riftn.chat.cards') === 'false' ? 'line' : DEFAULT_APP_PREFS.feedSeparator;
        })(),
        shareIconStyle: (() => {
          const stored = get('shareIconStyle');
          return isShareIconStyle(stored) ? stored : DEFAULT_APP_PREFS.shareIconStyle;
        })(),
        chatDeleteChoice: (() => {
          const stored = get('chatDeleteChoice');
          return isChatDeleteChoice(stored) ? stored : DEFAULT_APP_PREFS.chatDeleteChoice;
        })(),
        chatReactionStyle: (() => {
          const stored = get('chatReactionStyle');
          return isChatReactionStyle(stored) ? stored : DEFAULT_APP_PREFS.chatReactionStyle;
        })(),
        chatTextSize: (() => {
          const stored = get('chatTextSize');
          return isChatTextSize(stored) ? stored : DEFAULT_APP_PREFS.chatTextSize;
        })(),
        menuLayout: (() => {
          const stored = get('menuLayout');
          return isMenuLayout(stored) ? stored : DEFAULT_APP_PREFS.menuLayout;
        })(),
        themeHues: (() => {
          try {
            const parsed = JSON.parse(get('themeHues') || '{}');
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
            const out: Record<string, number> = {};
            for (const [k, v] of Object.entries(parsed)) if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
            return out;
          } catch {
            return {};
          }
        })(),
        brandColors: (() => {
          try {
            const parsed = JSON.parse(get('brandColors') || '[]');
            return Array.isArray(parsed) ? (parsed as unknown[]).filter((c): c is string => typeof c === 'string').slice(0, 3) : [];
          } catch {
            return [];
          }
        })(),
        geoBlockedCountries: (() => {
          try {
            const parsed = JSON.parse(get('geoBlockedCountries') || '[]');
            return Array.isArray(parsed) ? (parsed as string[]) : [];
          } catch {
            return [];
          }
        })(),
      };
      emit();
    })
    .catch(() => { /* keep defaults */ });
}

/** Non-hook read, for call sites outside React (imperative guards, timers). */
export function getAppPrefs(): AppPrefs {
  init();
  return cache;
}

export function setAppPref<K extends AppPrefKey>(key: K, value: AppPrefs[K]) {
  init();
  if (key === 'postingChainId') postingChainExplicit = true;
  if (key === 'theme') themeIsDefault = false;
  cache = { ...cache, [key]: value };
  emit();
  const serialised = value !== null && typeof value === 'object' ? JSON.stringify(value) : String(value);
  AsyncStorage.setItem(KEYS[key], serialised).catch(() => { /* best effort */ });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const read = () => cache;

/**
 * The stored values can land between the first drawing and the moment this
 * starts to listen. The store hook looks again right after subscribing; a
 * listener added in an effect kept the default theme for the whole session.
 */
export function useAppPrefs(): AppPrefs {
  init();
  return useSyncExternalStore(subscribe, read, read);
}

/** Multiplier for chat text (1 = default). Re-renders when the reader changes it. */
export function useChatTextScale(): number {
  return CHAT_TEXT_SCALE[useAppPrefs().chatTextSize] ?? 1;
}
