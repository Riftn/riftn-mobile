export type PlayerKind = 'video' | 'live' | 'channel';

export interface PlayerParams {
  kind: PlayerKind;
  title: string;
  subtitle?: string;
  /**
   * Candidate URLs, best first.
   *
   * A list rather than a string because two of the three sources genuinely have
   * more than one address: Livepeer serves the same playback id from
   * `livepeercdn.studio` and the legacy `livepeercdn.com`, and an IPTV channel
   * that has rotted is indistinguishable from one that is briefly down. The
   * player walks the list on error before it gives up, which turns a black
   * rectangle into either playback or an honest error message.
   */
  sources: string[];
  poster?: string;
  /** Sound only (a Stage replay): the poster stays on screen while it plays. */
  audioOnly?: boolean;
  musicPost?: boolean;
  /** Set for IPTV only — a failure here is reported back so the curated table
   *  can drop the channel. */
  channelId?: string;
  /** Radio only: counted as a listen when stepped to with Previous / Next. */
  stationId?: string;
  /** Seconds. Live sources ignore it. */
  durationSeconds?: number;
  /**
   * What the feed already said about this viewer's relationship to the post.
   *
   * Without these the player starts from `false` for everybody, so pressing
   * Like on something already liked TOGGLES IT OFF while the button changes to
   * "Liked" — the optimistic flip inverts from a wrong base and the interface
   * ends up stating the opposite of the truth.
   */
  isLiked?: boolean;
  isSaved?: boolean;
  /**
   * The post's on-chain id, when it has one. Present for feed videos and
   * absent for IPTV — which is exactly the distinction the player needs, since
   * every engagement action is keyed on it. No tokenId, no Like button.
   */
  tokenId?: number | string;
  /** Live only: the stream's id. */
  streamId?: string;
  /** The stream's chat room (`stream:<tokenId>`), for lives and their replays. */
  chatRoom?: string;
  /** Replays only: when the live started (ms), so chat replays in step. */
  replayStartedAt?: number;
  /** Creator address and label, for the follow-through to their page. */
  creatorAddress?: string;
  creatorName?: string;
  /**
   * The row this video, channel or station was picked from, so Previous / Next (and
   * Up / Down with the bar hidden) step through it like a TV remote's channel
   * keys. Entries carry no queue of their own.
   */
  queue?: QueueEntry[];
  queueIndex?: number;
}

export type QueueEntry = Omit<PlayerParams, 'queue' | 'queueIndex'>;

/** One clip in the Shorts player: everything it needs, no feed lookup. */
export interface ShortClip {
  tokenId: number | string;
  title: string;
  creatorName: string;
  creatorAddress?: string;
  creatorHandle?: string;
  /** HLS ladder when the post has one, else the MP4. */
  url: string;
  /** The MP4, when `url` is a ladder, for a ladder that will not play. */
  fallbackUrl?: string;
  poster?: string;
  views: number;
  isLiked?: boolean;
  isSaved?: boolean;
}

export interface ShortsParams {
  clips: ShortClip[];
  index: number;
  /** Feed page to load when the viewer reaches the end, if there is one. */
  nextPage?: number;
}

export interface CreatorParams {
  /** Either works — `/account_info` resolves both. */
  handle: string;
  address?: string;
  /** Shown immediately so the header does not pop in after the fetch. */
  name?: string;
}

export interface MomentsParams {
  entries: import('../services/moments.service').MomentShelfEntry[];
  /** Whose Moments to start on. */
  index: number;
}

export interface GameParams {
  slug: string;
  title: string;
}

export type RootStackParamList = {
  Browse: undefined;
  Player: PlayerParams;
  Creator: CreatorParams;
  Shorts: ShortsParams;
  Moments: MomentsParams;
  Privacy: { document: 'guidelines' } | undefined;
  Game: GameParams;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
