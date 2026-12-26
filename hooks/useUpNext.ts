/**
 * Up next
 * =======
 * The songs that follow a song popped out on its own, in the Music page's
 * most played order: the ones below it in the chart, then round to the top.
 * Handed to the corner player, so they really do play one after another.
 * Same rules as web's hooks/use-up-next.
 *
 * @module hooks/useUpNext
 */

import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { isVisibleInMusic } from "../components/Music/music-curation";
import { useUser } from "../context/AuthContext";
import { queueAfterAudioPost, type AudioPostTrack } from "../libs/audio-post-playback";
import { playlistMedia } from "../libs/playlistPlay";
import { getNFTs } from "../services/nft.service";
import type { UnifiedFeedItem } from "../services/feed.unified.service";
import { useHomePostFilter } from "./useHomePostFilter";

const UP_NEXT_SONGS = 50;

/** The chart from the song after `tokenId`, wrapping round; all of it when the song is not in it. */
export function songsAfter(chart: AudioPostTrack[], tokenId: string): AudioPostTrack[] {
  const at = chart.findIndex((track) => track.tokenId === tokenId);
  return at < 0 ? chart : [...chart.slice(at + 1), ...chart.slice(0, at)];
}

export function useUpNext(open: boolean, tokenId: string | null, queueLength: number) {
  const { t } = useTranslation();
  const user = useUser();
  const address = user?.walletAddress || user?.address || undefined;
  const publicPost = useHomePostFilter();
  const wanted = open && !!tokenId && queueLength < 2;

  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ["audio-up-next", address],
    queryFn: async () => (await getNFTs({ postType: "feed-audio", unit: UP_NEXT_SONGS, sortMode: "trending", address })).result || [],
    enabled: wanted,
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (!wanted || !tokenId || !data) return;
    const rows = data.filter((post) => publicPost(post) && isVisibleInMusic(post)) as unknown as UnifiedFeedItem[];
    queueAfterAudioPost(songsAfter(playlistMedia(rows, t("audioPost.untitled"), t("audioPost.creator")).tracks, tokenId));
  }, [wanted, tokenId, data, publicPost, t]);

  return { isLoading: wanted && isFetching, isError: wanted && isError, retry: refetch };
}
