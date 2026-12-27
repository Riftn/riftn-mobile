import { swipeRooms } from "./live-swipe-rooms";
import { hlsUrlFor, liveThumbnailFor } from "./live-ingest";
import { buildCdnPath } from "./misc";
import type { LiveStreamEntity } from "../services/live.service";

/** The lives on air that can stand beside another: open to everyone, not on the list twice. */
export function duoChoices(
  rows: LiveStreamEntity[],
  blocked: (address?: string) => boolean,
  skip: { streamId?: string | null; viewer?: string | null },
): LiveStreamEntity[] {
  const byId = new Map(rows.filter(Boolean).map((row) => [row._id ?? row.streamId, row]));
  return swipeRooms(rows, blocked)
    .filter((room) => room.isLive && room.streamId !== skip.streamId)
    .map((room) => byId.get(room.streamId)!)
    .filter((row) => !!hlsUrlFor(row) && row.tokenId != null &&
      (!skip.viewer || String(row.address || "").toLowerCase() !== skip.viewer.toLowerCase()));
}

/** A live's latest frame or its cover. */
export function livePicture(stream: LiveStreamEntity): string | undefined {
  const raw = stream.thumbnail || stream.thumbnailUrl;
  return (raw ? (raw.startsWith("http") ? raw : buildCdnPath(raw)) : liveThumbnailFor(stream)) || undefined;
}

export const liveHost = (stream: LiveStreamEntity) => stream.account ?? stream.streamer ?? stream.user ?? null;
