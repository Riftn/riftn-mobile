import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { rankActivity, RIFTN_ACCOUNT, type Extra } from "./activity";
import { useNavigation } from "@react-navigation/native";
import { useStages } from "../../context/StageContext";
import { useStagesLoading } from "../../hooks/useStages";
import { useHomePostFilter } from "../../hooks/useHomePostFilter";
import { useKidsModeLock } from "../../hooks/useKidsModeLock";
import { liveStreamsQuery, liveStreamRows } from "../../hooks/useLiveStreams";
import { getEvents } from "../../services/events.service";
import { extractReplayUrl } from "../../libs/live-replay";
import { buildCdnPath } from "../../libs/misc";
import { liveThumbnailFor } from "../../libs/live-ingest";
import { getNFTs } from "../../services/nft.service";
import { CHAIN_LABEL } from "../../services/nft-market.service";
import { resolveViewCount } from "../../libs/numbers.util";
import { collect } from "../../services/collect.service";
import { ScreenNames } from "../../navigation/ScreenNames";
import { openPostOverStory } from "../../navigation/openPostOverStory";

interface Stream {
  _id?: string;
  streamId?: string;
  tokenId?: string | number;
  address?: string;
  account?: { address?: string; displayName?: string | null; username?: string | null; avatarImageUrl?: string | null };
  streamer?: Stream["account"];
  status?: string;
  scheduledAt?: string;
  scheduledFor?: string;
  endedAt?: string;
}

