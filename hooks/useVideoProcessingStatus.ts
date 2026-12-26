import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { getNFT } from "../services/nft.service";
import { onSocketEvent } from "../libs/socket-events";

export type VideoProcessingStatus = "pending" | "on" | "done" | "failed";
const POLL_MS = 5_000;
const processingKey = (tokenId: number | string | undefined) => ["video-processing", String(tokenId)] as const;
const progressKey = (tokenId: number | string | undefined) => ["video-processing-progress", String(tokenId)] as const;

/**
 * How far a video still encoding has got, 0-100, or undefined before the
 * first figure. Fed by the status poll and socket below, no requests of its own.
 */
export function useVideoProcessingProgress(tokenId: number | string | undefined): number | undefined {
  const { data } = useQuery<number>({
    queryKey: progressKey(tokenId),
    queryFn: () => Promise.resolve(0),
    enabled: false,
  });
  return data;
}
const isPending = (status: VideoProcessingStatus | undefined) => status === "pending" || status === "on";

const isForeground = () => AppState.currentState === "active";
const subscribeForeground = (onChange: () => void) => {
  const subscription = AppState.addEventListener("change", onChange);
  return () => subscription.remove();
};
const subscribeNothing = () => () => {};

export function markVideoProcessing(client: QueryClient, tokenId: number | string) {
  client.setQueryData(processingKey(tokenId), "pending");
}

/** Follow only visible, unfinished videos. A shared key keeps duplicate cards
 * on the same status without refreshing the feed or moving its scroll position. */
export function useVideoProcessingStatus(
  tokenId: number | string | undefined,
  initialStatus: VideoProcessingStatus | undefined,
  visible: boolean,
) {
  const client = useQueryClient();
  const key = processingKey(tokenId);
  const canFollow = isPending(initialStatus) || initialStatus === "failed";
  // Every video card in a feed runs this hook, and nearly all of them hold a
  // finished video. Only a card that can still change listens for the app
  // going to the background, so the rest do not re-render on every return.
  const foreground = useSyncExternalStore(canFollow ? subscribeForeground : subscribeNothing, isForeground);
  const cached = client.getQueryData<VideoProcessingStatus>(key);
  const active = tokenId != null && visible && foreground && canFollow && isPending(cached ?? initialStatus);
  const waiting = tokenId != null && canFollow && isPending(cached ?? initialStatus);
  // The token's socket channel says when the video is ready, so the card flips
  // the moment it is; the visible-only poll below stays as the fallback.
  useEffect(() => {
    if (!waiting) return;
    return onSocketEvent(String(tokenId), (data) => {
      if (data?.stage === "transcoding" && typeof data?.progress === "number" && data.progress > 0) {
        client.setQueryData(progressKey(tokenId), data.progress);
      }
      if (data?.stage === "done") client.setQueryData(processingKey(tokenId), "done");
      else if (data?.stage === "failed") client.setQueryData(processingKey(tokenId), "failed");
    });
  }, [waiting, tokenId, client]);
  const query = useQuery<VideoProcessingStatus>({
    queryKey: key,
    queryFn: async () => {
      const { result } = await getNFT(tokenId!);
      const status = result.transcodingStatus;
      const progress = Number((result as { progress?: unknown }).progress);
      if (Number.isFinite(progress) && progress > 0) client.setQueryData(progressKey(tokenId), progress);
      if (!["pending", "on", "done", "failed"].includes(status)) throw new Error("Missing video processing status");
      return status as VideoProcessingStatus;
    },
    enabled: active,
    staleTime: POLL_MS,
    refetchInterval: q => active && isPending(q.state.data ?? initialStatus) ? POLL_MS : false,
    refetchIntervalInBackground: false,
    retry: false,
  });
  return canFollow ? query.data ?? initialStatus : initialStatus;
}
