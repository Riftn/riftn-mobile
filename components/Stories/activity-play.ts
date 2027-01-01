import type { TFunction } from 'i18next';
import type { CommunityEvent } from '../../services/events.service';
import type { ShelfEntry, StoryAuthor, StoryItem } from '../../services/stories.service';
import type { ActivityKind } from './activity';
import { newestFirst } from './story-utils';

/**
 * Activity that plays inside the Moments viewer (owner 2026-12-21): a live,
 * stage, lobby, replay, mint, event or post gets its own page in the viewer
 * instead of opening a new screen. A tap on the picture goes further.
 */
export interface ActivityAction {
  label: string;
  icon: 'play' | 'mic' | 'game' | 'go';
  run: () => void;
}

/** What the page itself shows, beyond the picture (concept 12-21). */
export type ActivityShow =
  | { type: 'stage'; spaceId: string }
  | { type: 'lobby'; game: string; players: number; /** Infinity: always room for one more. */ max: number; cover: string; /** Who is in, for the seats. */ faces?: string[]; /** The words on the button when it is a place, not a game. */ enter?: string; /** Straight into the game, past the lobby card. */ seat?: () => void }
  | { type: 'countdown'; at: string; spaceId?: string }
  | { type: 'replay'; url: string; views?: number | null }
  | { type: 'mint'; postId: string; price?: string | null; chain?: string | null; image?: string | null; nft?: { chainId: number; contract: string; tokenId: string } }
  | { type: 'event'; eventId: string; at?: string; place?: string | null; going?: number; event?: CommunityEvent }
  | { type: 'tv'; url: string }
  | { type: 'post'; text?: string | null; video?: string | null; views?: number | null };

/** An answer given in place at the foot of the page: it reads its own state. */
export type ActivityToggle =
  | { type: 'stageReminder'; spaceId: string }
  | { type: 'notifyLive'; creator: string; name?: string | null }
  | { type: 'rsvp'; eventId: string };

export interface ActivityPlay {
  kind: ActivityKind;
  /** Keys for "Hide", the same ones the row's menu hides. */
  hideIds: string[];
  title?: string | null;
  detail?: string | null;
  /** Under the name at the top: since when, or how long until. */
  when?: string | null;
  /** On-air stream: played muted-or-not right in the page. */
  live?: { streamId: string; urls: string[]; tokenId?: number };
  show?: ActivityShow;
  /** Remind me, or Going / Maybe / Can't, at the foot of the page. */
  toggle?: ActivityToggle;
  /** Riftn's own page: its picture, and nobody to follow, mute or block. */
  house?: { face: string };
  main: ActivityAction;
  second?: ActivityAction;
  /** Post id behind it: a heart at the foot likes the post. */
  heart?: string;
  /** Link to the page itself, for Share in the menu. */
  share?: string;
}

export const ACTIVITY_ID = 'activity:';
const LONG = new Set<ActivityKind>(['stream', 'stage', 'lobby', 'replay', 'tv', 'square']);

export function activityItem(author: StoryAuthor, key: string, at: string | null | undefined, cover: string | null | undefined, play: ActivityPlay): StoryItem {
  return {
    id: ACTIVITY_ID + key,
    address: author.address,
    type: 'photo',
    status: 'ready',
    mediaUrl: cover || null,
    posterUrl: cover || null,
    overlayUrl: null,
    width: null,
    height: null,
    durationMs: LONG.has(play.kind) ? 15_000 : 6_000,
    muted: true,
    caption: null,
    mentions: [],
    song: null,
    audience: 'everyone',
    allowReplies: false,
    createdAt: at || new Date().toISOString(),
    expiresAt: '9999-12-31T00:00:00.000Z',
    viewed: false,
    liked: false,
    activity: play,
  };
}

/** The key a page is remembered by once viewed, the same one the row hides it by. */
export const viewedKey = (item: StoryItem): string => (item.activity ? item.id.slice(ACTIVITY_ID.length) : "story:" + item.id);

