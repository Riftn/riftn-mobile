import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getWholeSale, listWholeSales, type WholeSale } from '../services/whole-sales.service';
import { pollLoaded } from '../libs/poll-loaded';
import { spanText } from '../libs/short-span';

export const wholeSaleKeys = {
  list: (status: string, tokenId?: string) => ['whole-sales', status, tokenId ?? ''] as const,
  one: (id: string) => ['whole-sale', id] as const,
};

/** Live whole-post sales for the market (or every open one for a post). */
export function useWholeSales(status: 'live' | 'open' = 'live', tokenId?: string) {
  return useQuery({
    queryKey: wholeSaleKeys.list(status, tokenId),
    queryFn: async () => (await listWholeSales({ status, tokenId })).sales,
    staleTime: 20_000,
    refetchInterval: pollLoaded(30_000),
    retry: 1,
  });
}

/** One sale with its bids; refreshed every few seconds while open. */
export function useWholeSale(id: string | null, initial?: WholeSale | null) {
  return useQuery({
    queryKey: wholeSaleKeys.one(id ?? ''),
    queryFn: async () => (await getWholeSale(id!)).sale,
    enabled: !!id,
    initialData: initial ?? undefined,
    refetchInterval: pollLoaded(8_000),
    retry: 1,
  });
}

export function useInvalidateWholeSales() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['whole-sales'] });
    qc.invalidateQueries({ queryKey: ['whole-sale'] });
  };
}

/** "2d 14h", "3h 05m", "4m 10s": time left until `iso`. */
export function timeLeft(iso: string | null | undefined, now = Date.now()): { d: number; h: number; m: number; s: number; done: boolean } {
  const ms = iso ? new Date(iso).getTime() - now : 0;
  if (!(ms > 0)) return { d: 0, h: 0, m: 0, s: 0, done: true };
  const s = Math.floor(ms / 1000);
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60, done: false };
}

export function shortLeft(iso: string | null | undefined, now = Date.now()): string {
  const l = timeLeft(iso, now);
  if (l.done) return spanText({ minute: 0 });
  if (l.d) return spanText({ day: l.d, hour: l.h });
  if (l.h) return spanText({ hour: l.h, minute: l.m }, { pad: true });
  return spanText({ minute: l.m, second: l.s }, { pad: true });
}
