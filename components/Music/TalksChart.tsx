/**
 * Talks: town halls and other stage recordings, and podcasts people posted.
 * Listed apart from the songs, most listened first. Port of web's `TalksChart`.
 *
 * @module components/Music/TalksChart
 */

import React, { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";

import ChartShelf, { type ChartShelfRow } from "./ChartShelf";
import { RecordedPanel } from "./StagesChart";
import { isVisibleInMusic } from "./music-curation";
import { useHomePostFilter } from "../../hooks/useHomePostFilter";
import { useUser } from "../../context/AuthContext";
import { getNFTs, type GetNFTsResult } from "../../services/nft.service";
import { isTalk, isTownHall } from "../../libs/music-talks";
import { listStageRecordings, type RankedStage } from "../../libs/stage-search";
import { getImageUrl, storedAvatarSources } from "../../libs/misc";
import { resolveViewCount } from "../../libs/numbers.util";
import { stageDuration } from "../Stages/StageCards";
import { secondsToHMMSS } from "../../libs/date.util";
import { someone } from "../../libs/person-name";

type TalkKind = "all" | "townHalls" | "podcasts";
type Talk = { row: ChartShelfRow; plays: number; stage?: RankedStage; post?: GetNFTsResult };

/** Audio posts are few enough to read in one go; the talks are picked out here. */
const POSTS = 100;

const TalksChart: React.FC<{
  /** Draws the player for a posted talk: the pages keep track of what is on screen in their own way. */
  renderPost: (post: GetNFTsResult, folded: boolean) => React.ReactNode;
  full?: boolean;
  onPick?: () => void;
}> = ({ renderPost, full, onPick }) => {
  const { t } = useTranslation();
  const user = useUser();
  const address = user?.walletAddress || user?.address || undefined;
  const publicPost = useHomePostFilter();
  const [kind, setKind] = useState<TalkKind>("all");
  const stages = useQuery({ queryKey: ["music-talk-stages"], queryFn: listStageRecordings, staleTime: 5 * 60_000 });
  const posts = useQuery({
    queryKey: ["music-talks", address],
    queryFn: async () =>
      ((await getNFTs({ postType: "feed-audio", unit: POSTS, sortMode: "trending", address })).result || []).filter((post) => isVisibleInMusic(post) && isTalk(post)),
    staleTime: 5 * 60_000,
  });

  const talks = useMemo<Talk[]>(() => {
    const listens = (count: number) => (count ? t("audioPost.listens", { count }) : "");
    return [
      ...(stages.data ?? []).map((stage) => ({
        stage,
        plays: stage.total_listens ?? 0,
        row: {
          id: `stage-${stage.id}`,
          artist: stage.host_wallet_address,
          title: stage.title,
          subtitle: [stage.host_username ? `@${stage.host_username}` : someone(), listens(stage.total_listens ?? 0)].filter(Boolean).join(" · "),
          thumb: stage.cover_image_url || undefined,
          face: { ...storedAvatarSources(stage.host_avatar, stage.host_wallet_address, 44), name: stage.host_username || undefined },
          trailing: stageDuration(stage, true) ?? undefined,
        },
      })),
      ...(posts.data ?? []).filter(publicPost).map((post, index) => {
        const any = post as any;
        const plays = resolveViewCount(post) || 0;
        const by = any.minterDisplayName || any.minterUsername || any.mintername || "";
        const title = post.name?.trim() || String(any.description || "").split("\n")[0].trim();
        const cover = any.thumbnail || post.thumbnailUrl || post.imageUrl || "";
        return {
          post,
          plays,
          row: {
            id: String(post.tokenId ?? post.id ?? index),
            artist: post.minter || post.minterUsername || post.mintername,
            // Many voice posts have no title: then it is named after who is talking.
            title: title || by,
            subtitle: [title && by, listens(plays)].filter(Boolean).join(" · "),
            thumb: cover ? getImageUrl(cover, 160) : undefined,
            face: { ...storedAvatarSources(any.minterUser?.avatarImageUrl || any.minterAvatarUrl, post.minter || "", 44), name: by || undefined },
            trailing: any.audioDuration ? secondsToHMMSS(any.audioDuration)?.replace(/^0(?=\d:)/, "") : undefined,
          },
        };
      }),
    ].sort((a, b) => b.plays - a.plays);
  }, [stages.data, posts.data, publicPost, t]);

  const rows = useMemo(
    () => talks.filter((talk) => kind === "all" || (kind === "podcasts" ? !!talk.post : isTownHall(talk.stage?.title))).map((talk) => talk.row),
    [talks, kind],
  );
  const sorts = useMemo<{ value: TalkKind; label: string }[]>(() => [
    { value: "all", label: t("music.all") },
    { value: "townHalls", label: t("music.townHalls", { defaultValue: "Town halls" }) },
    { value: "podcasts", label: t("music.podcasts") },
  ], [t]);
  const renderSelected = useCallback((id: string, { folded }: { folded: boolean }) => {
    const talk = talks.find((item) => item.row.id === id);
    if (talk?.stage) return <RecordedPanel space={talk.stage} />;
    return talk?.post ? renderPost(talk.post, folded) : null;
  }, [talks, renderPost]);

  return (
    <ChartShelf<TalkKind>
      compact
      full={full}
      onPick={onPick}
      icon="Mic"
      title={t("music.talks", { defaultValue: "Talks" })}
      sorts={sorts}
      sort={kind}
      onSort={setKind}
      rows={rows}
      loading={!talks.length && (stages.isLoading || posts.isLoading)}
      onRetry={!talks.length && (stages.isLoadingError || posts.isLoadingError) ? () => Promise.all([stages.refetch(), posts.refetch()]) : undefined}
      emptyText={t("music.noTalks", { defaultValue: "No talks yet" })}
      thumbs="square"
      renderSelected={renderSelected}
    />
  );
};

export default React.memo(TalksChart);
