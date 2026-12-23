/**
 * Lives whose keyframes are too far apart for WebRTC
 * ==================================================
 * A WebRTC viewer can only start on a keyframe and cannot ask an RTMP encoder
 * for one, so the wait for a picture is the gap between them. Our own Go Live
 * sends one every two seconds. OBS left on "auto" sends one every four to
 * twenty-five, and the viewer sat on the loading picture for the whole of the
 * WebRTC wait before HLS was even tried: iPhones measured 5.7 s to a first
 * picture on those lives against 3.3 s over WebRTC.
 *
 * HLS has the last whole stretch of video ready to play, so on such a live it
 * shows a picture first. The server already measures the gap (ingest-status);
 * this asks once per room and remembers the answer for a minute. The web does
 * the same from the HLS playlist (SLOW_KEYFRAME_SEC in hls-standby.ts).
 */

import { useEffect, useState } from "react";
import { apiClient } from "./api.client";

/** Above this the wait for a WebRTC keyframe is longer than an HLS start. */
export const SLOW_KEYFRAME_GAP_SEC = 3;

const FRESH_MS = 60_000;
const known = new Map<string, { at: number; sec: number | null }>();
const asking = new Map<string, Promise<number | null>>();

/** True when the measured gap is one WebRTC should not wait on. */
export const isSlowKeyframeGap = (sec: number | null | undefined): boolean =>
  typeof sec === "number" && Number.isFinite(sec) && sec > SLOW_KEYFRAME_GAP_SEC;

/** The live's keyframe gap in seconds, or null when the server cannot say yet. */
export function liveKeyframeGap(streamId: string): Promise<number | null> {
  const hit = known.get(streamId);
  if (hit && Date.now() - hit.at < FRESH_MS) return Promise.resolve(hit.sec);
  const running = asking.get(streamId);
  if (running) return running;
  const ask = apiClient
    .get<{ keyframeSec?: number }>(`/live/${encodeURIComponent(streamId)}/ingest-status`, { isAuthRequired: false })
    .then((res: any) => {
      const raw = (res?.result ?? res)?.keyframeSec;
      const sec = typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : null;
      if (known.size > 50) known.clear();
      known.set(streamId, { at: Date.now(), sec });
      return sec;
    })
    .catch(() => null)
    .finally(() => asking.delete(streamId));
  asking.set(streamId, ask);
  return ask;
}

/**
 * Whether the open live sends keyframes too far apart for WebRTC. False until
 * the server has answered, so a live with normal keyframes never waits on it.
 */
export function useSlowLiveKeyframes(streamId: string | null | undefined): number | null {
  const [slow, setSlow] = useState<{ id: string; sec: number } | null>(null);
  useEffect(() => {
    if (!streamId || !/^[a-f\d]{24}$/i.test(streamId)) return;
    let cancelled = false;
    void liveKeyframeGap(streamId).then((sec) => {
      if (!cancelled && isSlowKeyframeGap(sec)) setSlow({ id: streamId, sec: sec as number });
    });
    return () => {
      cancelled = true;
    };
  }, [streamId]);
  return slow && slow.id === streamId ? slow.sec : null;
}