export function useExtraActivity(viewer: string, enabled: boolean) {
  const kids = useKidsModeLock();
  const visible = useHomePostFilter();
  const active = enabled && !kids;
  const navigation = useNavigation<any>();
  const { scheduledSpaces: spaces } = useStages();
  const stagesLoading = useStagesLoading();
  const live = useQuery({ ...liveStreamsQuery, enabled: active });
  const streams: Stream[] = liveStreamRows(live.data);
  // One more try: a list that fails takes its tile out of the row.
  const options = { enabled: active, staleTime: 120_000, retry: 1 };
  const market = useQuery({
    ...options, queryKey: ["shelf-mints", viewer],
    queryFn: () => collect.activity({ includePayments: false, limit: 60 }),
  });
  const official = useQuery({
    ...options, queryKey: ["shelf-official", viewer],
    queryFn: async () => (await getNFTs({ minter: RIFTN_ACCOUNT, sortBy: "createdAt", unit: 4 })).result,
  });
  const events = useQuery({ ...options, queryKey: ["shelf-events", viewer], queryFn: () => getEvents("upcoming") });
  const loading = active && (stagesLoading || live.isLoading || market.isLoading || official.isLoading || events.isLoading);
  // Five lists answer one after another while the app opens, and each answer
  // redraws this. The rows only change with what is in them, or once a minute.
  const minute = Math.floor(Date.now() / 60_000);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `streams` is read from live.data, `minute` lets old rows leave
  const rows = useMemo(() => active ? rowsOf() : [], [active, spaces, live.data, visible, market.data, events.data, official.data, navigation, minute]);
  return { rows, loading };

  function rowsOf() {
    const rows: Extra[] = [];
    for (const stage of spaces) {
      if (!stage.scheduled_at || stage.status !== "scheduled") continue;
      const wallet = stage.host_wallet_address;
      rows.push({ kind: "scheduledStage", id: stage.id, wallet, name: stage.host_username || wallet,
        avatar: stage.host_avatar, at: stage.scheduled_at, title: stage.title, path: "/stages/" + stage.id, open: () => navigation.navigate(ScreenNames.Stages, { scheduledId: stage.id }) });
    }
    for (const stream of streams) {
      const id = stream._id || stream.streamId;
      const account = stream.account || stream.streamer;
      const wallet = stream.address || account?.address;
      if (!id || !wallet || !visible(stream)) continue;
      const thumb = (stream as { thumbnail?: string; thumbnailUrl?: string }).thumbnail || (stream as { thumbnailUrl?: string }).thumbnailUrl;
      const identity = { id, wallet, name: account?.displayName || account?.username || wallet, avatar: account?.avatarImageUrl,
        cover: thumb ? (thumb.startsWith("http") ? thumb : buildCdnPath(thumb) ?? null) : liveThumbnailFor(stream as never) ?? null,
        title: (stream as { title?: string }).title ?? null };
      const at = stream.scheduledFor || stream.scheduledAt;
      if (at && stream.status?.toLowerCase() === "scheduled" && stream.tokenId != null) {
        rows.push({ ...identity, kind: "scheduledLive", at, tokenId: String(stream.tokenId), path: "/app/post/" + stream.tokenId, open: () => void openPostOverStory(navigation, String(stream.tokenId)) });
      } else if (stream.endedAt && extractReplayUrl(stream)) {
        rows.push({ ...identity, kind: "replay", at: stream.endedAt, replayUrl: extractReplayUrl(stream) ?? null, path: "/app/post/" + (stream.tokenId ?? id),
          tokenId: stream.tokenId != null ? String(stream.tokenId) : null,
          open: () => navigation.navigate(ScreenNames.LiveViewer, { streamId: id, tokenId: stream.tokenId, isLive: false }) });
      }
    }
    for (const event of market.data?.items || []) {
      const id = event.item.postId;
      if (!id || event.verb !== "minted") continue;
      const actor = event.actor;
      rows.push({ kind: "mint", id, wallet: actor.address, name: actor.displayName || actor.username || actor.address,
        avatar: actor.avatarImageUrl, at: event.at, cover: event.item.image, title: event.item.name, tokenId: id,
        price: event.amount != null && event.amount > 0 && event.symbol ? `${+event.amount.toFixed(4)} ${event.symbol}` : null,
        nft: event.item.chainId != null && event.item.contract && event.item.tokenId
          ? { chainId: event.item.chainId, contract: event.item.contract, tokenId: event.item.tokenId } : undefined,
        chain: event.item.chainId === 56 ? "BNB Chain" : CHAIN_LABEL[event.item.chainId ?? 0], path: "/app/post/" + id + "/info",
        openPost: () => void openPostOverStory(navigation, id),
        open: () => navigation.navigate(ScreenNames.PostInfo, { tokenId: id }) });
    }
    for (const event of events.data || []) {
      if (event.is_private || event.community_id || !event.event_number) continue;
      const wallet = event.creator_wallet_address;
      rows.push({ kind: "event", id: event.id, wallet, name: event.creator_username || wallet, avatar: event.creator_avatar,
        at: event.starts_at, cover: event.cover_image_url, title: event.title,
        place: event.location && !/^https?:/i.test(event.location) ? event.location : null, going: event.going_count, rsvpOpen: !event.gate_fee, event, path: "/app/events/" + event.event_number, open: () => navigation.navigate(ScreenNames.Events, { eventNumber: String(event.event_number) }) });
    }
    const news = official.data?.filter(p => p.minter?.toLowerCase() === RIFTN_ACCOUNT && p.tokenId != null && visible(p)) ?? [];
    for (const post of news.slice(0, 3)) rows.push({ kind: "post", id: String(post.tokenId), wallet: RIFTN_ACCOUNT, name: "Riftn",
      avatar: post.minterAvatarUrl || post.minterUser?.avatarImageUrl || post.creator?.avatarImageUrl,
      at: post.createdAt, cover: (post as { imageUrl?: string }).imageUrl || null, title: (post as { title?: string }).title || null,
      text: (post as { description?: string }).description || null, tokenId: String(post.tokenId), video: (post as { videoUrl?: string }).videoUrl || null, views: resolveViewCount(post), path: "/app/post/" + post.tokenId, open: () => void openPostOverStory(navigation, String(post.tokenId), post) });
    return rankActivity(rows, Date.now());
  }
}
