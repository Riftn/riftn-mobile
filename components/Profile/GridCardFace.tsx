import React, { memo, useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path } from "react-native-svg";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import EntityCover from "../covers/EntityCover";
import GeneratedEventCover from "../Events/GeneratedEventCover";
import GeneratedStageCover from "../Stages/GeneratedStageCover";
import { supabase } from "../../services/supabase";
import { getNFT } from "../../services/nft.service";
import { getCommunityBySlug, previewCommunityInvite } from "../../services/communities.service";
import { getAccount } from "../../services/user.service";
import { useStoreById, useStoreListing } from "../../hooks/useStores";
import { usePoll } from "../../hooks/usePolls";
import { fetchLinkPreview, getLinkPreviewFavicon, getLinkPreviewImage, peekLinkPreview } from "../../libs/link-preview";
import { storageImageSource } from "../../libs/cdnImage";
import { getAvatarUrl } from "../../libs/misc";
import { formatCompactNumber } from "../../libs/numbers.util";
import { nftToReplyPost, resolveReplyPostThumbnail } from "../../libs/replyPostDisplay";
import { FormatMark } from "./FormatMark";
import { linkHost, type GridCardKind, type TextCard } from "../../libs/gridCard";
import { parseSpotifyLink, type SpotifyLink } from "../../libs/spotify";
import { useSpotifyOnScreen } from "../../libs/spotify-player";
import type { LinkPreviewData } from "../../libs/link-preview";
import { outsideImage } from "../../libs/outside-image";
import { xPostParts } from "../../libs/x-preview";
import { GRIP_ROOM } from "./GridDrag";
import { KeepDarkScope } from "../../libs/jsx/tone";
import BlurSafeImage from "../common/BlurSafeImage";
import { PlayGlyph, SpotifyEq, SpotifyLogo, SpotifyProgress, useSpotifyControls, useSpotifyItem } from "../common/SpotifyCard";

/**
 * Grid card faces
 * ===============
 * A profile grid post that carries a card in the feed (a stage, an event, a
 * poll, a quoted or shared post, a link preview, a community, a shop item, a
 * profile) is drawn as a small copy of that card: the card's picture on top,
 * its name under it, and a pill top-left saying what it is. A stage that is on
 * right now gets a red "Live stage" pill. A link's picture fills the tile.
 *
 * Each face reads the same query the feed's DehubLinkCard reads (same key), so
 * a card seen in the feed is instant here. While a card loads, or if it can't
 * be read, the tile stays the text poster it was, with the pill added.
 * Same tiles as the web grid (components/app/profile/GridCardTile).
 */

const COVER_WIDTH = 260;


/** Ink for the tile the face sits on (the poster's own palette). */
export interface GridPalette {
  ink: string;
  sub: string;
  glass: string;
  line: string;
}

/** What this tile is: its format icon top right (FormatMark). Over a poster (no picture) it takes the poster's ink. */
export function GridKindPill({ kind, live, palette }: { kind: GridCardKind; live?: boolean; inline?: boolean; palette?: GridPalette }) {
  return <FormatMark kind={kind} live={live} poster={palette} />;
}

interface FaceProps {
  words: string;
  /** Pinned chip; it takes the pill's place. */
  chip?: React.ReactNode;
  fallback: React.ReactElement;
  palette: GridPalette;
  /** Own profile: a move grip sits bottom right. */
  hasGrip?: boolean;
  /** Told when a picture fills the whole tile, so what sits on top of it can turn white. */
  onPicture?: (on: boolean) => void;
}

function CoverFace({ kind, live, cover, title, sub, chip, palette }: { kind: GridCardKind; live?: boolean; cover: React.ReactNode; title: string; sub?: string; chip?: React.ReactNode; palette: GridPalette }) {
  return (
    <View style={StyleSheet.absoluteFill}>
      <View style={[styles.cover, { backgroundColor: palette.glass }]}>{cover}</View>
      <View style={styles.body}>
        <Text numberOfLines={3} style={[styles.title, { color: palette.ink }]}>{title}</Text>
        {!!sub && <Text numberOfLines={1} style={[styles.sub, { color: palette.sub }]}>{sub}</Text>}
      </View>
      {chip}<GridKindPill kind={kind} live={live} />
    </View>
  );
}

