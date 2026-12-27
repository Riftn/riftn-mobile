import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthState, useUser } from "../context/AuthContext";
import { useWebSocket } from "../context/WebSocketContext";
import { getMyPrivateLive, getPrivateLiveRequests } from "../services/private-live.service";

export function useMyAddress(): string | undefined {
  const { isSignedIn } = useAuthState();
  const user = useUser();
  return isSignedIn ? (user?.walletAddress || user?.address)?.toLowerCase() : undefined;
}

export const myPrivateLiveKey = (streamId?: string, address?: string) => ["private-live", "mine", streamId, address];
export const privateLiveRequestsKey = (streamId?: string, address?: string) => ["private-live", "requests", streamId, address];

/** Re-read `key` when the server says this live's door moved. */
function useDoorEvent(event: string, streamId: string | undefined, key: unknown[]) {
  const { on } = useWebSocket();
  const queryClient = useQueryClient();
  const id = JSON.stringify(key);
  useEffect(() => {
    if (!streamId) return;
    return on(event, (data: any) => {
      if (String(data?.streamId) === streamId) void queryClient.invalidateQueries({ queryKey: JSON.parse(id) });
    });
  }, [on, event, streamId, id, queryClient]);
}

/** Where this viewer stands. Polled too, so a missed event costs seconds, not the live. */
export function useMyPrivateLive(streamId: string | undefined) {
  const address = useMyAddress();
  const key = myPrivateLiveKey(streamId, address);
  useDoorEvent("stream.private.answer", streamId, key);
  return useQuery({
    queryKey: key,
    queryFn: () => getMyPrivateLive(streamId as string),
    enabled: !!streamId && !!address,
    staleTime: 0,
    refetchInterval: (query) => (query.state.data?.status === "waiting" ? 6_000 : 20_000),
  });
}

/** The streamer's list. */
export function usePrivateLiveRequests(streamId: string | undefined, enabled: boolean, open: boolean) {
  const address = useMyAddress();
  const key = privateLiveRequestsKey(streamId, address);
  useDoorEvent("stream.private.waiting", enabled ? streamId : undefined, key);
  return useQuery({
    queryKey: key,
    queryFn: () => getPrivateLiveRequests(streamId as string),
    enabled: enabled && !!streamId && !!address,
    staleTime: 0,
    refetchInterval: open ? 6_000 : 15_000,
  });
}
