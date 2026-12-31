import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../lib/api.client';
import { getStreamBuckets } from './live.service';
import type { AvatarRing } from '../components/Avatar';

/**
 * Which ring goes round a face: red when the person is live right now, white
 * when they have a Moment up the viewer has not seen, grey once seen, green
 * for a Close Friends Moment. Same order and colours as the site and the app.
 */
interface RingsResponse {
  rings?: Record<string, 'unseen' | 'seen'>;
  closeFriends?: Record<string, true>;
}

export async function getStoryRings(addresses: string[]): Promise<RingsResponse> {
  const list = [...new Set(addresses.filter(Boolean).map((a) => a.toLowerCase()))];
  if (!list.length) return {};
  return apiClient.get<RingsResponse>('/stories/rings', {
    params: { addresses: list.join(',') },
  });
}

/** Rings for a set of people. Live comes from the live list the app already holds. */
export function useRings(addresses: (string | null | undefined)[]): (address?: string | null) => AvatarRing {
  const list = [...new Set(addresses.filter((a): a is string => !!a).map((a) => a.toLowerCase()))].sort();
  const key = list.join(',');

  const live = useQuery({
    queryKey: ['live', 'buckets'],
    queryFn: getStreamBuckets,
    staleTime: 60_000,
  });
  const moments = useQuery({
    queryKey: ['rings', key],
    queryFn: () => getStoryRings(list),
    enabled: list.length > 0,
    staleTime: 60_000,
  });

  const liveSet = new Set(
    (live.data?.live ?? [])
      .map((s) => (s.account?.address ?? s.address ?? '').toLowerCase())
      .filter(Boolean),
  );

  return (address) => {
    const a = (address ?? '').toLowerCase();
    if (!a) return null;
    if (liveSet.has(a)) return 'live';
    const state = moments.data?.rings?.[a];
    if (!state) return null;
    if (state === 'seen') return 'seen';
    return moments.data?.closeFriends?.[a] ? 'close' : 'moment';
  };
}
