import { useMemo, useRef } from "react";
import { useUser } from "../context/AuthContext";
import { adInterval, keepSeen, withAds } from "../libs/feedAds";
import { hasTrackedAdEvent, useServedAds } from "./useAdServing";
import type { ServedAd } from "./useAds";
import { useKidsModeLock } from "./useKidsModeLock";

interface AdRow { __listKey: string; __synthetic?: string; __ad?: ServedAd }

/** The home feed's rows with sponsored posts between them. Never in Kids mode. */
export function useFeedAds<T extends AdRow>(rows: T[], { shown, active }: { shown: boolean; active: boolean }): T[] {
  const kids = useKidsModeLock();
  const every = adInterval(useUser()?.customs?.adLoad);
  const enabled = shown && !kids;
  const { data: served } = useServedAds("home", { count: 4, enabled: enabled && active });
  const placed = useRef<ServedAd[]>([]);
  return useMemo(() => {
    if (!enabled || !served?.length) return rows;
    placed.current = keepSeen(placed.current, served, (ad) => hasTrackedAdEvent(ad, "impression"));
    return withAds(rows, placed.current, every, (ad) => ({ __listKey: `__ad-${ad.serveId}`, __synthetic: "ad", __ad: ad }) as T);
  }, [rows, served, enabled, every]);
}
