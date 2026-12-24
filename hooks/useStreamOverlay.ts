import { useQuery } from "@tanstack/react-query";
import { getStreamOverlay } from "../services/live.service";
import type { PublicOverlay } from "../libs/live-overlay/types";

export const streamOverlayKey = (streamId: string | null | undefined) => ["stream-overlay", streamId] as const;

/**
 * The creator's overlay for a stream the viewer is watching. The twin of
 * dehubweb src/hooks/use-stream-overlay.ts.
 *
 * Fetched once per stream and refetched when the creator saves (the layer
 * invalidates this key on `stream.overlay.updated`), so nothing polls.
 */
export function useStreamOverlay(streamId: string | null | undefined, enabled: boolean) {
  return useQuery<PublicOverlay>({
    queryKey: streamOverlayKey(streamId),
    queryFn: () => getStreamOverlay(String(streamId)),
    enabled: !!streamId && enabled,
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

/** The streams among these whose creator turned the vertical view off. One that cannot be read stays in. */
export async function findVerticalOptOuts(streamIds: readonly string[]): Promise<string[]> {
  const overlays = await Promise.allSettled(streamIds.map((id) => getStreamOverlay(id)));
  return streamIds.filter((_, i) => {
    const read = overlays[i];
    return read.status === "fulfilled" && read.value.verticalCrop?.enabled === false;
  });
}

const NONE: string[] = [];

/** Undefined until known, so a list is not built twice. The twin of web's useVerticalOptOuts. */
export function useVerticalOptOuts(streamIds: readonly string[], enabled: boolean): string[] | undefined {
  const { data } = useQuery({
    queryKey: ["live-vertical-off", ...streamIds],
    queryFn: () => findVerticalOptOuts(streamIds),
    enabled: enabled && streamIds.length > 0,
    staleTime: 60_000,
    retry: false,
  });
  return streamIds.length ? data : NONE;
}
