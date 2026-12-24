import { getFeed, type FeedItem } from './feed.service';
import { createLogger } from '../lib/logger';

const log = createLogger('music');

/**
 * Music for the TV: songs and mixes posted on Riftn, music videos, and
 * internet radio from the same free directory the site and the phone app use
 * (radio-browser.info, no key).
 */

/** Songs and mixes. `/feed` calls them `feed-audio`; `audio` is not a type. */
export async function getSongs(sortBy: 'score' | 'createdAt', limit = 20): Promise<FeedItem[]> {
  const res = await getFeed({
    postType: 'feed-audio',
    sortBy,
    range: sortBy === 'score' ? 'month' : undefined,
    limit,
  });
  return res.result.filter((item) => !!item.audioUrl && !item.streamInfo?.isPayPerView && !item.streamInfo?.isLockContent);
}

/** Videos filed under the Music category. */
export async function getMusicVideos(limit = 20): Promise<FeedItem[]> {
  const res = await getFeed({ postType: 'video', category: 'Music', sortBy: 'score', range: 'month', limit });
  return res.result;
}

export interface RadioStation {
  stationuuid: string;
  name: string;
  url_resolved: string;
  url: string;
  favicon: string;
  country: string;
  tags: string;
  codec: string;
  bitrate: number;
}

/** Same genres, in the same order, as the Radio section on the site and app. */
export const RADIO_GENRES = [
  { id: 'top', label: 'Top stations', tag: '' },
  { id: 'lofi', label: 'Lo-Fi', tag: 'lofi' },
  { id: 'pop', label: 'Pop', tag: 'pop' },
  { id: 'hiphop', label: 'Hip-Hop', tag: 'hip hop' },
  { id: 'electronic', label: 'Electronic', tag: 'electronic' },
  { id: 'rock', label: 'Rock', tag: 'rock' },
  { id: 'jazz', label: 'Jazz', tag: 'jazz' },
  { id: 'chill', label: 'Chill', tag: 'chillout' },
  { id: 'classical', label: 'Classical', tag: 'classical' },
  { id: 'news', label: 'News', tag: 'news' },
] as const;

export type RadioGenre = (typeof RADIO_GENRES)[number];

const RADIO_SERVERS = [
  'https://de1.api.radio-browser.info/json',
  'https://nl1.api.radio-browser.info/json',
  'https://at1.api.radio-browser.info/json',
];

async function radioFetch<T>(path: string): Promise<T> {
  let last: unknown;
  for (const base of RADIO_SERVERS) {
    try {
      const res = await fetch(`${base}${path}`, { headers: { 'User-Agent': 'Riftn/1.0' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as T;
    } catch (error) {
      last = error;
    }
  }
  log.warn('radio directory unreachable', last);
  throw last instanceof Error ? last : new Error('Radio is unavailable right now');
}

/**
 * Stations that will actually play on a TV: working (`lastcheckok`), HTTPS so
 * Android does not block them as cleartext, and a codec ExoPlayer decodes.
 */
function playable(list: RadioStation[]): RadioStation[] {
  const seen = new Set<string>();
  return list.filter((st) => {
    const url = st.url_resolved || st.url;
    if (!url || !/^https:\/\//i.test(url)) return false;
    if (st.codec && !/mp3|aac|ogg|opus|flac|hls/i.test(st.codec)) return false;
    const key = st.name.trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function getStations(genre: RadioGenre, limit = 24): Promise<RadioStation[]> {
  const common = `limit=${limit * 2}&hidebroken=true&order=votes&reverse=true`;
  const path = genre.tag
    ? `/stations/bytag/${encodeURIComponent(genre.tag)}?${common}`
    : `/stations/topvote/${limit * 2}?hidebroken=true`;
  const list = await radioFetch<RadioStation[]>(path);
  return playable(list).slice(0, limit);
}

/** Let the directory count a play, as the site and app do. Fire and forget. */
export function countStationClick(uuid: string): void {
  void fetch(`${RADIO_SERVERS[0]}/url/${encodeURIComponent(uuid)}`, {
    headers: { 'User-Agent': 'Riftn/1.0' },
  }).catch(() => {});
}
