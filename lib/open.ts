import type { NavigationProp } from '@react-navigation/native';
import { avatarUrl, cdnPath, liveHlsCandidates, liveThumbnail, playbackSources, posterUrl } from './media';
import { listensLabel, viewsLabel } from './format';
import { trackHeading } from './track';
import { liveHeading } from './liveLabels';
import { isPlayableOnTv, creatorName, postTitle, resolveViewCount, type FeedItem } from '../services/feed.service';
import type { LiveStream, LiveReplay } from '../services/live.service';
import { chatRoomFor } from '../services/liveChat.service';
import type { TVChannel } from '../services/liveTv.service';
import type { PlayerParams, QueueEntry, RootStackParamList, ShortClip } from '../navigation/types';
import type { Stage } from '../services/stages.service';
import { countStationClick, type RadioStation } from '../services/music.service';
import { t } from './i18n';

type Nav = NavigationProp<RootStackParamList>;

/**
 * The three ways into the player, in one place.
 *
 * Each content type resolves its playable URL differently and each gets it
 * wrong differently — a feed post is a progressive MP4 derived from its
 * tokenId, a stream is HLS on Riftn's own live server or on Livepeer
 * depending on `provider`, a finished live is an MP4 recording, and a channel already carries an absolute URL. Scattering that across
 * six call sites is how a rail ends up navigating to a player with an empty
 * source, which renders as a black screen with no error.
 */

export { listensLabel, viewsLabel };

export function openFeedItem(navigation: Nav, item: FeedItem, list: FeedItem[]) {
  openInQueue(navigation, list, item, videoEntry);
}

function videoEntry(item: FeedItem): QueueEntry | null {
  if (!isPlayableOnTv(item)) return null;
  const sources = playbackSources(item);

  return {
    kind: 'video',
    title: item.name || t('Untitled'),
    subtitle: `${creatorName(item)}  ·  ${viewsLabel(resolveViewCount(item))}`,
    sources,
    poster: item.imageUrl ? cdnPath(item.imageUrl) : undefined,
    durationSeconds: item.videoDuration,
    tokenId: item.tokenId,
    isLiked: item.isLiked,
    isSaved: item.isSaved,
    creatorAddress: item.minter ?? item.minterUser?.address,
    creatorName: creatorName(item),
  };
}

export function openCreator(
  navigation: Nav,
  creator: { handle?: string; address?: string; name?: string },
) {
  // Prefer the username: it is what `/account_info` indexes fastest and what a
  // person recognises if the screen ever shows the raw handle.
  const handle = creator.handle || creator.address;
  if (!handle) return;
  navigation.navigate('Creator', {
    handle,
    address: creator.address,
    name: creator.name,
  });
}

/** Same as `openCreator`, from a feed item, so call sites do not re-derive the
 *  three fields the creator's identity is spread across. */
export function openCreatorFromItem(navigation: Nav, item: FeedItem) {
  openCreator(navigation, {
    handle: item.minterUsername ?? item.minterUser?.username,
    address: item.minter ?? item.minterUser?.address,
    name: creatorName(item),
  });
}

export function openStream(navigation: Nav, stream: LiveStream) {
  const params = streamParams(stream);
  if (params) navigation.navigate('Player', params);
}

/** Player params for a live stream, or null when it has nothing to play. */
export function streamParams(stream: LiveStream): PlayerParams | null {
  const sources = liveHlsCandidates(stream);
  if (!sources.length) return null;
  const heading = liveHeading(stream);
  return {
    kind: 'live',
    title: heading.title || t('Untitled stream'),
    subtitle: heading.subtitle,
    sources,
    poster: liveThumbnail(stream) || undefined,
    streamId: stream._id,
    tokenId: stream.tokenId,
    chatRoom: stream.tokenId != null ? chatRoomFor(stream.tokenId) : undefined,
    creatorAddress: stream.account?.address ?? stream.address,
    creatorName: stream.account?.displayName || stream.account?.username,
  };
}

/** A finished live plays like any other video: the recording is an MP4. */
export function openReplay(navigation: Nav, replay: LiveReplay) {
  const { item, stream } = replay;
  navigation.navigate('Player', {
    kind: 'video',
    title: postTitle(item, stream.title || t('Live replay')),
    subtitle: `${creatorName(item)}  ·  ${t('Live replay')}`,
    sources: [replay.url],
    poster: liveThumbnail(stream) || (item.imageUrl ? cdnPath(item.imageUrl) : undefined),
    durationSeconds: replay.durationSeconds,
    tokenId: item.tokenId,
    chatRoom: item.tokenId != null ? chatRoomFor(item.tokenId) : undefined,
    replayStartedAt: Date.parse(stream.startedAt || '') || undefined,
    isLiked: item.isLiked,
    isSaved: item.isSaved,
    creatorAddress: item.minter ?? item.minterUser?.address,
    creatorName: creatorName(item),
  });
}

function channelEntry(channel: TVChannel): QueueEntry | null {
  if (!channel.streamUrl) return null;
  return {
    kind: 'channel',
    title: channel.name,
    subtitle: channel.country,
    sources: [channel.streamUrl],
    poster: channel.logo ?? undefined,
    channelId: channel.id,
  };
}