const coverImage = (uri: string | null | undefined) =>
  uri ? <Image source={storageImageSource(uri, COVER_WIDTH)} style={StyleSheet.absoluteFill} contentFit="cover" transition={0} /> : null;

function fmtWhen(d: Date): string {
  try {
    return d.toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });
  } catch {
    return d.toISOString().slice(0, 16).replace("T", " ");
  }
}

function fmtDay(d: Date): string {
  try {
    return d.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  } catch {
    return d.toISOString().slice(0, 16).replace("T", " ");
  }
}

const StageFace = ({ stageId, shortId, chip, fallback, palette }: FaceProps & { stageId?: string; shortId?: string }) => {
  const { t } = useTranslation();
  // Same key and query as DehubLinkCard's stage card.
  const { data } = useQuery({
    queryKey: ["dehub-link", "stage", stageId ?? `short:${shortId}`],
    enabled: !!stageId || !!shortId,
    queryFn: async () => {
      const query = supabase.from("audio_spaces").select("*");
      const { data, error } = await (stageId ? query.eq("id", stageId) : query.eq("short_id", Number(shortId))).maybeSingle();
      if (error) throw error;
      return data as any;
    },
    staleTime: 60_000,
  });
  if (!data) return fallback;
  const live = data.status === "live";
  const ended = data.status === "ended";
  const starts = data.scheduled_at ? new Date(data.scheduled_at) : null;
  const here = Math.max(1, (data.speaker_count || 1) + (data.listener_count || 0));
  const sub = live
    ? t("profile.gridCard.listening", { count: here, value: formatCompactNumber(here), defaultValue: "{{value}} listening" })
    : ended
      ? data.total_listens
        ? t("profile.gridCard.listens", { count: data.total_listens, value: formatCompactNumber(data.total_listens), defaultValue: "{{value}} listens" })
        : t("stages.ended", "Ended")
      : starts
        ? fmtWhen(starts)
        : undefined;
  return (
    <CoverFace
      kind="stage"
      live={live}
      chip={chip}
      palette={palette}
      title={data.title}
      sub={sub}
      cover={data.cover_image_url ? coverImage(data.cover_image_url) : <View style={styles.stagePoster}><GeneratedStageCover stage={data} /></View>}
    />
  );
};

const EventFace = ({ eventNumber, chip, fallback, palette }: FaceProps & { eventNumber: string }) => {
  // Same key and query as DehubLinkCard's event card.
  const { data } = useQuery({
    queryKey: ["dehub-link", "event", eventNumber],
    queryFn: async () => {
      const { data, error } = await supabase.from("community_events").select("*").eq("event_number", Number(eventNumber)).maybeSingle();
      if (error) throw error;
      return data as any;
    },
    staleTime: 60_000,
  });
  if (!data) return fallback;
  const start = data.starts_at ? new Date(data.starts_at) : null;
  return (
    <CoverFace
      kind="event"
      chip={chip}
      palette={palette}
      title={data.title}
      sub={start ? fmtDay(start) : undefined}
      cover={data.cover_image_url ? coverImage(data.cover_image_url) : <GeneratedEventCover event={data} variant="day" style={StyleSheet.absoluteFill} />}
    />
  );
};

const PollFace = ({ tokenId, words, chip, fallback, palette }: FaceProps & { tokenId: number }) => {
  const { t } = useTranslation();
  const { poll } = usePoll(tokenId) as any;
  if (!poll) return fallback;
  const options: { index: number; text: string; voteCount: number }[] = poll.options || [];
  const total = poll.totalVotes || options.reduce((n, o) => n + (o.voteCount || 0), 0);
  return <PollBody poll={poll} options={options} total={total} words={words} chip={chip} palette={palette} t={t} />;
};

