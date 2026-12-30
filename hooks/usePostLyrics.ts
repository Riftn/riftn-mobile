import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuthState } from "../context/AuthContext";
import { ownLyricLines } from "../libs/own-lyrics";
import { getPostLyrics } from "../services/post-lyrics.service";
import { useTranscript } from "./useTranscript";

export const postLyricsKey = (tokenId: string | number) => ["post-lyrics", String(tokenId)] as const;

export function usePostLyricsText(tokenId: string | number, enabled = true) {
  const { isSignedIn } = useAuthState();
  const id = Number(tokenId);
  return useQuery({
    queryKey: postLyricsKey(tokenId),
    queryFn: async () => (await getPostLyrics(id, isSignedIn)).text,
    enabled: enabled && id > 0,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/** The creator's words, with times where the song's transcript has them. */
export function usePostLyrics(tokenId: string | number, kind: "audio" | "video", enabled = true) {
  const { data: text } = usePostLyricsText(tokenId, enabled);
  const { transcript } = useTranscript(kind, text ? String(tokenId) : null);
  const segments = transcript?.segments;
  return useMemo(() => (text ? ownLyricLines(text, segments) : []), [text, segments]);
}