/** Opens one entry of a list, carrying the list so the player can step through it. */
function openInQueue<T>(navigation: Nav, list: T[] | undefined, picked: T, toEntry: (x: T) => QueueEntry | null) {
  const entry = toEntry(picked);
  if (!entry) return;
  const queue: QueueEntry[] = [];
  let queueIndex = -1;
  for (const item of list ?? [picked]) {
    const e = item === picked ? entry : toEntry(item);
    if (!e) continue;
    if (item === picked) queueIndex = queue.length;
    queue.push(e);
  }
  navigation.navigate('Player', queueIndex >= 0 && queue.length > 1 ? { ...entry, queue, queueIndex } : entry);
}

/** Both remote shortcuts and the player buttons cycle within the loaded row. */
export function stepQueue(queue: QueueEntry[], index: number, delta: -1 | 1): PlayerParams | null {
  if (queue.length < 2 || !queue[index]) return null;
  const queueIndex = (index + delta + queue.length) % queue.length;
  return { ...queue[queueIndex], queue, queueIndex };
}

/** Rebuild the video queue from the current Continue watching shelf. */
export function openResume(navigation: Nav, picked: PlayerParams, list: PlayerParams[]) {
  const video = (item: PlayerParams) =>
    item.kind === 'video' && !item.audioOnly && !item.chatRoom && item.replayStartedAt == null && item.sources.length > 0;
  if (!video(picked)) {
    navigation.navigate('Player', picked);
    return;
  }
  openInQueue(navigation, list, picked, (item) => video(item) ? item : null);
}

/** A Live TV channel. Pass the row it came from to get Previous / Next. */
export function openChannel(navigation: Nav, channel: TVChannel, list?: TVChannel[]) {
  openInQueue(navigation, list, channel, channelEntry);
}

/** A short as the Shorts player carries it, or null when it has no video. */
export function toShortClip(item: FeedItem): ShortClip | null {
  const [url, fallbackUrl] = playbackSources(item);
  if (!url || item.tokenId == null) return null;
  return {
    tokenId: item.tokenId,
    title: postTitle(item, ''),
    creatorName: creatorName(item),
    creatorAddress: item.minter ?? item.minterUser?.address,
    creatorHandle: item.minterUsername ?? item.minterUser?.username,
    url,
    fallbackUrl,
    poster: item.imageUrl ? cdnPath(item.imageUrl) : undefined,
    views: resolveViewCount(item),
    isLiked: item.isLiked,
    isSaved: item.isSaved,
  };
}

/**
 * Shorts open in their own vertical player, not the film player: up and down
 * on the remote move between clips, like a swipe on the phone, and a clip that
 * ends rolls into the next.
 */
export function openShorts(navigation: Nav, items: FeedItem[], start: FeedItem, nextPage?: number) {
  const clips: ShortClip[] = [];
  let index = 0;
  for (const item of items) {
    const clip = toShortClip(item);
    if (!clip) continue;
    if (item === start) index = clips.length;
    clips.push(clip);
  }
  if (!clips.length) return;
  navigation.navigate('Shorts', { clips, index, nextPage });
}

/** A finished Stage: its recording plays as audio over the Stage's art. */
export function openStageReplay(navigation: Nav, stage: Stage) {
  if (!stage.recording_url) return;
  navigation.navigate('Player', {
    kind: 'video',
    audioOnly: true,
    title: stage.title || t('Stage'),
    subtitle: `${stage.host_username ? `@${stage.host_username}` : t('Stage')}  ·  ${t('Stage replay')}`,
    sources: [cdnPath(stage.recording_url)],
    poster: stage.cover_image_url ? cdnPath(stage.cover_image_url) : undefined,
    creatorAddress: stage.host_wallet_address,
    creatorName: stage.host_username ?? undefined,
  });
}

/** Cover for a song: its own artwork, else the artist's picture. */
export function songCover(item: FeedItem, width?: number): string {
  return posterUrl(item, width) || (item.minterAvatarUrl ? avatarUrl(item.minterAvatarUrl, width ?? 256) : '');
}

/** A song or mix: sound only, with its cover on screen while it plays. */
export function openSong(navigation: Nav, item: FeedItem) {
  if (!item.audioUrl) return;
  const { name, byline } = trackHeading(postTitle(item, t('Untitled')), creatorName(item));
  navigation.navigate('Player', {
    kind: 'video',
    audioOnly: true,
    musicPost: true,
    title: name,
    subtitle: `${byline}  ·  ${listensLabel(item.listens)}`,
    sources: [cdnPath(item.audioUrl)],
    poster: songCover(item, 768) || undefined,
    durationSeconds: item.audioDuration,
    tokenId: item.tokenId,
    isLiked: item.isLiked,
    isSaved: item.isSaved,
    creatorAddress: item.minter,
    creatorName: creatorName(item),
  });
}

function stationEntry(station: RadioStation): QueueEntry | null {
  const url = station.url_resolved || station.url;
  if (!url) return null;
  return {
    kind: 'channel',
    audioOnly: true,
    title: station.name.trim(),
    subtitle: [station.country, t('Radio')].filter(Boolean).join('  ·  '),
    sources: [url],
    poster: station.favicon || undefined,
    stationId: station.stationuuid,
  };
}

/** An internet radio station: sound only, live, logo on screen. Pass the row
 *  it came from to get Previous / Next station. */
export function openStation(navigation: Nav, station: RadioStation, list?: RadioStation[]) {
  if (!(station.url_resolved || station.url)) return;
  countStationClick(station.stationuuid);
  openInQueue(navigation, list, station, stationEntry);
}

/** "1 listen", "12 listens", "1.2K listens". */
