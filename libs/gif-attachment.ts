/**
 * Comments take a GIF link only from Giphy, Tenor or a pack. Any other saved or
 * pasted GIF (one somebody uploaded to a chat) is attached as a file instead,
 * so it goes through the same checks as a GIF picked from the phone.
 */
import * as FileSystem from "expo-file-system/legacy";
import { outsideImage } from "./outside-image";

export type GifAttachment = { type: "gif"; url: string } | { type: "image"; uri: string; mimeType: string };

export const isGiphyGif = (url: string): boolean => /^https:\/\/media\d*\.giphy\.com\//i.test(url);

export const isCommentGif = (url: string): boolean =>
  isGiphyGif(url)
  || /^https:\/\/(i\.giphy\.com|tenor\.com|media\.tenor\.com|c\.tenor\.com|riftn\.com\/packs)\//i.test(url)
  || /^https:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/public\/community-media\/creator-packs\//i.test(url);

/** What the comment box attaches for a GIF. `linkAllowed`: the board's own list is shorter than the posts' one. */
export async function gifAttachment(url: string, linkAllowed: (url: string) => boolean = isCommentGif): Promise<GifAttachment> {
  if (linkAllowed(url)) return { type: "gif", url };
  const target = `${FileSystem.cacheDirectory}saved-${Date.now()}.gif`;
  const { status, uri } = await FileSystem.downloadAsync(outsideImage(url), target);
  if (status !== 200) throw new Error(`GIF download failed (${status})`);
  return { type: "image", uri, mimeType: "image/gif" };
}
