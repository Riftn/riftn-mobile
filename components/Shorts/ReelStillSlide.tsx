/**
 * ReelStillSlide
 * ==============
 * A post that is not a video or a photo, as one full-screen slide of the
 * profile reel (libs/profileReel): a text post is a poster of its own words on
 * the creator's post background, a comic is its collector-card deck, an article
 * shows its cover and opening lines, and a paid post shows a lock that is paid
 * for or verified right there (ReelLockSlide).
 *
 * The viewer's own chrome (back, like, comments, share, creator row) sits on
 * top, so the content keeps clear of the bottom and right edges.
 */
import { toastInfo } from "../../libs/toast";
import React, { memo, useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import type { ReelStill } from "../../libs/profileReel";
import { postBgFromStored, postBgFromToken } from "../../libs/postBackgrounds";
import { POST_BG_INK, PostBgLayer } from "../Profile/PostBackground";
import ComicDeck from "../Home/ComicDeck";
import ReelLockSlide, { type OpenLocked } from "./ReelLockSlide";
import { CHROME_RADIUS, CHROME_SIZE, ChromeFill, EDGE, TEXT_SHADOW } from "../common/ViewerChrome";
import { parseTextToSegments } from "../Home/FeedCaption";
import CashtagSheet from "../Home/CashtagSheet";
import { openInApp } from "../../libs/links.utils";
import { openCategoryFeed } from "../../libs/openCategoryFeed";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { useNavigation } from "@react-navigation/native";
import { ScreenNames } from "../../navigation/ScreenNames";
import PollCard from "../DM/PollCard";
import { extractUrlsFromText, fetchLinkPreview, getLinkPreviewFavicon, peekLinkPreview, type LinkPreviewData } from "../../libs/link-preview";
import { outsideImage } from "../../libs/outside-image";
import { buildFeedImageUrls, getAvatarUrl, getImageUrl } from "../../libs/misc";
import { formatRelativeTime } from "../../i18n/date-locale";
import { isHoldGated, isSubscriberGated } from "../../libs/content-gate";

/** Words only: links shortened, markdown marks dropped, line breaks kept. */
function readable(text: string): string {
  return text
    .replace(/!\[[^\]]*]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)]\([^)]*\)/g, "$1")
    // `<riftn.com>` asks for the address as text: keep it, drop the brackets.
    .replace(/<([^\s<>]+\.[^\s<>]+)>/g, "$1")
    .replace(/https?:\/\/(www\.)?/g, "")
    .replace(/\b([a-z0-9-]+(\.[a-z0-9-]+)+\/\S{18,})/gi, (link: string) => `${link.slice(0, 26)}…`)
    .replace(/[*_`~>#]+/g, "")
    .replace(/\r/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * The poster's words with their links kept: markdown marks dropped, an address
 * never printed (the caption parser shows it as its small link icon), and
 * @names, $tags, #tags and `[words](https://…)` left for that parser.
 */
function posterText(text: string): string {
  return text
    .replace(/!\[[^\]]*]\([^)]*\)/g, "")
    .replace(/<([^\s<>]+\.[^\s<>]+)>/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|>)\s+/gm, "")
    .replace(/(\*\*|__|`|~~)/g, "")
    .replace(/\r/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Short posts read big, long ones settle to a reading size. */
function posterSize(length: number): { fontSize: number; lineHeight: number } {
  if (length <= 40) return { fontSize: 34, lineHeight: 40 };
  if (length <= 90) return { fontSize: 28, lineHeight: 33 };
  if (length <= 180) return { fontSize: 23, lineHeight: 29 };
  if (length <= 360) return { fontSize: 19, lineHeight: 26 };
  return { fontSize: 17, lineHeight: 24.5 };
}

/** Words with one address taken out, for a slide that shows that link as a card. */
function withoutLink(text: string, url: string): string {
  const bare = url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
  return text
    // `[words](address)` keeps its words.
    .replace(/\[([^\]]+)]\(([^)\s]+)\)/g, (all, label: string, to: string) => (to === url ? label : all))
    .split(url).join("").split(bare).join("").replace(/<\s*>/g, "").replace(/[ \t]+\n/g, "\n").replace(/[ \t]{2,}/g, " ").trim();
}

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}

/** The first link in the words whose card the poster did not close, our own links included. */
function firstLink(text?: string | null, hidden?: string[] | null): string | null {
  return extractUrlsFromText(text || "").find((url) => !hidden?.includes(url)) ?? null;
}

/** The link's preview, from this session's cache at once, else its site until it is read. */
function useSlidePreview(url: string | null): LinkPreviewData | null {
  const [preview, setPreview] = useState<LinkPreviewData | null>(() => (url ? peekLinkPreview(url) : null));
  useEffect(() => {
    let cancelled = false;
    if (!url) { setPreview(null); return; }
    const known = peekLinkPreview(url);
    setPreview(known);
    if (!known) void fetchLinkPreview(url).then((data) => { if (!cancelled) setPreview(data); });
    return () => { cancelled = true; };
  }, [url]);
  if (!url) return null;
  return preview ?? { url, title: "", description: "", image: null, siteName: hostOf(url) };
}

/** Preview card: the page picture, its site and title, then Open link. */
function SlideLinkCard({ url, preview, pictureHeight }: { url: string; preview: LinkPreviewData; pictureHeight: number }) {
  const { t } = useTranslation();
  const image = preview.image ? outsideImage(preview.image) : undefined;
/** The page's share picture, or its site icon and name on a plain tile when it has none. Fills its box. */
function LinkPicture({ url, image }: { url: string; image?: string | null }) {
  const src = image ? outsideImage(image) : undefined;
  const favicon = getLinkPreviewFavicon(url);
  const [broken, setBroken] = useState<string>();
  const [noIcon, setNoIcon] = useState(false);
  if (src && broken !== src) return <Image source={{ uri: src }} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setBroken(src)} />;
  return (
    <View style={{ gap: 16, flexShrink: 1 }}>
      <Pressable onPress={() => openInApp(url)} style={({ pressed }) => [styles.linkCard, pressed && { opacity: 0.85 }]} accessibilityRole="link">
        {/* The picture gives way first, so the words never run up under the tabs. */}
        {image && !broken && pictureHeight > 0 ? (
          <View style={{ height: pictureHeight, flexShrink: 1, minHeight: 0 }}>
            <Image source={{ uri: image }} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setBroken(true)} />
          </View>
        ) : null}
        <View style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {favicon ? <Image source={{ uri: favicon }} style={{ width: 14, height: 14, borderRadius: 3 }} /> : null}
            <Text style={styles.mutedSmall}>{preview.siteName || hostOf(url)}</Text>
          </View>
          {!!preview.title && <Text numberOfLines={2} style={styles.linkTitle}>{preview.title}</Text>}
          {!!preview.description && <Text numberOfLines={2} style={[styles.mutedSmall, { marginTop: 4 }]}>{preview.description}</Text>}
    <View style={[StyleSheet.absoluteFill, styles.center, { gap: 8, backgroundColor: "rgba(255,255,255,0.06)" }]}>
      {favicon && !noIcon ? <Image source={{ uri: favicon }} style={{ width: 40, height: 40, borderRadius: 10 }} onError={() => setNoIcon(true)} /> : null}
      <Text numberOfLines={1} style={[styles.linkTitle, { paddingHorizontal: 12 }]}>{hostOf(url)}</Text>
    </View>
  );
}

/** Preview card: the page picture, its site, title and opening words, then Open link. */
function SlideLinkCard({ url, preview, pictureHeight }: { url: string; preview: LinkPreviewData; pictureHeight: number }) {
  const { t } = useTranslation();
  const site = preview.siteName || hostOf(url);
  const title = preview.title.trim();
  return (
    <View style={{ gap: 12, flexShrink: 1 }}>
      <Pressable onPress={() => openInApp(url)} style={({ pressed }) => [styles.linkCard, pressed && { opacity: 0.85 }]} accessibilityRole="link">
        {/* The picture gives way first, so the words never run up under the tabs. */}
        <View style={{ height: pictureHeight, flexShrink: 1, minHeight: 0, overflow: "hidden" }}>
          <LinkPicture url={url} image={preview.image} />
        </View>
        <View style={{ paddingHorizontal: 12, paddingVertical: 8 }}>
          <Text numberOfLines={1} style={styles.linkSmall}>{site}</Text>
          {!!title && title !== site && <Text numberOfLines={1} style={styles.linkTitle}>{title}</Text>}
          {!!preview.description && <Text numberOfLines={1} style={styles.linkSmall}>{preview.description}</Text>}
        </View>
      </Pressable>
      <ChromePill full label={t("shorts.openLink", { defaultValue: "Open link" })} onPress={() => openInApp(url)} />
    </View>
  );
}

/** The quoted post's picture, unless it is gated, audio or a live. */
function quotedPicture(q: Record<string, any>): string | undefined {
  const type = q.postType;
  if (type === "live" || type === "audio" || type === "feed-audio") return undefined;
  const info = q.streamInfo;
  const bypass = !!(q.isOwner || q.isUnlocked);
  const gated = (((q.is_ppv || info?.isPayPerView) || isHoldGated(q.is_locked || info?.isLockContent, q.locked_price ?? info?.lockAmount ?? info?.lockContentAmount)) && !bypass)
    || isSubscriberGated(q.plansDetails, bypass);
  if (gated) return undefined;
  const isVideo = type === "video" || type === "feed-video" || q.media_type === "video" || !!q.videoUrl;
  if (isVideo) return getImageUrl(q.thumbnail_url || q.thumbnailUrl || q.imageUrl || "", 720) || undefined;
  const images: string[] = Array.isArray(q.imageUrls) ? q.imageUrls.filter(Boolean) : [];
  const path = q.articleImageUrl || images[0];
  return path ? buildFeedImageUrls([path])[0] : q.imageUrl ? getImageUrl(q.imageUrl, 720) : undefined;
}

/** A quote as a reply chain: the quoted post first, a thread line down to the quoter's words. */
function QuoteChain({ still, quoted, words, short }: { still: ReelStill; quoted: Record<string, any>; words: React.ReactNode; short: boolean }) {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const user = quoted.minterUser || {};
  const name = user.displayName || user.username || quoted.minterDisplayName || quoted.minterUsername || "";
  const handle = user.username || quoted.minterUsername || "";
  const avatar = getAvatarUrl(user.avatarImageUrl || quoted.minterAvatarUrl || "");
  const said = String(quoted.description || "").replace(/\[soundtrack:[^\]]*\]/g, "") || quoted.name || quoted.title || "";
  const picture = quotedPicture(quoted);
  // An address is never printed: the page's picture stands in for it.
  const linkUrl = picture ? null : firstLink(said, quoted.hiddenLinkPreviews);
  const linkPreview = useSlidePreview(linkUrl);
  const text = readable(said.replace(/\[([^\]]+)]\(https?:[^)]*\)/g, "$1").replace(/<?https?:\/\/[^\s>]+>?/g, ""));
  const when = quoted.createdAt || quoted.created_at;
  const id = quoted.tokenId ?? quoted.id;
  const authorAvatar = still.authorAvatar ? getAvatarUrl(still.authorAvatar) : "";
  return (
    <View>
      <Pressable onPress={() => id != null && navigation.navigate(ScreenNames.PostResolver, { tokenId: String(id) })} style={({ pressed }) => [{ flexDirection: "row", gap: 12, opacity: pressed ? 0.9 : 0.72 }]} accessibilityRole="button">
        <View style={{ alignItems: "center" }}>
          {avatar ? <Image source={{ uri: avatar }} style={styles.chainAvatar} /> : <View style={[styles.chainAvatar, { backgroundColor: "rgba(255,255,255,0.15)" }]} />}
          <View style={styles.chainLine} />
        </View>
        <View style={{ flex: 1, minWidth: 0, paddingBottom: 16 }}>
          <Text numberOfLines={1} style={styles.chainMeta}>
            <Text style={{ color: "#fff", fontWeight: "600" }}>{name}</Text>
            {handle ? `  @${handle}` : ""}{when ? ` · ${formatRelativeTime(when, i18n.language, "narrow")}` : ""}
          </Text>
          {!!text && <Text numberOfLines={4} style={styles.chainText}>{text}</Text>}
          {linkUrl && linkPreview ? (
            <View style={[styles.linkCard, { marginTop: 10, borderRadius: 10 }]}>
              {!short && <View style={{ aspectRatio: 2 }}><LinkPicture url={linkUrl} image={linkPreview.image} /></View>}
              <Text numberOfLines={1} style={[styles.linkTitle, { paddingHorizontal: 12, paddingVertical: 8 }]}>{linkPreview.title || linkPreview.siteName}</Text>
            </View>
          ) : null}
          {picture && !short ? <Image source={{ uri: picture }} style={styles.chainPicture} contentFit="cover" /> : null}
        </View>
      </Pressable>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {authorAvatar ? <Image source={{ uri: authorAvatar }} style={styles.chainAvatar} /> : <View style={[styles.chainAvatar, { backgroundColor: "rgba(255,255,255,0.15)" }]} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.chainMeta}>
            {!!still.authorName && <Text style={{ color: "#fff", fontWeight: "600" }}>{still.authorName} </Text>}
            {t("shorts.quoted", { defaultValue: "quoted" })}
          </Text>
          <View style={{ marginTop: 6 }}>{words}</View>
        </View>
      </View>
    </View>
  );
}

interface Props {
  still: ReelStill;
  width: number;
  height: number;
  sideRail?: boolean;
  /** Where the words may start: under the back button, or under the feed tabs. */
  top?: number;
  /** What the creator row (and any button row) takes at the bottom. */
  foot?: number;
  isActive: boolean;
  /** The creator's profile post background (libs/postBackgrounds). */
  bgId?: string | null;
  /** False on a feed whose reader switched off "Post backgrounds in feeds". */
  showBg?: boolean;
  onOpenPost: () => void;
  /** The row behind the slide, and what takes a lock's place once it is open. */
  item: Record<string, any>;
  onOpenLocked: OpenLocked;
}

function TextPoster({ still, width, height, top = TOP, foot = FOOT, sideRail, isActive, bgId, showBg = true }: Props) {
  const { t } = useTranslation();
  const words = useMemo(() => posterText(still.text || ""), [still.text]);
  const segments = useMemo(() => parseTextToSegments(words), [words]);
  const { showUserProfile } = useUserProfileSheet();
  const [cashtag, setCashtag] = useState<string | null>(null);
  const quoted = still.quoted;
  const linkUrl = quoted ? null : firstLink(still.text, still.hiddenLinks);
  const linkPreview = useSlidePreview(linkUrl);
  const [hasPoll, setHasPoll] = useState(false);
  const onPollState = useCallback((has: boolean) => setHasPoll(has), []);
  // Quotes, polls and link cards sit on the plain Shorts black: their cards
  // and buttons are drawn for it, and a light post background would hide them.
  const mode: "poster" | "quote" | "poll" | "link" = quoted ? "quote" : hasPoll ? "poll" : linkPreview && linkUrl ? "link" : "poster";
  const linkSegments = useMemo(
    () => (mode === "link" && linkUrl ? parseTextToSegments(posterText(withoutLink(still.text || "", linkUrl))) : null),
    [mode, linkUrl, still.text],
  );
  const bg = showBg && mode === "poster" ? postBgFromStored(still.postBg) ?? postBgFromToken(bgId) : null;
  const ink = bg ? POST_BG_INK[bg.tone] : POST_BG_INK.dark;
  const size = posterSize(words.length);
  // The words get the middle of the screen; the chrome owns the edges.
  // 80 is the quote mark above them and the "more" under them.
  const maxTextHeight = Math.max(160, Math.min(height - 330, height - top - foot - 80));
  // A small phone has no room for a card's picture as well as its words.
  const short = height - top - foot < 440;
  const pictureHeight = short ? 0 : (width - EDGE * 2 - (sideRail ? 56 : 0)) / 1.91;
  // A small phone gives long words fewer lines, and a quote no picture.
  const short = height - top - foot < 440;
  const pictureHeight = (width - EDGE * 2 - (sideRail ? 56 : 0)) / 1.91;
  const [overflows, setOverflows] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const onTextLayout = (e: LayoutChangeEvent) => {
    if (!expanded) setOverflows(e.nativeEvent.layout.height > maxTextHeight + 12);
  };
  const renderSegments = (list: typeof segments) => list.map((seg, i) => {
        if (seg.type === "text") return seg.value;
        const onPress =
          seg.type === "link" ? () => openInApp(seg.url)
          : seg.type === "mention" ? () => showUserProfile(seg.username)
          : seg.type === "cashtag" ? () => setCashtag(seg.symbol)
          : seg.type === "acronym" ? () => toastInfo(`${seg.value} · ${seg.meaning}`)
          : () => openCategoryFeed(seg.tag);
        return (
          <Text key={i} onPress={onPress} suppressHighlighting={false} style={seg.type === "link" ? styles.link : styles.tag}>
            {seg.value}
          </Text>
        );
      });
  const body = (
    <Text onLayout={onTextLayout} style={[styles.words, size, { color: ink.ink }]}>
      {renderSegments(segments)}
    </Text>
  );
  const poll = still.tokenId && !quoted ? (
    <View style={mode === "poll" ? undefined : { height: 0, overflow: "hidden" }}>
      <PollCard tokenId={still.tokenId} variant="shorts" onPollState={onPollState} />
    </View>
  ) : null;
  if (mode !== "poster") {
    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "#000" }]} className="dark-surface">
        <View style={[styles.posterBody, { paddingTop: top, paddingBottom: foot }, sideRail && { paddingRight: EDGE + 56 }]}>
          {mode === "quote" && quoted ? (
            <QuoteChain
              still={still}
              quoted={quoted}
              short={short}
              words={words ? <Text numberOfLines={short ? 3 : 6} style={styles.cardWords}>{renderSegments(segments)}</Text> : null}
            />
          ) : mode === "link" && linkUrl && linkPreview ? (
            <View style={{ gap: 16, flexShrink: 1 }}>
              {!!linkSegments?.length && <Text numberOfLines={short ? 3 : 5} style={styles.cardWords}>{renderSegments(linkSegments)}</Text>}
              <SlideLinkCard url={linkUrl} preview={linkPreview} pictureHeight={pictureHeight} />
            </View>
          ) : words ? (
            <Text numberOfLines={3} style={styles.pollIntro}>{renderSegments(segments)}</Text>
          ) : null}
          {poll}
        </View>
        {!!cashtag && <CashtagSheet visible symbol={cashtag} onClose={() => setCashtag(null)} />}
      </View>
    );
  }
  return (
    <View style={StyleSheet.absoluteFill} className={bg ? "dark-surface" : undefined}>
      {bg ? (
        <PostBgLayer bg={bg} active={isActive} seed={still.text} />
      ) : (
        <LinearGradient colors={["#2a2152", "#0d0d14", "#0f2a38"]} locations={[0, 0.55, 1]} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
      )}
      <View style={[styles.posterBody, { paddingTop: top, paddingBottom: foot }, sideRail && { paddingRight: EDGE + 56 }]}>
        <Text style={[styles.quote, { color: ink.ink }]}>“</Text>
        {/* A long post opens in place the way a short's caption does: "more"
            under it, then the words scroll and "less" closes them. */}
        {expanded ? (
          <ScrollView style={{ maxHeight: maxTextHeight }} nestedScrollEnabled showsVerticalScrollIndicator={false}>
            {body}
          </ScrollView>
        ) : (
          <View style={{ maxHeight: maxTextHeight, overflow: "hidden" }}>{body}</View>
        )}
        {overflows && !expanded && (
          <LinearGradient pointerEvents="none" colors={["transparent", bg ? "transparent" : "rgba(13,13,20,0.9)"]} style={styles.fade} />
        )}
        {poll}
        {overflows && (
          <Pressable onPress={() => setExpanded((v) => !v)} hitSlop={10} style={styles.more} accessibilityRole="button">
            <Text style={[styles.moreText, { color: ink.ink }]}>
              {expanded ? t("copy.4fdd3b6201a2", { defaultValue: "less" }) : t("copy.187897ce0afc", { defaultValue: "more" })}
            </Text>
          </Pressable>
        )}
      </View>
      {!!cashtag && <CashtagSheet visible symbol={cashtag} onClose={() => setCashtag(null)} />}
    </View>
  );
}

/** A labelled button in the shorts top-row glass. */
function ChromePill({ label, onPress, full }: { label: string; onPress: () => void; full?: boolean }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} style={[styles.chromePill, full && styles.chromePillFull]} className="dark-surface" accessibilityRole="button">
      <ChromeFill top radius={CHROME_RADIUS} />
      <Text style={styles.chromePillText}>{label}</Text>
    </Pressable>
  );
}

function ArticleSlide({ still, width, top = TOP, sideRail, onOpenPost }: Props) {
  const { t } = useTranslation();
  // Cleaned once per article: the body can be long, and the slide re-renders
  // each time it becomes or stops being the one on screen.
  const title = useMemo(() => readable(still.title || ""), [still.title]);
  const text = useMemo(() => readable(still.text || ""), [still.text]);
  return (
    <View style={[StyleSheet.absoluteFill, styles.article, { paddingTop: top }, sideRail && { paddingRight: EDGE + 56 }]}>
      {still.cover ? <Image source={{ uri: still.cover }} style={{ width: width - EDGE * 2 - (sideRail ? 56 : 0), aspectRatio: 16 / 9, borderRadius: 16, marginBottom: 20 }} contentFit="cover" /> : null}
      {still.cover ? <Image source={{ uri: still.cover }} style={{ height: ((width - EDGE * 2 - (sideRail ? 56 : 0)) * 9) / 16, flexShrink: 1, minHeight: 0, borderRadius: 16, marginBottom: 20 }} contentFit="cover" /> : null}
      <Text style={styles.kicker}>{t("profile.articleShort", "Article")}</Text>
      <Text numberOfLines={3} style={styles.articleTitle}>{title}</Text>
      <Text numberOfLines={4} style={styles.articleText}>{text}</Text>
      <View style={{ marginTop: 20, alignSelf: "flex-start" }}>
        <ChromePill label={t("reel.readArticle", "Read article")} onPress={onOpenPost} />
      </View>
    </View>
  );
}

function LockedSlide({ still, item, isActive, onOpenLocked }: Props) {
  return <ReelLockSlide item={item} cover={still.cover} isActive={isActive} onOpen={onOpenLocked}
    action={(label, onPress) => <ChromePill label={label} onPress={onPress} />} />;
}

function ReelStillSlide(props: Props) {
  const { still, width, isActive } = props;
  if (still.kind === "text") return <TextPoster {...props} />;
  if (still.kind === "article") return <ArticleSlide {...props} />;
  if (still.kind === "locked") return <LockedSlide {...props} />;
  const images = still.images || [];
  return (
    <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: "#000", paddingBottom: 150, paddingTop: 84 }]}>
      <ComicDeck images={images} captions={still.captions} descriptions={still.alts} border={still.border} width={Math.min(420, width - EDGE * 2)} active={isActive} />
    </View>
  );
}

export default memo(ReelStillSlide);

/** Clear of the top row, and of the creator row + action row at the foot. */
const TOP = 84;
const FOOT = 170;

const styles = StyleSheet.create({
  // The shorts frame: EDGE sides like the caption, clear of the top row and of
  // the creator row + action row at the foot.
  posterBody: { flex: 1, justifyContent: "center", paddingHorizontal: EDGE, paddingTop: TOP, paddingBottom: FOOT },
  quote: { fontSize: 64, lineHeight: 52, opacity: 0.4, fontFamily: "serif", marginBottom: 2 },
  words: { fontWeight: "600", letterSpacing: -0.2 },
  link: { textDecorationLine: "underline" },
  tag: { fontWeight: "800" },
  fade: { height: 56, marginTop: -56 },
  // The caption's "more": 12pt at 60%, 4pt under the words.
  more: { alignSelf: "flex-start", marginTop: 4 },
  moreText: { fontSize: 12, opacity: 0.6, ...TEXT_SHADOW },
  chromePill: { height: CHROME_SIZE, borderRadius: CHROME_RADIUS, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", alignSelf: "flex-start", overflow: "hidden" },
  chromePillFull: { alignSelf: "stretch", height: 44, borderRadius: 10 },
  chromePillText: { color: "#fff", fontSize: 14, fontWeight: "600" },
  article: { backgroundColor: "#0a0a0d", justifyContent: "center", paddingHorizontal: EDGE, paddingTop: TOP, paddingBottom: FOOT },
  kicker: { color: "rgba(255,255,255,0.55)", fontSize: 12, fontWeight: "600", letterSpacing: 1.6, textTransform: "uppercase", marginBottom: 8 },
  articleTitle: { color: "#fff", fontSize: 24, lineHeight: 29, fontWeight: "700" },
  articleText: { color: "rgba(255,255,255,0.75)", fontSize: 15, lineHeight: 22, marginTop: 12 },
  center: { alignItems: "center", justifyContent: "center" },
  cardWords: { color: "#fff", fontSize: 24, lineHeight: 31, fontWeight: "700", letterSpacing: -0.2 },
  pollIntro: { color: "rgba(255,255,255,0.7)", fontSize: 15, lineHeight: 21, marginBottom: 20 },
  mutedSmall: { color: "rgba(255,255,255,0.65)", fontSize: 13 },
  linkCard: { flexShrink: 1, borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.16)", overflow: "hidden" },
  linkTitle: { color: "#fff", fontSize: 17, lineHeight: 22, fontWeight: "700", marginTop: 6 },
  linkCard: { flexShrink: 1, borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.16)", overflow: "hidden" },
  linkTitle: { color: "#fff", fontSize: 14, lineHeight: 19, fontWeight: "600" },
  linkSmall: { color: "rgba(255,255,255,0.65)", fontSize: 12, lineHeight: 17 },
  chainAvatar: { width: 36, height: 36, borderRadius: 8 },
  chainLine: { flex: 1, width: 2, borderRadius: 1, marginTop: 6, backgroundColor: "rgba(255,255,255,0.25)" },
  chainMeta: { color: "rgba(255,255,255,0.65)", fontSize: 13 },
  chainText: { color: "#fff", fontSize: 15, lineHeight: 21, marginTop: 6 },
  chainPicture: { width: "100%", aspectRatio: 2, borderRadius: 10, marginTop: 10 },
});
