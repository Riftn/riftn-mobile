import { apiClient } from "../libs/api.client";

/** A song's own lyrics (riftn-backend src/post-lyrics). Empty text means none. */
export async function getPostLyrics(tokenId: number, signedIn: boolean): Promise<{ text: string }> {
  return apiClient.get(`/post-lyrics/${tokenId}`, { isAuthRequired: signedIn, quiet: true });
}

export async function savePostLyrics(tokenId: number, text: string): Promise<{ text: string }> {
  return apiClient.put(`/post-lyrics/${tokenId}`, { text }, { isAuthRequired: true });
}