function PollBody({ poll, options, total, words, chip, palette, t }: any) {
  return (
    <View style={StyleSheet.absoluteFill}>
      <View style={styles.padded}>
        <Text numberOfLines={2} style={[styles.title, { color: palette.ink }]}>{poll.question || words}</Text>
        {options.slice(0, 3).map((o: any) => {
          const share = total ? o.voteCount / total : 0;
          return (
            <View key={o.index} style={[styles.opt, { borderColor: palette.line }]}>
              <View style={[styles.optFill, { width: `${Math.round(share * 100)}%`, backgroundColor: palette.glass }]} />
              <Text numberOfLines={1} style={[styles.optText, { color: palette.ink }]}>{o.text}</Text>
              <Text style={[styles.optPct, { color: palette.sub }]}>{Math.round(share * 100)}%</Text>
            </View>
          );
        })}
        <Text numberOfLines={1} style={[styles.sub, { color: palette.sub, marginTop: "auto" }]}>
          {t("profile.gridCard.votes", { count: total, value: formatCompactNumber(total), defaultValue: "{{value}} votes" })}
        </Text>
      </View>
      {chip}<GridKindPill kind="poll" palette={palette} />
    </View>
  );
}

/** A post inside a post: quotes and links to another Riftn post. */
function PostInPost({ kind, raw, tokenId, words, chip, palette }: { kind: GridCardKind; raw: any; tokenId: number; words: string; chip?: React.ReactNode; palette: GridPalette }) {
  const r = raw?.result || raw || {};
  const thumb = resolveReplyPostThumbnail(nftToReplyPost(r, tokenId), tokenId);
  const name = r.minterUser?.displayName || r.minterUser?.username || r.minterDisplayName || r.minterUsername || "";
  const text = String(r.name || r.title || r.description || "").replace(/\s+/g, " ").trim();
  return (
    <View style={StyleSheet.absoluteFill}>
      <View style={styles.padded}>
        {!!words && <Text numberOfLines={2} style={[styles.own, { color: palette.ink }]}>{words}</Text>}
        <View style={[styles.quoted, { borderColor: palette.line, backgroundColor: palette.glass }]}>
          {!!thumb && <Image source={{ uri: thumb }} style={styles.quotedImg} contentFit="cover" transition={0} />}
          {!!name && <Text numberOfLines={1} style={[styles.quotedName, { color: palette.ink }]}>{name}</Text>}
          {!!text && <Text numberOfLines={thumb ? 1 : 3} style={[styles.sub, { color: palette.sub }]}>{text}</Text>}
        </View>
      </View>
      {chip}<GridKindPill kind={kind} palette={palette} />
    </View>
  );
}

