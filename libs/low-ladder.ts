import env from "../config/env";
import { hasHlsFailed } from "./hls-fallback";

const LADDER = /(?:^|\/)videos\/(\d+)\/hls\/([a-z0-9]+)\/master\.m3u8$/i;
const LOW = /\/media\/low\/\d+\/[a-z0-9]+\/master\.m3u8$/i;

/**
 * The same post in its smallest quality only, for Data saver. The players
 * can't be told which quality to stay on, so the server answers a ladder that
 * has just the one. Nothing for a post without a ladder, or once it failed.
 */
export function lowLadderUrl(hlsUrl: string | null | undefined): string | undefined {
  const match = LADDER.exec(hlsUrl?.trim() ?? "");
  if (!match) return undefined;
  const base = (env.API_URL || "https://api.dehub.io/api").replace(/\/+$/, "");
  const url = `${base}/media/low/${match[1]}/${match[2]}/master.m3u8`;
  return hasHlsFailed(url) ? undefined : url;
}

export function isLowLadder(url: string | null | undefined): boolean {
  return !!url && (LOW.test(url) || /\/stream\/master\.m3u8\?grant=[a-f0-9]{64}&quality=low$/.test(url));
}
