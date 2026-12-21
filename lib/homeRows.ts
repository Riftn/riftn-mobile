import { playbackSources } from './media';
import { isPlayableOnTv, type FeedItem } from '../services/feed.service';

// Mix one older post into every three dated slots. Keep undated posts in
// place and leave short lists and ties in server order.
function mixFollowing(items: FeedItem[]) {
  const dated = items
    .map((item, index) => ({ item, index, time: Date.parse(item.createdAt ?? '') }))
    .filter(({ time }) => Number.isFinite(time));
  if (dated.length < 4) return items;

  const byDate = [...dated].sort((a, b) => b.time - a.time);
  const mixed = items.slice();
  dated.forEach(({ index }, slot) => {
    const oldest = byDate[byDate.length - 1].time;
    const pick = slot % 3 === 2 ? byDate.findIndex(entry => entry.time === oldest) : 0;
    mixed[index] = byDate.splice(pick, 1)[0].item;
  });
  return mixed;
}

export function homeRows(fresh: FeedItem[], clips: FeedItem[], following: FeedItem[]) {
  // Public rows take priority. Only playable posts can claim an identity.
  const seen = new Set<string>();
  function uniquePlayable(item: FeedItem) {
    if (!isPlayableOnTv(item)) return false;
    const keys = playbackSources(item);
    const id = item.tokenId?.toString().trim();
    if (id) keys.push(`post:${id}`);
    if (keys.some(key => seen.has(key))) return false;
    keys.forEach(key => seen.add(key));
    return true;
  }

  const freshItems = fresh.filter(uniquePlayable);
  const clipItems = clips.filter(uniquePlayable);
  const followingItems = mixFollowing(following.filter(uniquePlayable));
  return { freshItems, clipItems, followingItems };
}