const PostFace = ({ kind, tokenId, seed, words, chip, fallback, palette }: FaceProps & { kind: GridCardKind; tokenId: string; seed?: any }) => {
  const { data } = useQuery({
    queryKey: ["grid-card-post", tokenId],
    queryFn: () => getNFT(tokenId),
    enabled: !seed && !!tokenId,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const raw = seed || data;
  if (!raw) return fallback;
  return <PostInPost kind={kind} raw={raw} tokenId={Number(tokenId) || 0} words={words} chip={chip} palette={palette} />;
};

const LinkFace = ({ url, chip, fallback, palette, hasGrip, onPicture }: FaceProps & { url: string }) => {
  const { data } = useQuery({
    queryKey: ["grid-link-preview", url],
    queryFn: () => fetchLinkPreview(url),
    initialData: () => peekLinkPreview(url) ?? undefined,
    staleTime: 30 * 60_000,
    retry: false,
  });
  if (!data?.title) return fallback;
  return <LinkFaceBody key={data.image ?? ""} url={url} preview={data} chip={chip} palette={palette} hasGrip={hasGrip} onPicture={onPicture} />;
};

const XLogo = ({ size, color }: { size: number; color: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path fill={color} d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </Svg>
);

/**
 * A link in the grid. Its picture fills the tile with the page's name and site
 * over a dark fade, dark in every theme. With no picture (every X post, or one
 * that fails to load) the words take the tile instead.
 */
function LinkFaceBody({ url, preview, chip, palette, hasGrip, onPicture }: { url: string; preview: LinkPreviewData; chip?: React.ReactNode; palette: GridPalette; hasGrip?: boolean; onPicture?: (on: boolean) => void }) {
  const [noPicture, setNoPicture] = useState(false);
  const [noIcon, setNoIcon] = useState(false);
  const image = noPicture ? null : getLinkPreviewImage(url, preview.image);
  const pictured = !!image;
  useEffect(() => {
    onPicture?.(pictured);
    return () => onPicture?.(false);
  }, [pictured, onPicture]);
  const xPost = xPostParts(preview);
  const icon = getLinkPreviewFavicon(url);
  const ink = pictured ? "#FFFFFF" : palette.ink;
  const site = (
    <View style={[styles.linkSite, hasGrip && styles.linkSiteGrip]}>
      {xPost
        ? <XLogo size={11} color={ink} />
        : icon && !noIcon && <Image source={{ uri: icon }} style={styles.linkIcon} contentFit="cover" transition={0} onError={() => setNoIcon(true)} />}
      <Text numberOfLines={1} style={[styles.linkHost, { color: ink }]}>{xPost ? xPost.handle : linkHost(url)}</Text>
    </View>
  );
  if (image) {
    return (
      <KeepDarkScope>
        <View className="dark-surface" style={StyleSheet.absoluteFill}>
          <Image source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit="cover" transition={0} onError={() => setNoPicture(true)} />
          <LinearGradient colors={["rgba(0,0,0,0.4)", "rgba(0,0,0,0)", "rgba(0,0,0,0)", "rgba(0,0,0,0.68)", "rgba(0,0,0,0.9)"]} locations={[0, 0.24, 0.3, 0.58, 0.8]} style={StyleSheet.absoluteFill} />
          <View style={styles.linkFoot}>
            <Text numberOfLines={3} style={[styles.linkTitle, { color: ink }]}>{preview.title}</Text>
            {site}
          </View>
          {chip}<GridKindPill kind="link" />
        </View>
      </KeepDarkScope>
    );
  }
  // The first line stops short of the format icon; under a pinned chip it starts lower and runs full width.
  const clear = chip ? null : styles.linkClear;
  return (
    <View style={StyleSheet.absoluteFill}>
      {xPost && <View pointerEvents="none" style={styles.linkMark}><XLogo size={78} color={palette.ink} /></View>}
      <View style={[styles.linkBody, !!chip && styles.linkBodyChip]}>
        {xPost && <Text numberOfLines={1} style={[styles.linkTitle, styles.linkName, clear, { color: ink }]}>{xPost.name}</Text>}
        <Text numberOfLines={chip ? 5 : 6} style={[styles.linkTitle, !xPost && clear, { color: ink }]}>{xPost ? xPost.text : preview.title}</Text>
        <View style={styles.linkSpace} />
        {site}
      </View>
      {chip}<GridKindPill kind="link" palette={palette} />
    </View>
  );
}

/**
 * A Spotify post in the grid: the cover over its own blur, like an audio
 * tile, with a green Play that plays it right here. The rest of the tile
 * still opens the post. Media tile, so dark in every theme.
 */
const SpotifyFace = ({ url, link, chip, fallback }: FaceProps & { url: string; link: SpotifyLink }) => {
  const { data } = useQuery({
    queryKey: ["grid-link-preview", url],
    queryFn: () => fetchLinkPreview(url),
    initialData: () => peekLinkPreview(url) ?? undefined,
    staleTime: 30 * 60_000,
    retry: false,
  });
  if (!data?.title) return fallback;
  return <SpotifyFaceBody preview={data} link={link} chip={chip} />;
};

function SpotifyFaceBody({ preview, link, chip }: { preview: LinkPreviewData; link: SpotifyLink; chip?: React.ReactNode }) {
  const { t } = useTranslation();
  const item = useSpotifyItem(preview, link);
  const { isCurrent, isPlaying, isLoading, play } = useSpotifyControls(item);
  useSpotifyOnScreen(link.uri);
  const image = preview.image ? outsideImage(preview.image) : "";
  return (
    <KeepDarkScope>
      <View className="dark-surface" style={[StyleSheet.absoluteFill, styles.spotifyBg]}>
        {!!image && <BlurSafeImage source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={18} transition={0} />}
        <View style={[StyleSheet.absoluteFill, styles.spotifyDim]} />
        <View style={styles.spotifyCoverWrap}>
          <View style={styles.spotifyCover}>
            {image ? <Image source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit="cover" transition={0} /> : <View style={[StyleSheet.absoluteFill, styles.center]}><SpotifyLogo size={24} /></View>}
            <TouchableOpacity
              onPress={play}
              hitSlop={10}
              style={[styles.spotifyPlay, isPlaying && styles.spotifyPlayOn]}
              accessibilityRole="button"
              accessibilityLabel={`${isPlaying ? t("spotify.pause", { defaultValue: "Pause" }) : t("spotify.play", { defaultValue: "Play" })}: ${item.title}`}
            >
              {isLoading ? <ActivityIndicator size="small" color="#000000" /> : <PlayGlyph paused={!isPlaying} size={13} />}
            </TouchableOpacity>
          </View>
        </View>
        <View style={styles.spotifyText} pointerEvents="none">
          <View style={styles.spotifyTitleRow}>
            {isCurrent && <SpotifyEq playing={isPlaying} height={9} />}
            <Text numberOfLines={1} style={styles.spotifyTitle}>{item.title}</Text>
          </View>
          <Text numberOfLines={1} style={styles.spotifySub}>{item.subtitle}</Text>
        </View>
        {isCurrent && <SpotifyProgress active times={false} style={styles.spotifyBar} />}
        {chip}<GridKindPill kind="spotify" />
      </View>
    </KeepDarkScope>
  );
}

const CommunityFace = ({ slug, chip, fallback, palette }: FaceProps & { slug: string }) => {
  const { t } = useTranslation();
  const { data } = useQuery({ queryKey: ["dehub-link", "community", slug], queryFn: () => getCommunityBySlug(slug), staleTime: 5 * 60_000 });
  if (!data) return fallback;
  return (
    <CoverFace
      kind="community"
      chip={chip}
      palette={palette}
      title={data.name}
      sub={t("profile.gridCard.members", { count: data.member_count ?? 0, value: formatCompactNumber(data.member_count ?? 0), defaultValue: "{{value}} members" })}
      cover={coverImage(data.banner_url || data.avatar_url) ?? <EntityCover kind="community" source={{ id: data.id, title: data.name }} variant="scene" style={StyleSheet.absoluteFill} />}
    />
  );
};

const InviteFace = ({ code, chip, fallback, palette }: FaceProps & { code: string }) => {
  const { t } = useTranslation();
  const { data } = useQuery({ queryKey: ["dehub-link", "invite", code], queryFn: () => previewCommunityInvite(code), staleTime: 30_000, retry: false });
  const d: any = data;
  if (!d?.is_valid || !d.name) return fallback;
  return (
    <CoverFace
      kind="community"
      chip={chip}
      palette={palette}
      title={d.name}
      sub={typeof d.member_count === "number" ? t("profile.gridCard.members", { count: d.member_count, value: formatCompactNumber(d.member_count), defaultValue: "{{value}} members" }) : undefined}
      cover={coverImage(d.banner_url || d.avatar_url) ?? <EntityCover kind="community" source={{ id: code, title: d.name }} variant="scene" style={StyleSheet.absoluteFill} />}
    />
  );
};

const ListingFace = ({ listingId, chip, fallback, palette }: FaceProps & { listingId: string }) => {
  const { data } = useStoreListing(listingId);
  const d: any = data;
  if (!d) return fallback;
  const images = Array.isArray(d.images) ? (d.images as string[]) : [];
  const price = Number(d.price) || 0;
  return (
    <CoverFace
      kind="shop"
      chip={chip}
      palette={palette}
      title={d.title}
      sub={price > 0 ? `$${price.toLocaleString(undefined, { minimumFractionDigits: price % 1 ? 2 : 0, maximumFractionDigits: 2 })}` : d.stores?.name}
      cover={coverImage(images[0])}
    />
  );
};

const StoreFace = ({ storeId, chip, fallback, palette }: FaceProps & { storeId: string }) => {
  const { t } = useTranslation();
  const { data } = useStoreById(storeId);
  const d: any = data;
  if (!d) return fallback;
  return <CoverFace kind="shop" chip={chip} palette={palette} title={d.name || t("stores.store", "Store")} cover={coverImage(d.banner_url || d.avatar_url) ?? <EntityCover kind="store" source={{ id: d.id, title: d.name }} variant="scene" style={StyleSheet.absoluteFill} />} />;
};

const ProfileFace = ({ username, chip, fallback, palette }: FaceProps & { username: string }) => {
  const { data } = useQuery({ queryKey: ["dehub-link", "profile", username.toLowerCase()], queryFn: () => getAccount(username), staleTime: 5 * 60_000 });
  const user: any = (data as any)?.result ?? data;
  if (!user || (!user.username && !user.address)) return fallback;
  const handle = String(user.username || username).replace("@", "");
  const avatar = user.avatarImageUrl || user.avatarUrl || user.avatar_url;
  const uri = avatar ? getAvatarUrl(avatar) : "";
  return (
    <CoverFace
      kind="profile"
      chip={chip}
      palette={palette}
      title={user.displayName || user.display_name || handle}
      sub={`@${handle}`}
      cover={uri ? <View style={[StyleSheet.absoluteFill, styles.center]}><Image source={{ uri }} style={styles.avatar} contentFit="cover" transition={0} /></View> : null}
    />
  );
};

interface GridCardFaceProps extends FaceProps {
  card: TextCard;
  tokenId: number;
  item: any;
}

/** The face for a text post that carries a card. Falls back to the poster while it loads. */
function GridCardFaceComponent({ card, tokenId, item, ...face }: GridCardFaceProps) {
  const link = card.link;
  switch (card.kind) {
    case "quote": {
      const quotedId = String(item?.quotedTokenId ?? item?.quotedPost?.tokenId ?? "");
      return <PostFace {...face} kind="quote" tokenId={quotedId} seed={item?.quotedPost || undefined} />;
    }
    case "sharedPost":
      return link?.tokenId ? <PostFace {...face} kind="sharedPost" tokenId={link.tokenId} /> : face.fallback;
    case "stage":
      return <StageFace {...face} stageId={link?.stageId} shortId={link?.stageShortId} />;
    case "event":
      return link?.eventNumber ? <EventFace {...face} eventNumber={link.eventNumber} /> : face.fallback;
    case "community":
      if (link?.code) return <InviteFace {...face} code={link.code} />;
      return link?.slug ? <CommunityFace {...face} slug={link.slug} /> : face.fallback;
    case "shop":
      if (link?.listingId) return <ListingFace {...face} listingId={link.listingId} />;
      return link?.storeId ? <StoreFace {...face} storeId={link.storeId} /> : face.fallback;
    case "profile":
      return link?.username ? <ProfileFace {...face} username={link.username} /> : face.fallback;
    case "link":
      return card.url ? <LinkFace {...face} url={card.url} /> : face.fallback;
    case "spotify": {
      const song = parseSpotifyLink(card.url);
      return card.url && song ? <SpotifyFace {...face} url={card.url} link={song} /> : face.fallback;
    }
    case "poll":
      return <PollFace {...face} tokenId={tokenId} />;
    default:
      // Film, bounty, app and proposal links: the poster with its pill.
      return face.fallback;
  }
}

export const GridCardFace = memo(GridCardFaceComponent);

export const GridPollFace = memo(function GridPollFace({ poll, words, chip, palette }: Omit<FaceProps, "fallback"> & { poll: NonNullable<ReturnType<typeof usePoll>["poll"]> }) {
  const { t } = useTranslation();
  const options = poll.options || [];
  const total = poll.totalVotes || options.reduce((n, o) => n + (o.voteCount || 0), 0);
  return <PollBody poll={poll} options={options} total={total} words={words} chip={chip} palette={palette} t={t} />;
});

const styles = StyleSheet.create({
  cover: { height: "52%", overflow: "hidden" },
  body: { flex: 1, paddingHorizontal: 7, paddingTop: 6, paddingBottom: 6, gap: 3 },
  title: { fontSize: 11.5, lineHeight: 14, fontWeight: "800" },
  sub: { fontSize: 9.5, fontWeight: "600", marginTop: "auto" },
  center: { alignItems: "center", justifyContent: "center" },
  // The generated poster is 16:9; centre it on its own black so the taller cover box has no seam.
  stagePoster: { ...StyleSheet.absoluteFillObject, backgroundColor: "#050506", justifyContent: "center" },
  padded: { flex: 1, paddingHorizontal: 7, paddingTop: 28, paddingBottom: 7, gap: 4 },
  opt: { height: 19, borderRadius: 5, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden", flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 5 },
  optFill: { position: "absolute", left: 0, top: 0, bottom: 0 },
  optText: { fontSize: 9.5, fontWeight: "700", flexShrink: 1 },
  optPct: { fontSize: 9, fontWeight: "700", marginLeft: 3 },
  own: { fontSize: 11, lineHeight: 13.5, fontWeight: "700" },
  quoted: { flex: 1, minHeight: 0, borderRadius: 6, borderWidth: StyleSheet.hairlineWidth, padding: 4, gap: 2, overflow: "hidden" },
  quotedImg: { flex: 1, minHeight: 0, borderRadius: 4 },
  quotedName: { fontSize: 9.5, fontWeight: "800" },
  avatar: { width: "62%", aspectRatio: 1, borderRadius: 999 },
  linkFoot: { position: "absolute", left: 7, right: 7, bottom: 6, gap: 2 },
  linkBody: { flex: 1, paddingHorizontal: 7, paddingTop: 7, paddingBottom: 6, gap: 1 },
  linkBodyChip: { paddingTop: 26 },
  linkSpace: { flex: 1 },
  linkTitle: { fontSize: 11, lineHeight: 13.5, fontWeight: "700" },
  linkName: { fontWeight: "800" },
  linkClear: { marginRight: 18 },
  linkSite: { flexDirection: "row", alignItems: "center", gap: 4, paddingTop: 2 },
  linkSiteGrip: { minHeight: 22, paddingTop: 0, paddingRight: GRIP_ROOM - 7 },
  linkIcon: { width: 11, height: 11, borderRadius: 2.5 },
  linkHost: { flexShrink: 1, fontSize: 9.5, fontWeight: "600", opacity: 0.8 },
  linkMark: { position: "absolute", right: -11, bottom: 10, opacity: 0.07 },
  spotifyBg: { backgroundColor: "#0D0D10" },
  spotifyDim: { backgroundColor: "rgba(0,0,0,0.42)" },
  spotifyCoverWrap: { position: "absolute", top: "15%", left: 0, right: 0, alignItems: "center" },
  spotifyCover: { width: "58%", aspectRatio: 1, borderRadius: 7, backgroundColor: "rgba(255,255,255,0.08)", overflow: "visible" },
  spotifyPlay: {
    position: "absolute",
    right: -8,
    bottom: -8,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#1ED760",
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: 1,
    borderWidth: 2.5,
    borderColor: "rgba(0,0,0,0.35)",
  },
  spotifyPlayOn: { boxShadow: "0px 0px 10px rgba(30,215,96,0.7)" },
  spotifyText: { position: "absolute", left: 7, right: 7, bottom: 9, gap: 1 },
  spotifyTitleRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  spotifyTitle: { flexShrink: 1, color: "#FFFFFF", fontSize: 10, fontWeight: "800" },
  spotifySub: { color: "rgba(255,255,255,0.62)", fontSize: 9, fontWeight: "600" },
  spotifyBar: { position: "absolute", left: 7, right: 7, bottom: -7 },
});