/** "Hide live", "Hide game"... the menu word follows what is on screen. */
export function hideLabel(kind: ActivityKind, t: TFunction, show?: ActivityShow): string {
  if (show?.type === 'lobby' && show.enter) return t('notes.hide');
  switch (kind) {
    case 'moment': return t('stories.activity.hideStory', { defaultValue: 'Hide story' });
    case 'stream': case 'scheduledLive': return t('stories.activity.hideLive', { defaultValue: 'Hide live' });
    case 'stage': case 'scheduledStage': return t('stories.play.hideStage', { defaultValue: 'Hide stage' });
    case 'lobby': return t('stories.play.hideGame', { defaultValue: 'Hide game' });
    case 'replay': return t('stories.play.hideReplay', { defaultValue: 'Hide replay' });
    case 'mint': return t('stories.play.hideMint', { defaultValue: 'Hide mint' });
    case 'event': return t('stories.play.hideEvent', { defaultValue: 'Hide event' });
    case 'tv': case 'square': return t('notes.hide', { defaultValue: 'Hide' });
    case 'post': return t('stories.play.hidePost', { defaultValue: 'Hide post' });
  }
}

/** The one word on the white key at the foot; the full label is read out. */
export function openWord(kind: ActivityKind, t: TFunction): string {
  switch (kind) {
    case 'stream': case 'stage': case 'lobby': case 'square': return t('stories.activity.join', { defaultValue: 'Join' });
    case 'replay': case 'tv': return t('stories.activity.watch', { defaultValue: 'Watch' });
    case 'mint': return t('stories.play.collect', { defaultValue: 'Collect' });
    default: return t('stories.do.open', { defaultValue: 'Open' });
  }
}

/** One person, many things: live first, then lobby, Moments, the rest, then what is coming up. */
const ORDER: ActivityKind[] = ['stream', 'stage', 'square', 'lobby', 'moment', 'replay', 'mint', 'post', 'scheduledLive', 'scheduledStage', 'event'];
/** What is already up plays newest first; what is on now or coming keeps the row's order. */
const DATED = new Set<ActivityKind>(['replay', 'mint', 'post']);
const CAP: Partial<Record<ActivityKind, number>> = { replay: 3, mint: 10 };

/** `lead` is what the person's tile shows (an activity key, or 'moment'), so that opens first. */
export function groupFor(author: StoryAuthor, stories: StoryItem[], activity: StoryItem[], base?: ShelfEntry, lead?: string): ShelfEntry {
  const count: Partial<Record<ActivityKind, number>> = {};
  const leads = (item: StoryItem) => (item.activity ? item.id === ACTIVITY_ID + lead : lead === 'moment');
  const byAge = (a: StoryItem, b: StoryItem) => ORDER.indexOf(a.activity!.kind) - ORDER.indexOf(b.activity!.kind) || (DATED.has(a.activity!.kind) ? newestFirst(a, b) : 0);
  const kept = [...activity].sort((a, b) => Number(leads(b)) - Number(leads(a)) || byAge(a, b)).filter(item => {
    const kind = item.activity!.kind;
    count[kind] = (count[kind] ?? 0) + 1;
    return count[kind]! <= (CAP[kind] ?? 99);
  });
  // More of what the tile shows comes straight after it: a mint tile runs through all their mints.
  const rank = (item: StoryItem) => leads(item) ? -2 : item.activity && lead?.startsWith(item.activity.kind + ':') ? -1 : ORDER.indexOf(item.activity?.kind ?? 'moment');
  const items = [...stories, ...kept].sort((a, b) => rank(a) - rank(b));
  return {
    author,
    own: base?.own ?? false,
    following: base?.following ?? false,
    seen: base ? base.seen && kept.length === 0 : false,
    latestAt: base?.latestAt ?? null,
    closeFriends: base?.closeFriends,
    items,
  };
}
