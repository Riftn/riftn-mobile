/**
 * Full-screen moments viewer. Port of web's `components/app/stories/StoryViewer`.
 *
 * Tap right/left for the next or last moment, hold to pause, swipe down to
 * close, swipe sideways for the next person. Photos follow the author’s timer, videos their
 * length. Like and reply (a reply is a DM); owners see views and likes and who
 * watched, and can delete. Dark in every theme.
 */
import React, { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Dimensions,
  Easing,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type GestureResponderEvent,
} from "react-native";
import Reanimated, { FadeIn } from "react-native-reanimated";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { Image } from "expo-image";
import * as Clipboard from "expo-clipboard";
import { LinearGradient } from "expo-linear-gradient";
import { useVideoPlayer } from "expo-video";
import { mixWhileSilent } from "../../libs/videoAudioMixing";
import { useAudioPlayer } from "expo-audio";
import { useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useNavigation } from "@react-navigation/native";
import { type InfiniteData, type UseInfiniteQueryResult, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";

import Icon from "../ui/Icon";
import { personName } from "../../libs/person-name";
import Avatar from "../common/Avatar";
import GrowingInput from "../ui/GrowingInput";
import { DrawnVideoView } from "../common/DrawnVideoView";
import { SharedMomentCard, clampMomentRatio, sharedCardWidth, plainCardWidth, PLAIN_CARD_MIDDLE } from "./SharedMomentCard";
import ShareToDmSheet from "../DM/ShareToDmSheet";
import { DarkRoomProvider, useAppTheme } from "../../context/ThemeContext";
import { useUser, useAuthActions } from "../../context/AuthContext";
import { useWebSocketApi } from "../../context/WebSocketContext";
import { ScreenNames } from "../../navigation/ScreenNames";
import { canOpenPostVideoViewer, postVideoViewerParams } from "../../navigation/postVideoViewerParams";
import { openPostOverStory } from "../../navigation/openPostOverStory";
import { WEBSITE_LINK } from "../../config/links";
import { formatCount } from "../../libs/format-count";
import { releaseAudioFocus, requestAudioFocus } from "../../libs/audioFocus";
import { revokeAllFeedVideo } from "../../libs/feedVideoFocus";
import { getPictureInPicturePlayer } from "../../libs/pictureInPicture";
import { stopActivePreview } from "../../libs/previewRegistry";
import { visualActivity } from "../../libs/visualActivity";
import { toastError, toastSuccess } from "../../libs/toast";
import { isContentModerator } from "../../libs/content-moderator";
import HidePersonPanel from "../Hide/HidePersonPanel";
import { KeepDarkScope } from "../../libs/jsx/tone";
import type { PersonView } from "../../services/person-view.service";
import { followUser, unfollowUser } from "../../services/user.service";
import { useSearchFollowStates } from "../../hooks/useSearchFollowState";
import {
  deleteStory,
  modDeleteStory,
  getStory,
  getStoryViewers,
  likeStory,
  markStoryViewed,
  momentStill,
  reportStory,
  type ShelfEntry,
  type StoryItem,
} from "../../services/stories.service";
import { openFilterInCreator, openStoryCreator, openStoryViewer } from "../../store/stories.store";
import { getFilter } from "../../services/made-filters.service";
import { WaitRing } from "./WaitRing";
import { avatarOf, momentAge, nameOf, startIndex } from "./story-utils";
import { cubeTurn, pageStyles, SoftEdges, StoryCover, storyFit } from "./StoryTurn";
// Lazy: these read Supabase and the API, which the viewer's own tests never load.
const ActivityPage = React.lazy(() => import("./ActivityPage").then(m => ({ default: m.ActivityPage })));
const ActivityControls = React.lazy(() => import("./ActivityControls").then(m => ({ default: m.ActivityControls })));
import type { ActivityFocus } from "./ActivityControls";
import { markActivityViewed } from "../../libs/activity-viewed";
import { hideLabel, viewedKey, type ActivityPlay } from "./activity-play";
import { captionSize, CardMelt, CardTag, CardWords } from "./CardWords";
import { ROW_HEIGHT, BarGlass, WhiteKey, footStyles, footGap } from "./CardFoot";
import { setActivityBarHidden, setActivityItemsHidden } from "../../libs/activity-shelf-preferences";
import StoryComments from "./StoryComments";
import { sendStoryReply } from "./story-reply";
import { TipGemIcon } from "../Home/TipGemIcon";
import { measureGem, openPostGem, storyGem, useGiftInAir, usePostGift } from "../../libs/post-gifts";
import MomentCaption from "./MomentCaption";
import type { ImageTranslateResponse } from "../../services/translation.service";
import { MomentComment, MomentHeart } from "./MomentIcons";
import { FloatHearts, TEXT_SHADOW } from "./StoryRoom";
import { bottomGestureGap, topGestureGap } from "../../libs/system-edges";
import { useOwnEdgeSwipe } from "../../hooks/useSwipeBack";
import { setMutedState, useMediaMuted } from "../../libs/videoMutedState";

/** Themes with their own key colour wear it on the MOMENT tag and Send, as on web. */
const ACCENT_THEMES = new Set(["hazy", "osaka", "jungle", "cosmic", "glass", "lavalamp", "swarms", "winter", "island", "horror", "hacker"]);

/** A white icon with a soft shadow, like the live header (SVG casts none on Android). */
function ShadowedIcon({ name, size }: { name: React.ComponentProps<typeof Icon>["name"]; size: number }) {
  return (
    <View style={{ width: size, height: size }}>
      <View pointerEvents="none" style={{ position: "absolute", top: 1, left: 0 }}>
        <Icon name={name} size={size} color="rgba(0,0,0,0.45)" />
      </View>
      <Icon name={name} size={size} color="#fff" />
    </View>
  );
}

const DEFAULT_PHOTO_MS = 5000;
/** One person to the next, start to finish. */
const TURN_MS = 340;
/** Taps this close to the left or right edge skip Moments, even on a shared post. */
const POST_EDGE = 0.18;

// Loaded on first use: it brings the sheet's gesture stack.
const GlassTipSheet = React.lazy(() => import("../Tip/GlassTipSheet"));
const ImageTranslationSheet = React.lazy(() => import("../common/ImageTranslationSheet"));

type Sheet = null | "more" | "viewers" | "comments" | "report" | "delete" | "share" | "share-dm" | "translate" | "tip" | "hide";

/** The post a Story shares: whose it is and what it says. */
const sharedPostQuery = (tokenId: number | null | undefined, me: string | undefined) => ({
  queryKey: ["story-source-post", tokenId, me],
  queryFn: async () => (await import("./post-moment")).getPostMomentDetails(tokenId!, !!me),
  staleTime: 60_000,
  retry: false,
});

// The bar itself fills off the main thread. Only its spoken value ticks, in
// steps of a tenth, and only this piece redraws for it.
function StoryProgress({ fill, played, items, itemIdx, top, label }: {
  fill: Animated.Value;
  played: React.RefObject<() => number>;
  items: ShelfEntry["items"];
  itemIdx: number;
  top: number;
  label: string;
}) {
  const [now, setNow] = useState(0);
  const item = items[itemIdx];
  const id = item?.id;
  const step = Math.max(1000, item?.durationMs || DEFAULT_PHOTO_MS) / 10;
  useEffect(() => {
    setNow(0);
    const clock = setInterval(() => setNow(Math.round(10 * Math.min(1, played.current())) * 10), step);
    return () => clearInterval(clock);
  }, [id, step, played]);
  return (
    <View style={[styles.timing, { top }]} pointerEvents="none"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now }}
    >
      {items.map((x, i) => (
        <View key={x.id} style={[styles.timingBar, i < itemIdx && styles.timingPlayed]}>
          {i === itemIdx ? <Animated.View style={[styles.timingFill, { transform: [{ scaleX: fill }] }]} /> : null}
        </View>
      ))}
    </View>
  );
}

export default function StoryViewer({
  entries,
  index: firstIndex,
  resumeItem,
  openComments = false,
  covered = false,
  onOpenProfile,
  onClose,
}: {
  entries: ShelfEntry[];
  index: number;
  resumeItem?: number;
  openComments?: boolean;
  /** A page opened from the Moment (its shared post) is on top: hold it where it is. */
  covered?: boolean;
  onOpenProfile: (address: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const ws = useWebSocketApi();
  const queryClient = useQueryClient();
  const user = useUser();
  const { requireAuth } = useAuthActions();
  const { theme, colors } = useAppTheme();
  const accent = ACCENT_THEMES.has(theme) ? colors.accent : "#fff";
  const me = (user?.walletAddress || user?.address || "").toLowerCase();

  const [list, setList] = useState(entries);
  const [authorIdx, setAuthorIdx] = useState(firstIndex);
  const [itemIdx, setItemIdx] = useState(() => resumeItem ?? (entries[firstIndex] ? startIndex(entries[firstIndex]) : 0));
  const entry = list[authorIdx];
  const snapshot: StoryItem | undefined = entry?.items[itemIdx];
  // An archived thread was opened under its owner's session.
  const archivedThread = openComments && snapshot && (snapshot.expired || Date.parse(snapshot.expiresAt) <= Date.now());
  const archiveOwnerChanged = archivedThread && entry?.author.address.toLowerCase() !== me;
  const customAudience = snapshot?.audience === 'selected' || snapshot?.audience === 'except' || snapshot?.audience === 'close_friends';
  const delivery = useQuery({
    queryKey: ['private-story-playback', snapshot?.id, me],
    queryFn: () => getStory(snapshot!.id, true),
    enabled: customAudience && !!me,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchInterval: 4 * 60 * 1000,
    retry: false,
  });
  const item = useMemo(() => {
    if (archiveOwnerChanged) return undefined;
    if (!customAudience) return snapshot;
    if (!snapshot || !me || !delivery.isSuccess) return undefined;
    const { mediaUrl, posterUrl, overlayUrl } = delivery.data.item;
    return { ...snapshot, mediaUrl, posterUrl, overlayUrl };
  }, [snapshot, customAudience, archiveOwnerChanged, me, delivery.data, delivery.isSuccess]);
  useEffect(() => {
    if (archiveOwnerChanged || (customAudience && (!me || delivery.isError))) onClose();
  }, [archiveOwnerChanged, customAudience, me, delivery.isError, onClose]);
  const own = !!entry && (entry.own || entry.author.address.toLowerCase() === me);
  // Activity rows do not say who you follow, so ask, one person ahead each way.
  // Until the answer is in, Follow stays hidden instead of flashing.
  const followStates = useSearchFollowStates(me, [authorIdx, authorIdx + 1, authorIdx - 1]
    .map((index) => list[index]?.author.address).filter((address): address is string => !!address && address.toLowerCase() !== me));
  const followState = entry ? followStates[entry.author.address.toLowerCase()] : undefined;
  const [justFollowed, setJustFollowed] = useState<string | null>(null);
  const following = !!me && !!entry && (justFollowed === entry.author.address || (followState?.isFollowing ?? entry.following));
  const house = entry?.items[itemIdx]?.activity?.house;
  const canFollow = !own && !house && !following && (!me || (!!followState && !followState.isFollowRequestPending));

  const [loadedId, setLoadedId] = useState<string | null>(null);
  const loaded = !!item && loadedId === item.id;
  /** The film whose first picture is up: its still stays until then. */
  const [filmDrawn, setFilmDrawn] = useState<string | null>(null);
  // How far along this Story is. Drawn off the main thread: filling the bar
  // used to redraw this whole page 20 times a second.
  const [fill] = useState(() => new Animated.Value(0));
  const played = useRef<() => number>(() => 0);
  const [held, setHeld] = useState(false);
  // A Moment made from a post keeps "Go to post" out of the way until the
  // viewer taps the post in the middle of the screen; that tap also holds
  // the Moment so there is time to press it.
  const [typing, setTyping] = useState(false);
  // What the reader is doing with an activity's own controls at the foot.
  const [focus, setFocus] = useState<ActivityFocus>(null);
  // The tip window stays mounted after its first use, so closing it can animate.
  const [tipUsed, setTipUsed] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(openComments ? "comments" : null);
  const hidAuthor = useRef(false);
  const [translation, setTranslation] = useState<{ id: string; loading: boolean; error: string | null; result: ImageTranslateResponse | null } | null>(null);
  // The same sound switch as the feed and Shorts: a viewer who turned video
  // sound off there gets silent Moments too, until they unmute one, and that
  // choice carries back. Nobody who never touched it starts muted.
  const muted = useMediaMuted();
  const [reply, setReply] = useState("");
  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const [openingOriginal, setOpeningOriginal] = useState(false);
  /** A tap on a shared post is opening it over the viewer, which stays where it is under it. */
  const openingPost = useRef(false);
  // The page fills the window. Starting from nothing drew the picture cropped to
  // the whole screen first, then loaded it again at its real size.
  const page = useSafeAreaFrame();
  const [viewport, setViewport] = useState({ width: page.width, height: page.height });
  const [bursts, setBursts] = useState<number[]>([]);
  const [sending, setSending] = useState(false);
  const sendingReply = useRef(false);
  const replyInput = useRef<TextInput>(null);
  const audience = useInfiniteQuery({
    queryKey: ["moment-viewers", item?.id, me],
    queryFn: ({ pageParam }) => getStoryViewers(item!.id, pageParam),
    enabled: !!item && own && !!me && sheet === "viewers",
    initialPageParam: undefined as string | undefined,
    getNextPageParam: page => page.next ?? undefined,
    refetchInterval: () => item && Date.parse(item.expiresAt) > Date.now() ? 10_000 : false,
    refetchOnWindowFocus: true,
    staleTime: 0,
    gcTime: 0,
  });
  const viewCount = audience.data?.pages[0]?.viewCount ?? item?.viewCount ?? 0;
  const viewsLabel = t("stories.viewsCount", { count: viewCount, formatted: formatCount(viewCount) });
  const originalRequest = useRef<symbol | null>(null);
  const linkedPostId = item?.postTokenId;
  const linkedPost = useQuery({ ...sharedPostQuery(linkedPostId, me), enabled: linkedPostId != null });
  const appForeground = useSyncExternalStore(visualActivity.subscribe, visualActivity.isAppForeground, () => true);
  const markActivityReady = useCallback(() => setLoadedId(item?.id ?? null), [item?.id]);
  const activityRef = useRef<ActivityPlay | undefined>(undefined);
  activityRef.current = item?.activity;
  // An activity keeps playing while its own controls are in use; only its clock waits.
  // The gift lands in the story it was sent to, before the next one comes.
  const gemId = item ? storyGem(item.id) : "";
  const gift = usePostGift(gemId);
  const giftInAir = useGiftInAir(gemId);
  const [giftLandings, setGiftLandings] = useState(0);
  useEffect(() => { if (giftInAir) return () => setGiftLandings((n) => n + 1); }, [giftInAir]);
  const gem = useRef<View>(null);
  useEffect(() => {
    if (!gemId || own) return;
    return openPostGem(gemId, { light: false, measure: measureGem(() => gem.current) });
  }, [gemId, own]);
  // Where a shared post was tapped: "See post" stands there and the Moment waits.
  const [seeAt, setSeeAt] = useState<{ id: string; x: number; y: number } | null>(null);
  const see = seeAt && seeAt.id === item?.id && !covered ? seeAt : null;
  const still = giftInAir || covered || see !== null || !appForeground || held || typing || sending || sheet !== null || openingOriginal || !loaded;
  const paused = still || focus !== null;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  // Back from the post: the Moment carries on from where it was held.
  const wasCovered = useRef(covered);
  useEffect(() => {
    if (wasCovered.current === covered) return;
    wasCovered.current = covered;
    if (covered) return;
    openingPost.current = false;
    setHeld(false);
  }, [covered]);

  // A sideways swipe here changes person (both ways). The page-wide Android
  // swipe back would take a rightward swipe first and close the viewer, so it
  // stands down while the viewer is open; swipe down and the Back key close it.
  useOwnEdgeSwipe();

  // ── Moving through moments ──
  // Where the cube points (see StoryTurn), and the person it is on its way to.
  const [turn] = useState(() => new Animated.Value(firstIndex));
  const heading = useRef<number | null>(null);
  // The covers beside this person, made once the page itself is up.
  const near = useDeferredValue(authorIdx);
  const pointing = useRef(firstIndex);
  const [reduceMotion, setReduceMotion] = useState(true);
  const show = useCallback((next: number, dir: number) => {
    setAuthorIdx(next);
    setItemIdx(dir > 0 ? startIndex(list[next]) : 0);
  }, [list]);
  const turnTo = useCallback((to: number, done?: () => void) => {
    const away = Math.min(1, Math.abs(to - pointing.current));
    pointing.current = to;
    Animated.timing(turn, { toValue: to, duration: Math.max(180, TURN_MS * away), easing: Easing.bezier(0.3, 0.7, 0.2, 1), useNativeDriver: true })
      .start(({ finished }) => { if (finished) done?.(); });
  }, [turn]);
  const goAuthor = useCallback(
    (dir: 1 | -1) => {
      // Flicked again before the last turn landed: that person counts as seen.
      const from = heading.current ?? authorIdx;
      const next = from + dir;
      if (next < 0 || next >= list.length) {
        onClose();
        return;
      }
      if (reduceMotion) return show(next, dir);
      if (from !== authorIdx) show(from, from - authorIdx);
      heading.current = next;
      turnTo(next, () => {
        heading.current = null;
        show(next, dir);
      });
    },
    [authorIdx, list, onClose, reduceMotion, show, turnTo],
  );
  // The page on screen is where the cube points, also after someone is hidden or
  // removed, and when motion is switched off halfway through a turn.
  useLayoutEffect(() => {
    const next = heading.current;
    if (next !== null && !reduceMotion) return;
    heading.current = null;
    if (next !== null) show(next, next - authorIdx);
    turn.stopAnimation();
    pointing.current = next ?? authorIdx;
    turn.setValue(pointing.current);
  }, [turn, authorIdx, reduceMotion, show]);
  const goItem = useCallback(
    (dir: 1 | -1) => {
      if (!entry) return;
      const person = heading.current ?? authorIdx;
      // A tap while the cube turns is about people, not about the page turning away.
      if (heading.current !== null) return dir > 0 || person > 0 ? goAuthor(dir) : undefined;
      const next = itemIdx + dir;
      if (next < 0) {
        if (person > 0) goAuthor(-1);
        return;
      }
      if (next >= entry.items.length) return goAuthor(1);
      setItemIdx(next);
    },
    [entry, itemIdx, authorIdx, goAuthor],
  );

  const elapsed = useRef(0);
  // Deleting a Moment can replace it at the same index. Its successor still
  // needs a fresh clock and reply, even when neither list index changes.
  useEffect(() => {
    elapsed.current = 0;
    played.current = () => 0;
    fill.setValue(0);
    setReply("");
    setTyping(false);
    setOpeningOriginal(false);
    return () => { originalRequest.current = null; setFocus(null); };
  }, [snapshot?.id, fill]);

  // Photo clock.
  const goItemRef = useRef(goItem);
  goItemRef.current = goItem;
  useEffect(() => {
    if (!item || item.type === "video" || paused) return;
    const length = Math.max(1000, item.durationMs || DEFAULT_PHOTO_MS);
    const left = Math.max(0, length - elapsed.current);
    const from = Date.now();
    const id = setTimeout(() => { if (heading.current === null) goItemRef.current(1); }, left);
    const before = elapsed.current;
    played.current = () => (before + Date.now() - from) / length;
    fill.setValue(before / length);
    Animated.timing(fill, { toValue: 1, duration: left, easing: Easing.linear, useNativeDriver: true }).start();
    return () => {
      clearTimeout(id);
      elapsed.current = before + Date.now() - from;
      const at = elapsed.current / length;
      played.current = () => at;
      fill.stopAnimation();
    };
  }, [item, paused, fill]);

  // Video.
  const videoUri = item?.type === "video" ? item.mediaUrl : null;
  const player = useVideoPlayer(videoUri, (p) => {
    mixWhileSilent(p);
    p.loop = false;
    p.timeUpdateEventInterval = 0.1;
  });
  useEffect(() => {
    if (!videoUri || !item) return;
    const id = item.id;
    const subs = [
      player.addListener("statusChange", ({ status }: { status: string }) => {
        if (status === "readyToPlay" || status === "error") setLoadedId(id);
      }),
      player.addListener("timeUpdate", ({ currentTime }: { currentTime: number }) => {
        const d = player.duration || item.durationMs / 1000;
        if (d <= 0) return;
        const at = Math.min(1, currentTime / d);
        played.current = () => at;
        Animated.timing(fill, { toValue: at, duration: 100, easing: Easing.linear, useNativeDriver: true }).start();
      }),
      player.addListener("playToEnd", () => { if (!pausedRef.current && heading.current === null) goItemRef.current(1); }),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [player, videoUri, item, fill]);
  useEffect(() => {
    if (!videoUri) return;
    try {
      player.muted = muted || !!item?.muted;
      if (paused && loaded) player.pause();
      else if (loaded) player.play();
    } catch {
      /* not loaded yet */
    }
  }, [player, videoUri, paused, loaded, muted, item?.muted]);

  // Song beside the picture.
  const songUri = item?.song?.audioUrl ? item.song.audioUrl.split("#")[0] : null;
  const song = useAudioPlayer(songUri ? { uri: songUri } : null);
  const stopStoryMedia = useRef(() => {});
  stopStoryMedia.current = () => {
    try { if (videoUri) player.pause(); } catch {}
    try { if (songUri) song.pause(); } catch {}
  };
  const [stop] = useState(() => () => stopStoryMedia.current());
  // The post on top may have played its own sound: the Moment takes it back.
  useEffect(() => {
    if (!covered) requestAudioFocus(stop);
  }, [covered, stop]);
  useLayoutEffect(() => {
    revokeAllFeedVideo();
    stopActivePreview();
    try { getPictureInPicturePlayer()?.pause(); } catch {}
    requestAudioFocus(stop);
    return () => {
      stop();
      releaseAudioFocus(stop);
    };
  }, [stop]);

  useEffect(() => {
    if (!songUri) return;
    try {
      song.loop = true;
      song.muted = muted;
      if (paused) song.pause();
      else song.play();
    } catch {
      /* not loaded yet */
    }
  }, [song, songUri, paused, muted]);
  useEffect(() => {
    if (!songUri || !item?.song) return;
    try {
      void song.seekTo((item.song.startMs || 0) / 1000);
    } catch {
      /* ignore */
    }
  }, [song, songUri, item?.id, item?.song]);

  // Its tile in the activity bar loses its ring, for every kind and signed out too.
  useEffect(() => {
    if (item && loaded) markActivityViewed([viewedKey(item)]);
  }, [item, loaded]);

  // Counted once it is on screen.
  const viewedRef = useRef(new Set<string>());
  useEffect(() => {
    if (!item || !loaded || own || !me || viewedRef.current.has(item.id)) return;
    viewedRef.current.add(item.id);
    if (!item.activity) markStoryViewed(item.id).catch(() => {});
    setList((l) =>
      l.map((e, i) =>
        i !== authorIdx
          ? e
          : { ...e, items: e.items.map((x) => (x.id === item.id ? { ...x, viewed: true } : x)), seen: e.items.every((x) => x.viewed || x.id === item.id) },
      ),
    );
  }, [item, loaded, own, me, authorIdx]);

  useEffect(() => () => {
    void queryClient.invalidateQueries({ queryKey: ["story-shelf"] });
  }, [queryClient]);

  const edgeTop = insets.top + topGestureGap(insets.top);
  const edgeBottom = insets.bottom + bottomGestureGap(insets.bottom);

  // Stay still until the system preference is known. A live change wins over the initial query.
  useEffect(() => {
    let pending = true;
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", reduced => {
      pending = false;
      setReduceMotion(reduced);
    });
    AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (pending) setReduceMotion(reduced);
    }).catch(() => {});
    return () => {
      pending = false;
      subscription.remove();
    };
  }, []);

  // The next pictures are here before anyone asks for them.
  useEffect(() => {
    const after = list[authorIdx + 1];
    const before = list[authorIdx - 1];
    const soon = [entry?.items[itemIdx + 1], after?.items[startIndex(after)], before?.items[0], entry?.items[itemIdx - 1]]
      .map(momentStill).filter((uri): uri is string => !!uri);
    if (soon.length) void Image.prefetch(soon, "memory-disk");
    // So are the words of a post shared in the next one.
    for (const next of [entry?.items[itemIdx + 1], after?.items[startIndex(after)]]) {
      if (next?.postTokenId != null) void queryClient.prefetchQuery(sharedPostQuery(next.postTokenId, me));
    }
  }, [list, entry, authorIdx, itemIdx, me, queryClient]);

  // The picture before stays under the next one until that one is drawn.
  const [behind, setBehind] = useState<{ uri: string; person: string; fit: "cover" | "contain" } | null>(null);

  const width = Dimensions.get("window").width;
  // The Moment follows the finger down while it is dragged to close.
  const dragY = useRef(new Animated.Value(0)).current;
  // The black behind the story thins out as it is pulled away, so the app is
  // there under it. A black page stood in between, and Home then popped up.
  const backdrop = useMemo(() => dragY.interpolate({
    inputRange: [0, Dimensions.get("window").height], outputRange: [1, 0], extrapolate: "clamp",
  }), [dragY]);
  // Pulled away it stays away, until the same story is opened again.
  useEffect(() => { if (!covered) dragY.setValue(0); }, [covered, dragY]);
  const settleDrag = useCallback(() => {
    Animated.spring(dragY, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
  }, [dragY]);
  /** Horizontal displacement before PanResponder zeroed dx on grant. */
  const sideways = useRef<number | null>(null);
  // Swipe up on your moment for viewers, down to close, or sideways to change person.
  const pan = useMemo(
    () => {
      // A drag that starts in the status bar strip or on the home bar is
      // the phone's own swipe (Notification Centre, Home): leave it be.
      // y0 is only filled in once the drag is granted, so the start point
      // is worked out from where the finger is now and how far it has come.
      const canDrag = (g: { moveY: number; dy: number }) => {
        const startY = g.moveY - g.dy;
        // "sheet": a tip sheet is up, and its sideways scroll must not turn the story.
        return !sheet && !typing && focus !== "typing" && focus !== "sheet" && !openingOriginal
          && startY > edgeTop && startY < Dimensions.get("window").height - edgeBottom;
      };
      let activationX: number | null = null;
      const preview = (dx: number) => {
        const pulled = -dx / width;
        const nobody = pulled < 0 ? authorIdx === 0 : authorIdx === list.length - 1;
        pointing.current = authorIdx + (reduceMotion ? 0 : Math.max(-1, Math.min(1, pulled)) * (nobody ? 0.15 : 1));
        turn.setValue(pointing.current);
      };
      return PanResponder.create({
        // A clear downward drag is taken before the tap zones, the shared
        // post card or a video can keep it, so swipe-down always closes.
        onMoveShouldSetPanResponderCapture: (_e, g) => canDrag(g) && g.dy > 14 && g.dy > Math.abs(g.dx) * 1.2,
        onMoveShouldSetPanResponder: (_e, g) => {
          if (!canDrag(g) || Math.max(Math.abs(g.dy), Math.abs(g.dx)) <= 14) return false;
          activationX = heading.current === null && Math.abs(g.dx) > Math.abs(g.dy) ? g.dx : null;
          return true;
        },
        onPanResponderReject: () => { activationX = null; },
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          setHeld(true);
          sideways.current = activationX;
          activationX = null;
          if (sideways.current !== null) preview(sideways.current);
        },
        onPanResponderMove: (_e, g) => {
          if (sideways.current === null && heading.current === null && Math.abs(g.dx) > Math.abs(g.dy)) sideways.current = 0;
          if (sideways.current !== null) {
            preview(sideways.current + g.dx);
            return;
          }
          dragY.setValue(g.dy > 0 && g.dy > Math.abs(g.dx) ? g.dy : 0);
        },
        onPanResponderRelease: (_e, g) => {
          setHeld(false);
          const pulling = sideways.current !== null;
          // A reversal back to the touch origin is a cancellation, not a flick
          // to the opposite author. Keep the existing post-grant thresholds.
          const totalX = (sideways.current ?? 0) + g.dx;
          sideways.current = null;
          const turning = heading.current !== null && Math.abs(g.dx) > Math.abs(g.dy);
          // Far enough, or a quick flick.
          const way = g.dx < 0 ? 1 : -1;
          if (pulling || turning) {
            const distance = Math.min(Math.abs(g.dx), -way * totalX);
            if ((distance > 70 && g.vx * way < 0.1) || (distance > 24 && g.vx * way < -0.35)) goAuthor(way);
            else if (pulling) turnTo(authorIdx);
            return;
          }
          if (g.dy > 90 && Math.abs(g.dy) > Math.abs(g.dx)) {
            Animated.timing(dragY, { toValue: Dimensions.get("window").height, duration: 160, useNativeDriver: true }).start(() => onClose());
            return;
          }
          settleDrag();
          if (activityRef.current && g.dy < -90 && Math.abs(g.dy) > Math.abs(g.dx)) activityRef.current.main.run();
          else if (own && g.dy < -90 && Math.abs(g.dy) > Math.abs(g.dx)) setSheet("viewers");
          else if (g.dx < -70 && Math.abs(g.dx) > Math.abs(g.dy)) goAuthor(1);
          else if (g.dx > 70 && Math.abs(g.dx) > Math.abs(g.dy)) goAuthor(-1);
        },
        onPanResponderTerminate: () => {
          setHeld(false);
          if (sideways.current !== null) turnTo(authorIdx);
          sideways.current = null;
          settleDrag();
        },
      });
    },
    [onClose, goAuthor, turnTo, turn, authorIdx, list.length, reduceMotion, width, own, sheet, typing, focus, openingOriginal, edgeTop, edgeBottom, dragY, settleDrag],
  );

  // "Hide live", "Hide story"...: the same hide as the row's menu, and on to the next page.
  const hideCurrent = (ids: string[]) => {
    setActivityItemsHidden(ids, true);
    setSheet(null);
    toastSuccess(t("stories.play.hidden", { defaultValue: "Hidden from your activity bar" }), {
      actionLabel: t("common.undo", { defaultValue: "Undo" }),
      onActionPress: () => setActivityItemsHidden(ids, false),
    });
    const gone = list[authorIdx]?.items[itemIdx]?.id;
    const left = list.map(e => ({ ...e, items: e.items.filter(it => it.id !== gone) }));
    if (!left[authorIdx]?.items.length) {
      const rest = left.filter(e => e.items.length > 0);
      if (!rest.length) return onClose();
      setList(rest);
      setAuthorIdx(Math.min(authorIdx, rest.length - 1));
      setItemIdx(0);
      return;
    }
    setList(left);
    setItemIdx(Math.min(itemIdx, left[authorIdx].items.length - 1));
  };
  if (!entry || !item) return null;
  const isLiked = liked[item.id] ?? item.liked;
  const shareable = item.shareable && Date.parse(item.expiresAt) > Date.now();
  const momentUrl = `${WEBSITE_LINK}/app/moment/${encodeURIComponent(item.id)}`;

  const remix = () => {
    const source = { id: item.id, name: nameOf(entry.author) };
    if (!me) onClose();
    requireAuth(() => {
      openStoryCreator(source);
      onClose();
    });
  };

  // "Filter: name" on a Moment made with someone's filter: try it in a new Moment.
  const tryFilter = (id: string) => {
    if (!me) onClose();
    requireAuth(() => {
      getFilter(id, true)
        .then(({ filter }) => openFilterInCreator(filter))
        .catch(() => toastError(t("madeFilters.notFound", { defaultValue: "Filter not found" })));
    });
  };

  const copyLink = async () => {
    try {
      const copied = await Clipboard.setStringAsync(momentUrl);
      if (!copied) throw new Error("Clipboard unavailable");
      setSheet(null);
      toastSuccess(t("stories.linkCopied", { defaultValue: "Link copied" }));
    } catch {
      toastError(t("stories.copyLinkFailed", { defaultValue: "Couldn't copy the story link." }));
    }
  };
  // Caption + words drawn on the picture, in the viewer's language.
  const translate = async () => {
    setSheet(null);
    // Loaded on first tap, like the sheet: the translate path pulls in the i18n stack.
    const [{ translateMoment }, { ensureAiConsent }] = await Promise.all([import("./moment-translate"), import("../../libs/ai-consent")]);
    if (!(await ensureAiConsent())) return;
    const id = item.id;
    setTranslation({ id, loading: true, error: null, result: null });
    setSheet("translate");
    try {
      const result = await translateMoment(item);
      setTranslation((cur) => (cur?.id === id ? { id, loading: false, error: null, result } : cur));
    } catch {
      setTranslation((cur) => (cur?.id === id
        ? { id, loading: false, error: t("stories.translateFailed", { defaultValue: "Couldn't translate right now. Try again." }), result: null }
        : cur));
    }
  };
  const shareOutside = (url = momentUrl) => {
    void Share.share(Platform.OS === "ios" ? { url } : { message: url })
      .then(() => setSheet(null))
      .catch(() => { if (url === momentUrl) void copyLink(); });
  };

  const openOriginal = async () => {
    if (!item.remixSourceId || originalRequest.current) return;
    const request = Symbol();
    originalRequest.current = request;
    setOpeningOriginal(true);
    try {
      const { author, item: original } = await getStory(item.remixSourceId, !!me);
      if (originalRequest.current !== request) return;
      if (!author || !original.shareable || Date.parse(original.expiresAt) <= Date.now()) {
        throw new Error("Original moment unavailable");
      }
      openStoryViewer(
        [{ author, own: author.address.toLowerCase() === me, following: false, seen: original.viewed, latestAt: original.createdAt, items: [original] }],
        0,
        true,
      );
    } catch {
      if (originalRequest.current === request) toastError(t("stories.originalUnavailable", { defaultValue: "The original story is no longer available." }));
    } finally {
      if (originalRequest.current === request) {
        originalRequest.current = null;
        setOpeningOriginal(false);
      }
    }
  };

  // A person's face opens their profile, Riftn's own page opens itself.
  const openAuthor = () => (house ? item.activity!.main.run() : onOpenProfile(entry.author.address));

  const followAuthor = () =>
    requireAuth(() => {
      const address = entry.author.address;
      setJustFollowed(address);
      followUser(me, address)
        .then(() => { void queryClient.invalidateQueries({ queryKey: ["story-shelf"] }); })
        .catch(() => toastError(t("common.tryAgain", { defaultValue: "Try again" })))
        .finally(() => setJustFollowed((current) => (current === address ? null : current)));
    });

  const toggleLike = () =>
    requireAuth(() => {
      const next = !isLiked;
      if (next) {
        const id = Date.now();
        setBursts((b) => [...b, id]);
        setTimeout(() => setBursts((b) => b.filter((x) => x !== id)), 2600);
      }
      setLiked((m) => ({ ...m, [item.id]: next }));
      likeStory(item.id, next).catch(() => setLiked((m) => ({ ...m, [item.id]: !next })));
    });

  const sendReply = async () => {
    const text = reply.trim();
    if (!item.allowReplies || own || !me || !text || sendingReply.current) return;
    sendingReply.current = true;
    setSending(true);
    const input = replyInput.current;
    try {
      const outcome = await sendStoryReply(item.id, text, t("stories.repliedTo", { defaultValue: "Replied to your story" }), me, ws);
      if (outcome === "paid-chat") {
        toastError(t("stories.paidChat", { defaultValue: "This person charges for messages. Open the chat to send it." }));
      } else {
        toastSuccess(t("stories.replySent", { defaultValue: "Reply sent" }));
        if (replyInput.current === input) {
          setReply("");
          input?.blur();
        }
      }
    } catch (error) {
      toastError(error instanceof Error ? error.message : t("stories.replyFailed", { defaultValue: "Couldn't send your reply." }));
    } finally {
      sendingReply.current = false;
      setSending(false);
    }
  };

  const remove = async () => {
    try {
      await (own ? deleteStory(item.id) : modDeleteStory(item.id));
      void queryClient.invalidateQueries({ queryKey: ["moment-archive", me] });
      toastSuccess(t("stories.deleted", { defaultValue: "Story deleted" }));
      setSheet(null);
      const rest = entry.items.filter((x) => x.id !== item.id);
      if (!rest.length) return onClose();
      setList((l) => l.map((e, i) => (i === authorIdx ? { ...e, items: rest } : e)));
      setItemIdx((i) => Math.min(i, rest.length - 1));
    } catch {
      toastError(t("stories.deleteFailed", { defaultValue: "Couldn't delete it. Try again." }));
    }
  };

  // The picture fills the screen edge to edge like the live player (and web)
  // when that crops only a little; otherwise the whole moment stays in view,
  // so text and stickers near the sides are never cut on tall phones.
  const ratio = item.width && item.height ? item.width / item.height : 9 / 16;
  const screenRatio = viewport.width && viewport.height ? viewport.width / viewport.height : ratio;
  const fit = storyFit(ratio, screenRatio);
  // Mentions follow the same 9:16 crop as the picture.
  const linkedKind = item.postKind ?? linkedPost.data?.kind ?? (item.type === "video" ? "video" : "photo");
  const cardRatio = clampMomentRatio(ratio, linkedKind);
  /** Every photo and video Story carries the words of a card, whether it was shared from a post or not. */
  const words = !item.activity && !(linkedPostId != null && linkedKind === "text");
  const boxed = words && linkedPostId != null && !item.postFill;
  const cardSide = viewport.width <= 0 ? 0
    : boxed ? plainCardWidth(viewport.width, viewport.height, cardRatio) : sharedCardWidth(viewport.width, viewport.height, cardRatio);
  const boxedPhoto = linkedPostId != null && item.type === "photo" && linkedKind !== "text" && !item.postFill;
  const mentionFrameWidth = boxedPhoto
    ? cardSide
    : fit === "contain"
      ? Math.min(viewport.width, viewport.height * 9 / 16)
      : Math.max(viewport.width, viewport.height * 9 / 16);
  const mentionFrameHeight = boxedPhoto ? mentionFrameWidth / cardRatio : mentionFrameWidth * 16 / 9;

  const mediaFit: "cover" | "contain" = linkedPostId != null && !item.postFill && linkedKind !== "text" ? "cover" : fit;

  /**
   * One tap on a shared post offers it: "See post" comes up at the finger and
   * a tap there opens it. The screen's outer edges always skip.
   */
  const onCardPress = (event: GestureResponderEvent) => {
    if (see) return setSeeAt(null);
    const { pageX, pageY } = event.nativeEvent;
    // A screen reader's tap has no place on the screen: open the post at once.
    if (!pageX && !pageY) return openLinkedPost();
    const rel = viewport.width ? pageX / viewport.width : 0.5;
    if (rel <= POST_EDGE) return goItem(-1);
    if (rel >= 1 - POST_EDGE) return goItem(1);
    setSeeAt({ id: item.id, x: Math.min(Math.max(pageX, 96), viewport.width - 96), y: Math.max(pageY, insets.top + 130) });
  };
  const openLinkedPost = () => {
    if (item.postTokenId == null) return;
    const details = linkedPost.data;
    const author = details?.authorAddress || item.postAuthorAddress || (item.postAuthorName ? undefined : entry.author.address);
    // A failed preview leaves data undefined. Let the post screen resolve access.
    if ((details?.authorPrivate || details === null) && author) {
      onOpenProfile(author);
      return;
    }
    if (openingPost.current) return;
    const tokenId = String(item.postTokenId);
    openingPost.current = true;
    setHeld(true);
    // The post goes on top of the viewer, presented the same way so it is not
    // placed under it; the viewer stays open beneath, and Back shows it again
    // on the same Moment. Reuse the source already loaded for the card. Cold
    // taps still resolve normally.
    const video = details?.videoPost;
    if (video && canOpenPostVideoViewer(video)) {
      navigation.navigate(ScreenNames.ShortsViewer as never, postVideoViewerParams(video, tokenId) as never);
    } else if (linkedKind === "video") {
      void openPostOverStory(navigation as never, tokenId);
    } else {
      navigation.navigate(ScreenNames.FeedDetail as never, { tokenId, overDrawer: true } as never);
    }
  };
  const picture = item.type === "video" && videoUri ? (
    <>
      {/* A film's first picture, until the film itself is drawn. */}
      {filmDrawn !== item.id && item.posterUrl ? (
        <Image source={{ uri: item.posterUrl }} style={StyleSheet.absoluteFill} contentFit={mediaFit} pointerEvents="none" />
      ) : null}
      <DrawnVideoView key={item.id} player={player} style={StyleSheet.absoluteFill} contentFit={mediaFit} nativeControls={false} onFirstFrameRender={() => setFilmDrawn(item.id)} />
    </>
  ) : (
    <Image
      key={item.id}
      source={{ uri: item.mediaUrl || item.posterUrl || undefined }}
      style={StyleSheet.absoluteFill}
      contentFit={mediaFit}
      onLoad={() => {
        setLoadedId(item.id);
        const uri = momentStill(item);
        if (uri) setBehind({ uri, person: entry.author.address, fit: mediaFit });
      }}
      onError={() => setLoadedId(item.id)}
    />
  );

  /** Where the Story came from: the filter it wears, the Story it was made from. */
  const credits = item.filter || item.remixSourceId ? (
    <>
      {item.filter ? (
        <TouchableOpacity style={[styles.original, styles.darkGlass]} onPress={() => tryFilter(item.filter!.id)} accessibilityRole="button"
          accessibilityLabel={t("madeFilters.tryCredit", { name: item.filter.name, defaultValue: "Filter: {{name}}. Tap to try it" })}>
          <Icon name="Wand" size={16} color="#fff" />
          <Text style={styles.originalText} numberOfLines={1}>{t("madeFilters.credit", { name: item.filter.name, defaultValue: "Filter: {{name}}" })}</Text>
        </TouchableOpacity>
      ) : null}
      {item.remixSourceId ? (
        <TouchableOpacity style={[styles.original, styles.darkGlass]} onPress={() => void openOriginal()} disabled={openingOriginal} accessibilityRole="button">
          <Icon name="Repeat2" size={16} color="#fff" />
          <Text style={styles.originalText} numberOfLines={1}>{t("stories.watchOriginal", { defaultValue: "Watch original story" })}</Text>
        </TouchableOpacity>
      ) : null}
    </>
  ) : null;
  /** Free height above (and below) a picture shown whole. */
  const edge = words && !boxed && fit === "contain" ? Math.max(0, (viewport.height - viewport.width / ratio) / 2) : 0;
  const wordsLine = linkedPostId != null
    ? [linkedPost.data?.authorName || item.postAuthorName, linkedPost.data?.views
      ? t("stories.spot.views", { n: formatCount(linkedPost.data.views), defaultValue: "{{n}} views" }) : null].filter(Boolean).join(", ")
    : null;
  // The live video keeps its own surface; a photo fades at its edges.
  const media = edge > 0 && item.type !== "video" ? <SoftEdges edge={edge} height={viewport.height}>{picture}</SoftEdges> : picture;
  const overlay = item.overlayUrl ? <Image source={{ uri: item.overlayUrl }} style={StyleSheet.absoluteFill} contentFit={fit} pointerEvents="none" /> : null;

  // A photo or an activity's page covers the ring itself the moment it is
  // drawn: on top, the ring went on turning over a picture already there.
  const ringOnTop = !item.activity && (item.type === "video" || linkedPostId != null);
  const waitRing = !loaded ? <Waiting key={item.id} face={avatarOf(entry.author, 96)} overWords={!!item.activity || !!words} /> : null;

  return (
    <DarkRoomProvider>
      <View className="dark-surface" style={styles.root} {...pan.panHandlers}>
      <Animated.View testID="story-backdrop" pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: backdrop }]} />
      {/* The turning page gets a layer of its own: iPhones sort turned layers beside
          each other by depth, and the black behind it covered half of the turn. */}
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none" collapsable={false}>
      <Animated.View testID="story-page" style={[StyleSheet.absoluteFill, styles.cubeFace, { transform: [{ translateY: dragY }, ...cubeTurn(turn, authorIdx, width)] }]}>
        <View style={styles.mediaFrame} onLayout={({ nativeEvent: { layout: { width, height } } }) => {
          setViewport((previous) => previous.width === width && previous.height === height ? previous : { width, height });
        }}>
          {/* Their face, already here from the row, until the picture is: never a black page. */}
          <Image source={{ uri: avatarOf(entry.author, 96) ?? undefined }} style={styles.around} contentFit="cover" blurRadius={40} pointerEvents="none" />
          <View style={[StyleSheet.absoluteFill, styles.aroundShade]} pointerEvents="none" />
          {item.activity ? waitRing : null}
          {item.activity ? (
            <React.Suspense fallback={null}><ActivityPage key={item.id} play={item.activity} cover={item.posterUrl} face={avatarOf(entry.author, 112)} own={own} paused={still && loaded} muted={muted || (own && !!item.activity.live)} onReady={markActivityReady} /></React.Suspense>
          ) : null}
          {/* Whatever the picture leaves free is its own blur, never a black bar. */}
          {(boxed || edge > 0) && (item.posterUrl || item.mediaUrl) ? (
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              <Image source={{ uri: item.posterUrl || item.mediaUrl || undefined }} style={styles.around} contentFit="cover" blurRadius={40} />
              <View style={[StyleSheet.absoluteFill, styles.aroundShade]} />
            </View>
          ) : null}
          {behind && !item.activity && linkedPostId == null && behind.person === entry.author.address ? (
            <Image source={{ uri: behind.uri }} style={StyleSheet.absoluteFill} contentFit={behind.fit} pointerEvents="none" />
          ) : null}
          {ringOnTop || item.activity ? null : waitRing}
          {!item.activity && (linkedPostId == null || linkedKind === "text") && <>{media}{linkedPostId == null ? overlay : null}</>}
          <LinearGradient colors={["rgba(0,0,0,0.7)", "rgba(0,0,0,0)"]} style={[styles.topShade, { height: insets.top + 128 }]} pointerEvents="none" />
          {/* A card melts into its own colour, under its own words. */}
          {item.activity || words ? null : (
            <LinearGradient colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.35)", "rgba(0,0,0,0.72)"]} style={styles.bottomShade} pointerEvents="none" />
          )}
          {ringOnTop ? waitRing : null}

          {/* Tap zones: left third back, the rest forward; hold anywhere pauses. An activity opens from its middle and skips from its edges. */}
          <View style={styles.zones} pointerEvents={sheet || openingOriginal ? "none" : "auto"}>
            <Pressable style={{ width: item.activity ? width * POST_EDGE : width / 3 }} onPress={() => goItem(-1)} onLongPress={() => setHeld(true)} onPressOut={() => setHeld(false)} delayLongPress={180} />
            {item.activity ? (
              <Pressable testID="activity-open" style={{ flex: 1 }} onPress={() => activityRef.current?.main.run()} onLongPress={() => setHeld(true)} onPressOut={() => setHeld(false)} delayLongPress={180}
                accessibilityRole="button" accessibilityLabel={item.activity.main.label} />
            ) : null}
            <Pressable style={item.activity ? { width: width * POST_EDGE } : { flex: 1 }} onPress={() => goItem(1)} onLongPress={() => setHeld(true)} onPressOut={() => setHeld(false)} delayLongPress={180} />
          </View>

          {linkedPostId != null && cardSide > 0 && (
            <SharedMomentCard
              stageW={viewport.width}
              stageH={viewport.height}
              kind={linkedKind}
              ratio={ratio}
              fill={item.postFill === true}
              chipBottom={footGap(insets.bottom) + 116}
              chip={!words}
              plain={words}
              details={linkedPost.data}
              fallback={{
                authorName: item.postAuthorName || nameOf(entry.author),
                authorHandle: item.postAuthorName || entry.author.username || undefined,
                avatarUrl: item.postAuthorName ? undefined : avatarOf(entry.author, 32) ?? undefined,
              }}
              pending={linkedPost.isPending}
              onPress={onCardPress}
              onHold={() => setHeld(true)}
              onRelease={() => setHeld(false)}
            >
              {linkedKind !== "text" ? media : null}
            </SharedMomentCard>
          )}
          {linkedPostId != null && overlay}
          {see ? (
            <>
              <Pressable style={StyleSheet.absoluteFill} onPress={() => setSeeAt(null)} accessibilityRole="button" accessibilityLabel={t("common.close", { defaultValue: "Close" })} />
              <Reanimated.View entering={FadeIn.duration(160)} pointerEvents="box-none" style={[styles.seeSpot, { left: see.x - 96, top: see.y - 58 }]}>
                <Pressable testID="story-see-post" onPress={() => { setSeeAt(null); openLinkedPost(); }} accessibilityRole="button">
                  <View style={styles.see}>
                    <Text style={styles.seeText} numberOfLines={1}>{t("votedOff.seePost", { defaultValue: "See post" })}</Text>
                    <Icon name="ChevronRight" size={16} color="#fff" />
                  </View>
                </Pressable>
                <View style={styles.seeTip} pointerEvents="none" />
              </Reanimated.View>
            </>
          ) : null}
          {/* The head already says who it is: a Story without words or credits keeps its foot clear. */}
          {words && !boxed && (item.caption || linkedPostId != null) ? <CardMelt src={item.posterUrl || item.mediaUrl} kind="moment" fade={linkedPostId == null ? "soft" : "picture"} /> : null}
          {/* All of them at once: a title that came later pushed the label up. */}
          {words && (item.caption || (linkedPostId == null ? credits : !linkedPost.isPending)) ? (
            <CardWords kind="moment" tag={null}
              title={item.caption
                ? <MomentCaption key={item.id} text={item.caption} publicContent={item.shareable === true} style={captionSize(item.caption)} />
                : linkedPostId != null ? linkedPost.data?.title || linkedPost.data?.description : null}
              faces={[linkedPost.data?.avatarUrl]}
              line={wordsLine}>
              {credits}
            </CardWords>
          ) : null}
          {!sheet && !openingOriginal && item.mentions.length > 0 && mentionFrameWidth > 0 ? (
            <View pointerEvents="box-none" style={{
              position: "absolute",
              left: (viewport.width - mentionFrameWidth) / 2,
              top: viewport.height * (boxedPhoto ? PLAIN_CARD_MIDDLE : 0.5) - mentionFrameHeight / 2,
              width: mentionFrameWidth,
              height: mentionFrameHeight,
            }}>
              {item.mentions.map((m) => (
                <Pressable
                  key={`${m.address}-${m.x}`}
                  accessibilityRole="link"
                  accessibilityLabel={t("upload.studio.mention", { defaultValue: "Mention" })}
                  onPress={() => onOpenProfile(m.address)}
                  style={{ position: "absolute", left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w * 100}%`, height: `${m.h * 100}%` }}
                />
              ))}
            </View>
          ) : null}
        </View>

        {/* One thin bar per moment, the current one filling as it plays (as on web). */}
        <StoryProgress
          fill={fill}
          played={played}
          items={entry.items}
          itemIdx={itemIdx}
          top={insets.top + 5}
          label={t("stories.nOfM", { n: itemIdx + 1, m: entry.items.length, defaultValue: "{{n}} of {{m}}" })}
        />

        {/* Who posted it, straight on the picture like the live player: the
            face with Follow as a small glass +, name and age, then bare icons. */}
        <View style={[styles.head, { top: insets.top + 14 }]} pointerEvents="box-none">
          <View style={styles.faceSlot}>
            <Avatar uri={house ? house.face : avatarOf(entry.author, 36)} size={36} radius={house ? 18 : undefined} name={entry.author.username || entry.author.address} onPress={openAuthor} />
            {canFollow ? (
              <Pressable
                onPress={followAuthor}
                hitSlop={10}
                className="dark-surface"
                style={styles.followBadge}
                accessibilityRole="button"
                accessibilityLabel={t("follow.follow", { defaultValue: "Follow" })}
              >
                <View pointerEvents="none" style={styles.followFill}>
                  <Icon name="Plus" size={13} color="#fff" strokeWidth={3.5} />
                </View>
              </Pressable>
            ) : null}
          </View>
          <Pressable style={styles.who} accessibilityRole="link" accessibilityLabel={nameOf(entry.author)} onPress={openAuthor}>
            <View style={styles.whoRow}>
              <Text style={styles.whoName} numberOfLines={1}>
                {own && !item.activity ? t("stories.yourDay", { defaultValue: "Your day" }) : nameOf(entry.author)}
              </Text>
              {item.activity ? null : <CardTag kind="moment" small />}
            </View>
            {item.activity ? (
              <Text style={styles.whoSub} numberOfLines={1}>
                {item.activity.when ?? item.activity.detail}
              </Text>
            ) : (
            <Text style={styles.whoSub} numberOfLines={1}>
              {momentAge(item.createdAt)}
              {item.audience === "followers" ? ` · ${t("stories.followersOnly", { defaultValue: "Followers" })}` : ""}
              {item.closeFriends || item.audience === "close_friends" ? (
                <Text style={{ color: "#4ade80", fontWeight: "700" }}>{` · ★ ${t("stories.closeFriends", { defaultValue: "Close friends" })}`}</Text>
              ) : null}
            </Text>
            )}
          </Pressable>
          {(item.type === "video" && !item.muted) || item.song || item.activity?.live || item.activity?.show?.type === "replay" || item.activity?.show?.type === "tv" ? (
            <Pressable onPress={() => setMutedState(!muted)} hitSlop={6} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={muted ? t("common.unmute", { defaultValue: "Unmute" }) : t("common.mute", { defaultValue: "Mute" })}>
              <ShadowedIcon name={muted ? "VolumeX" : "Volume2"} size={19} />
            </Pressable>
          ) : null}
          <Pressable onPress={() => setSheet("more")} hitSlop={6} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t("stories.moreActions", { defaultValue: "Story options" })} accessibilityState={{ expanded: sheet === "more" }}>
            <ShadowedIcon name="EllipsisVertical" size={20} />
          </Pressable>
          <Pressable onPress={onClose} hitSlop={6} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t("common.close", { defaultValue: "Close" })}>
            <ShadowedIcon name="X" size={21} />
          </Pressable>
        </View>

        {/* Status on one line, text on the picture like the live pills. */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={[styles.status, { top: insets.top + 66 }]}
          contentContainerStyle={styles.statusRow}
        >
          {own && !item.activity ? (
            <Pressable style={styles.pill} onPress={() => setSheet("viewers")} accessibilityRole="button" accessibilityLabel={t("stories.whoWatched", { defaultValue: "Who watched" })}>
              <ShadowedIcon name="Eye" size={14} />
              <Text style={styles.pillText}>{viewsLabel}</Text>
              {(item.likeCount ?? 0) > 0 ? (
                <>
                  <MomentHeart size={12} filled />
                  <Text style={styles.pillText}>{formatCount(item.likeCount ?? 0)}</Text>
                </>
              ) : null}
            </Pressable>
          ) : null}
          {item.song ? (
            <View style={[styles.pill, { maxWidth: 220 }]}>
              {item.song.artworkUrl ? <Image source={{ uri: item.song.artworkUrl }} style={styles.songArt} /> : <ShadowedIcon name="Music" size={13} />}
              <Text style={[styles.pillText, { flexShrink: 1 }]} numberOfLines={1}>
                {item.song.title}
                {item.song.artist ? ` · ${item.song.artist}` : ""}
              </Text>
            </View>
          ) : null}
        </ScrollView>

        {/* Private reply and Moment actions. */}
        {/* The keyboard view sets its own bottom padding on iPhone, so the safe-area gap lives on an inner view. */}
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[styles.bottom, sheet ? styles.hidden : undefined]}
          pointerEvents={sheet ? "none" : "box-none"}
          accessibilityElementsHidden={!!sheet}
          importantForAccessibility={sheet ? "no-hide-descendants" : "auto"}
        >
          <View style={[styles.bottomInner, { paddingBottom: typing || focus === "typing" ? 10 : footGap(insets.bottom) }]} pointerEvents="box-none">
          {!item.activity && !words && (item.caption || credits) ? (
            <View style={styles.captionWrap} pointerEvents="box-none">
              {credits}
              {item.caption ? <MomentCaption key={item.id} text={item.caption} publicContent={item.shareable === true} /> : null}
            </View>
          ) : null}
          {item.activity ? (
            <View style={styles.replyRow}>
              <React.Suspense fallback={<View style={styles.footSpace} />}>
                <ActivityControls key={item.id} play={item.activity} author={entry.author} face={avatarOf(entry.author, 64)} own={own} accent={accent}
                  following={following} onFollow={followAuthor} onFocus={setFocus} />
              </React.Suspense>
            </View>
          ) : (
          <View style={styles.replyRow}>
            <FootBar active={typing}>
            {own ? (
              <TouchableOpacity style={styles.inBar} onPress={() => setSheet("viewers")} accessibilityRole="button" accessibilityLabel={t("stories.whoWatched", { defaultValue: "Who watched" })}>
                <Icon name="Eye" size={18} color="#fff" />
                <Text style={styles.statText}>{viewsLabel}</Text>
                {(item.likeCount ?? 0) > 0 ? (
                  <>
                    <MomentHeart size={15} filled />
                    <Text style={styles.statText}>{formatCount(item.likeCount ?? 0)}</Text>
                  </>
                ) : null}
              </TouchableOpacity>
            ) : !me ? (
              <TouchableOpacity style={styles.inBar} onPress={() => requireAuth(() => {})} accessibilityRole="button" accessibilityLabel={t("stories.signInToReply", { defaultValue: "Sign in to reply" })}>
                <Text style={styles.replyPlaceholder}>{t("stories.do.reply", { defaultValue: "Reply" })}</Text>
              </TouchableOpacity>
            ) : item.allowReplies ? (
              <View style={styles.inBar}>
                <GrowingInput
                  key={item.id}
                  ref={replyInput}
                  value={reply}
                  editable={!sending}
                  onChangeText={setReply}
                  onFocus={() => setTyping(true)}
                  onBlur={() => setTyping(false)}
                  placeholder={t("stories.do.reply", { defaultValue: "Reply" })}
                  accessibilityLabel={t("stories.sendPrivateReply", { defaultValue: "Send a private reply" })}
                  placeholderTextColor="rgba(255,255,255,0.7)"
                  lines={4}
                  style={styles.replyInput}
                  keyboardAppearance="dark"
                  returnKeyType="send"
                  submitBehavior="submit"
                  onSubmitEditing={() => void sendReply()}
                  maxLength={500}
                />
              </View>
            ) : (
              <View style={styles.inBar}>
                <Text style={styles.repliesOff} numberOfLines={1}>{t("stories.repliesOff", { defaultValue: "Replies are off" })}</Text>
              </View>
            )}
            {/* Makes room for the words while a reply is being typed. */}
            {!own && !typing && !reply && !sending ? (
              <Pressable onPress={() => requireAuth(() => { setTipUsed(true); setSheet("tip"); })} style={footStyles.barKey} accessibilityRole="button" accessibilityLabel={t("comments.tip", { defaultValue: "Tip" })}>
                <View ref={gem} collapsable={false}>
                  <TipGemIcon tipped={false} burstKey={giftLandings} gift={gift} size={22} color="#fff" />
                </View>
              </Pressable>
            ) : null}
            {!own ? (
              <Pressable onPress={toggleLike} style={footStyles.barKey} accessibilityRole="button" accessibilityLabel={t("stories.like", { defaultValue: "Like" })} accessibilityState={{ selected: isLiked }}>
                <MomentHeart size={22} filled={isLiked} />
              </Pressable>
            ) : null}
            <Pressable onPress={() => setSheet("comments")} style={footStyles.barKey} accessibilityRole="button" accessibilityLabel={t("stories.comments", { defaultValue: "Comments" })}>
              <MomentComment size={22} />
              {(item.commentCount ?? 0) > 0 ? (
                <View style={styles.countBadge} pointerEvents="none">
                  <Text style={styles.countText}>{formatCount(item.commentCount ?? 0)}</Text>
                </View>
              ) : null}
            </Pressable>
            </FootBar>
            {!own && me && item.allowReplies && (typing || reply || sending) ? (
              <Pressable
                onPress={() => void sendReply()}
                disabled={sending || !reply.trim()}
                style={({ pressed }) => [
                  styles.key,
                  sending ? styles.sendPending : !reply.trim() ? styles.sendDisabled : pressed && styles.sendPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={t("stories.sendPrivateReply", { defaultValue: "Send a private reply" })}
                accessibilityState={{ disabled: sending || !reply.trim(), busy: sending }}
              >
                <View pointerEvents="none" style={[styles.sendFill, { backgroundColor: accent }]} />
                <View pointerEvents="none">{sending ? <ActivityIndicator color="#0b0b0c" /> : <Icon name="Send" size={20} color="#0b0b0c" />}</View>
              </Pressable>
            ) : linkedPostId != null ? (
              <WhiteKey word={t("stories.do.open", { defaultValue: "Open" })} onPress={openLinkedPost} />
            ) : own && shareable ? (
              <WhiteKey word={t("stories.share", { defaultValue: "Share" })} onPress={() => setSheet("share")} />
            ) : (
              <WhiteKey word={t("nav.profile", { defaultValue: "Profile" })} onPress={openAuthor} />
            )}
          </View>
          )}
          </View>
          <FloatHearts bursts={bursts} right={own ? 12 : 116} bottom={footGap(insets.bottom) + 48} />
        </KeyboardAvoidingView>

        {!own && tipUsed ? (
          <React.Suspense fallback={null}>
            <GlassTipSheet key={entry.author.address} visible={sheet === "tip"} onClose={() => setSheet(null)}
              toAddress={entry.author.address} recipientName={personName(entry.author)} tipContext="user" gemSpot={gemId} />
          </React.Suspense>
        ) : null}
        {sheet === "share-dm" && (
          <ShareToDmSheet visible url={momentUrl} onClose={() => setSheet("share")} />
        )}
        {sheet === "comments" && (
          <StoryComments
            key={item.id}
            item={item}
            signedIn={!!me}
            bottom={insets.bottom}
            onClose={() => setSheet(null)}
            onOpenProfile={onOpenProfile}
            onSignIn={() => { setSheet(null); requireAuth(() => {}); }}
            onCount={(n) => setList((l) => l.map((e, i) => (i === authorIdx ? { ...e, items: e.items.map((it) => (it.id === item.id ? { ...it, commentCount: n } : it)) } : e)))}
          />
        )}
        {sheet === "translate" && translation?.id === item.id ? (
          <React.Suspense fallback={null}>
          <ImageTranslationSheet
            visible
            onClose={() => { setSheet(null); setTranslation(null); }}
            isLoading={translation.loading}
            error={translation.error}
            result={translation.result}
          />
          </React.Suspense>
        ) : null}
        {sheet && sheet !== "share-dm" && sheet !== "comments" && sheet !== "translate" && sheet !== "tip" ? (
          <ViewerSheet
            kind={sheet}
            activityOnly={!!item.activity}
            hideText={item.activity ? hideLabel(item.activity.kind, t, item.activity.show) : !own ? hideLabel("moment", t) : undefined}
            onHideBar={item.activity ? () => { setActivityBarHidden(true); setSheet(null); onClose(); } : undefined}
            house={!!house}
            onBlock={item.activity && me && !own && !house ? () => {
              const ids = item.activity!.hideIds;
              void import("../../services/block.service").then(m => m.blockUser(entry.author.address)).then(() => hideCurrent(ids)).catch(() => toastError(t("common.somethingWentWrong", { defaultValue: "Something went wrong" })));
            } : undefined}
            onHide={() => hideCurrent(item.activity ? item.activity.hideIds : [`story:${item.id}`])}
            audience={audience}
            viewsLabel={viewsLabel}
            own={own}
            canModerate={!own && isContentModerator(me)}
            onClose={() => {
              setSheet(null);
              // Their stories were just hidden: on to the next person.
              if (hidAuthor.current) { hidAuthor.current = false; goAuthor(1); }
            }}
            onPick={setSheet}
            onDelete={remove}
            onRemix={shareable ? remix : undefined}
            onTranslate={() => void translate()}
            onCopyLink={shareable ? copyLink : undefined}
            onShareOutside={shareable ? () => shareOutside() : undefined}
            onShare={item.activity?.share ? () => shareOutside(WEBSITE_LINK + item.activity!.share!) : !(own && linkedPostId == null) && shareable ? () => setSheet("share") : undefined}
            onShareToDm={shareable && me ? () => setSheet("share-dm") : undefined}
            authorAddress={entry.author.address}
            onViewProfile={onOpenProfile}
            onMute={me && !house ? () => setSheet("hide") : undefined}
            onHideChange={(change) => { if (change.theirStories !== undefined) hidAuthor.current = !change.theirStories; }}
            onUnfollow={me && following ? () => {
              setSheet(null);
              const address = entry.author.address;
              void unfollowUser(me, address)
                .then(() => {
                  setList((l) => l.map((e) => (e.author.address === address ? { ...e, following: false } : e)));
                  void queryClient.invalidateQueries({ queryKey: ["story-shelf"] });
                  toastSuccess(t("stories.unfollowedToast", { defaultValue: "Unfollowed" }));
                })
                .catch(() => toastError(t("common.tryAgain", { defaultValue: "Try again" })));
            } : undefined}
            onReport={(reason) => {
              setSheet(null);
              if (!me) onClose();
              requireAuth(() => {
                void reportStory(item.id, reason)
                  .then(() => toastSuccess(t("stories.reported", { defaultValue: "Thanks. We'll take a look." })))
                  .catch(() => toastError(t("stories.reportFailed", { defaultValue: "Couldn't send the report." })));
              });
            }}
            bottom={insets.bottom}
          />
        ) : null}
      </Animated.View>
      </View>
      {[near - 1, near, near + 1].map((at) => {
        const person = list[at];
        if (!person) return null;
        const first = person.items[at < authorIdx ? 0 : at === authorIdx ? itemIdx : startIndex(person)];
        return <StoryCover key={`${person.author.address}-${person.items[0]?.id}`} entry={person} item={first} at={at} turn={turn} width={width} height={viewport.height} insets={insets} here={at === authorIdx} ready={loaded} />;
      })}
      </View>
    </DarkRoomProvider>
  );
}

const REPORT_REASONS = [
  { key: "spam", reason: "spam_misleading", label: "Spam" },
  { key: "nudity", reason: "sexual_content", label: "Nudity or sexual content" },
  { key: "harassment", reason: "harassment_bullying", label: "Bullying or harassment" },
  { key: "violence", reason: "violent_content", label: "Violence or dangerous acts" },
  { key: "hate", reason: "hateful_content", label: "Hate speech" },
  { key: "other", reason: "other", label: "Something else" },
];


function ViewerSheet({
  kind,
  activityOnly,
  onHideBar,
  onBlock,
  house,
  hideText,
  onHide,
  audience,
  viewsLabel,
  own,
  canModerate,
  onClose,
  onPick,
  onDelete,
  onRemix,
  onTranslate,
  onCopyLink,
  onShareOutside,
  onShareToDm,
  onShare,
  onViewProfile,
  onMute,
  onHideChange,
  onUnfollow,
  authorAddress,
  onReport,
  bottom,
}: {
  kind: Exclude<Sheet, null | "share-dm" | "translate" | "tip">;
  activityOnly?: boolean;
  onHideBar?: () => void;
  onBlock?: () => void;
  house?: boolean;
  hideText?: string;
  onHide?: () => void;
  audience: UseInfiniteQueryResult<InfiniteData<Awaited<ReturnType<typeof getStoryViewers>>>>;
  viewsLabel: string;
  own: boolean;
  canModerate: boolean;
  onClose: () => void;
  onPick: (s: Sheet) => void;
  onDelete: () => void;
  onRemix?: () => void;
  onTranslate: () => void;
  onCopyLink?: () => void;
  onShareOutside?: () => void;
  onShareToDm?: () => void;
  /** Share, for pages whose foot has no share key. */
  onShare?: () => void;
  authorAddress: string;
  onViewProfile: (address: string) => void;
  onMute?: () => void;
  onHideChange: (change: Partial<PersonView>) => void;
  onUnfollow?: () => void;
  onReport: (reason: string) => void;
  bottom: number;
}) {
  const { t } = useTranslation();
  const viewers = audience.data?.pages.flatMap(page => page.viewers) ?? [];

  return (
    <View style={styles.sheetBack}>
      <Pressable testID="story-sheet-back" style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={t("common.close", { defaultValue: "Close" })} />
      <View style={[styles.sheet, { paddingBottom: bottom + 16 }]} accessibilityViewIsModal onAccessibilityEscape={onClose}>
        {kind === "share" ? (
          <>
            {onShareToDm && <SheetRow icon="Send" label={t("feedCard.sendInMessage")} onPress={onShareToDm} />}
            {onCopyLink && <SheetRow icon="Link2" label={t("postOptions.copyLink", { defaultValue: "Copy link" })} onPress={onCopyLink} />}
            {onShareOutside && <SheetRow icon="Share2" label={t("stories.share", { defaultValue: "Share" })} onPress={onShareOutside} />}
            {onRemix && <SheetRow icon="Repeat2" label={t("stories.addToMoment", { defaultValue: "Add to your story" })} onPress={onRemix} />}
          </>
        ) : null}
        {kind === "more" && activityOnly ? (
          <>
            {onShare ? <SheetRow icon="Share2" label={t("stories.share", { defaultValue: "Share" })} onPress={onShare} /> : null}
            {hideText && onHide ? <SheetRow icon="EyeOff" label={hideText} onPress={onHide} /> : null}
            {!own && !house ? <SheetRow icon="User" label={t("stories.viewProfile", { defaultValue: "View profile" })} onPress={() => onViewProfile(authorAddress)} /> : null}
            {onHideBar ? <SheetRow icon="EyeOff" label={t("stories.activity.hideBar", { defaultValue: "Hide activity bar" })} onPress={onHideBar} /> : null}
            {!own && onMute ? <SheetRow icon="VolumeX" label={t("hidePerson.menu")} onPress={onMute} /> : null}
            {!own && onBlock ? <SheetRow icon="Ban" label={t("stories.play.blockCreator", { defaultValue: "Block creator" })} danger onPress={onBlock} /> : null}
          </>
        ) : null}
        {kind === "more" && !activityOnly ? (
          <>
            {hideText && onHide ? <SheetRow icon="EyeOff" label={hideText} onPress={onHide} /> : null}
            {onShare ? <SheetRow icon="Share2" label={t("stories.share", { defaultValue: "Share" })} onPress={onShare} /> : null}
            {onRemix ? <SheetRow icon="Repeat2" label={t("remix.title", { defaultValue: "Remix" })} onPress={onRemix} /> : null}
            <SheetRow icon="Languages" label={t("stories.translate", { defaultValue: "Translate" })} onPress={onTranslate} />
            {onCopyLink ? <SheetRow icon="Link2" label={t("postOptions.copyLink", { defaultValue: "Copy link" })} onPress={onCopyLink} /> : null}
            {own ? (
              <>
                <SheetRow icon="Eye" label={t("stories.whoWatched", { defaultValue: "Who watched" })} onPress={() => onPick("viewers")} />
                <SheetRow icon="Trash2" label={t("stories.delete", { defaultValue: "Delete story" })} danger onPress={() => onPick("delete")} />
              </>
            ) : (
              <>
                <SheetRow icon="User" label={t("stories.viewProfile", { defaultValue: "View profile" })} onPress={() => onViewProfile(authorAddress)} />
                {onUnfollow ? <SheetRow icon="UserMinus" label={t("stories.unfollow", { defaultValue: "Unfollow" })} onPress={onUnfollow} /> : null}
                {onMute ? <SheetRow icon="VolumeX" label={t("hidePerson.menu")} onPress={onMute} /> : null}
                <SheetRow icon="Flag" label={t("stories.report", { defaultValue: "Report" })} danger onPress={() => onPick("report")} />
                {canModerate ? <SheetRow icon="Trash2" label={t("stories.delete", { defaultValue: "Delete story" })} danger onPress={() => onPick("delete")} /> : null}
              </>
            )}
          </>
        ) : null}
        {kind === "delete" ? (
          <>
            <Text style={styles.sheetTitle}>{t("stories.deleteConfirm", { defaultValue: "Delete this story?" })}</Text>
            {canModerate ? <Text style={styles.empty}>{t("modDelete.storyBody")}</Text> : null}
            <SheetRow icon="Trash2" label={t("common.delete", { defaultValue: "Delete" })} danger onPress={onDelete} />
            <SheetRow icon="X" label={t("common.cancel", { defaultValue: "Cancel" })} onPress={onClose} />
          </>
        ) : null}
        {kind === "hide" ? <KeepDarkScope><HidePersonPanel person={{ address: authorAddress }} onChange={onHideChange} /></KeepDarkScope> : null}
        {kind === "report" ? (
          <>
            <Text style={styles.sheetTitle}>{t("stories.reportWhy", { defaultValue: "Why are you reporting this?" })}</Text>
            {REPORT_REASONS.map((r) => (
              <SheetRow key={r.key} label={t(`stories.reason.${r.key}`, { defaultValue: r.label })} onPress={() => onReport(r.reason)} />
            ))}
          </>
        ) : null}
        {kind === "viewers" && own ? (
          <>
            <Text style={styles.sheetTitle} accessibilityRole="header" accessibilityLiveRegion="polite">{viewsLabel}</Text>
            {audience.isPending ? (
              <PageContentSkeleton section round count={4} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
            ) : !audience.data ? (
              <SheetRow label={t("common.tryAgain", { defaultValue: "Try again" })} onPress={() => void audience.refetch()} disabled={audience.isFetching} />
            ) : viewers.length === 0 && !audience.hasNextPage ? (
              <Text style={styles.empty}>{t("stories.noViewsYet", { defaultValue: "No one has watched yet." })}</Text>
            ) : (
              <ScrollView style={{ maxHeight: 360 }}>
                {viewers.map((v) => (
                  <TouchableOpacity key={v.address} style={styles.viewerRow} accessibilityRole="link" accessibilityLabel={nameOf(v)} onPress={() => onViewProfile(v.address)}>
                    <Avatar uri={avatarOf(v, 36)} size={34} name={v.username || v.address} />
                    <Text style={styles.viewerName} numberOfLines={1}>
                      {nameOf(v)}
                    </Text>
                    {v.liked ? <Icon name="Heart" size={16} color="#FF5C78" fill="#FF5C78" /> : null}
                  </TouchableOpacity>
                ))}
                {audience.hasNextPage ? (
                  <SheetRow
                    label={t("common.loadMore", { defaultValue: "Load more" })}
                    onPress={() => void audience.fetchNextPage({ cancelRefetch: false })}
                    disabled={audience.isFetching}
                    loading={audience.isFetchingNextPage}
                  />
                ) : null}
              </ScrollView>
            )}
          </>
        ) : null}
      </View>
    </View>
  );
}

function SheetRow({ icon, label, onPress, danger, disabled, loading }: { icon?: React.ComponentProps<typeof Icon>["name"]; label: string; onPress: () => void; danger?: boolean; disabled?: boolean; loading?: boolean }) {
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} style={[styles.sheetRow, disabled && styles.sheetRowDisabled]} accessibilityRole="button" accessibilityState={{ disabled, busy: loading }}>
      {icon ? <Icon name={icon} size={18} color={danger ? "#FF5C78" : "#fff"} /> : null}
      <Text style={[styles.sheetRowText, danger && { color: "#FF5C78" }]}>{label}</Text>
      {loading ? <ActivityIndicator color="#fff" size="small" /> : null}
    </TouchableOpacity>
  );
}

/** Their face with a turning ring, only for a Story that keeps you waiting. */
function Waiting({ face, overWords }: { face: string | null; overWords: boolean }) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setLate(true), 250);
    return () => clearTimeout(id);
  }, []);
  if (!late) return null;
  return (
    <View testID="story-wait" style={[styles.center, overWords && styles.centerOverWords]} pointerEvents="none">
      <Image source={{ uri: face ?? undefined }} style={styles.loadingFace} contentFit="cover" />
      <View style={StyleSheet.absoluteFill}><View style={styles.center}><WaitRing size={80} width={3} color="#fff" /></View></View>
    </View>
  );
}

/** What you can do with a Story, in one glass bar, so its row matches every other card. */
function FootBar({ active, children }: { active: boolean; children: React.ReactNode }) {
  return <View style={[footStyles.bar, styles.growBar, active && footStyles.barOn]}><BarGlass />{children}</View>;
}

const styles = { ...pageStyles, ...StyleSheet.create({
  root: { flex: 1 },
  backdrop: { backgroundColor: "#000" },
  mediaFrame: { ...StyleSheet.absoluteFillObject, overflow: "hidden" },
  loadingFace: { width: 66, height: 66, borderRadius: 33 },
  center: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  // A long headline reaches the middle of the page: the ring turns above it.
  centerOverWords: { bottom: "42%" },
  bottomShade: { position: "absolute", bottom: 0, left: 0, right: 0, height: 300 },
  zones: { ...StyleSheet.absoluteFillObject, flexDirection: "row" },
  /** Web's dark glass over a photo: see-through dark, thin light rim. */
  darkGlass: {
    backgroundColor: "rgba(20,20,24,0.5)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
  },
  timingPlayed: { backgroundColor: "#fff" },
  timingFill: { height: 3, backgroundColor: "#fff", transformOrigin: "left" },
  hidden: { opacity: 0 },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0 },
  bottomInner: { paddingHorizontal: 16, paddingTop: 8 },
  followBadge: {
    position: "absolute",
    right: -6,
    bottom: -6,
    width: 22,
    height: 22,
  },
  // On its own layer: theme button material repaints a filled pressable.
  followFill: { width: 22, height: 22, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: "#E51950", borderWidth: 1.5, borderColor: "hsla(0,0%,100%,1)" },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  status: { position: "absolute", left: 0, right: 0, height: 28, flexGrow: 0 },
  statusRow: { paddingHorizontal: 8, gap: 8, alignItems: "center" },
  seeSpot: { position: "absolute", width: 192, height: 50, alignItems: "center", zIndex: 6 },
  see: { height: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingStart: 16, paddingEnd: 12, borderRadius: 10, backgroundColor: "rgba(28,28,32,0.94)" },
  seeText: { color: "#fff", fontSize: 15, fontWeight: "600", flexShrink: 1 },
  seeTip: { width: 12, height: 12, marginTop: -7, borderRadius: 2, backgroundColor: "rgba(28,28,32,0.94)", transform: [{ rotate: "45deg" }], zIndex: -1 },
  pill: { height: 28, paddingHorizontal: 4, flexDirection: "row", alignItems: "center", gap: 6 },
  pillText: { color: "rgba(255,255,255,0.9)", fontSize: 11, fontWeight: "600", ...TEXT_SHADOW },
  key: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  sendDisabled: { opacity: 0.45 },
  sendPending: { opacity: 0.85 },
  sendPressed: { transform: [{ scale: 0.97 }] },
  sendFill: { ...StyleSheet.absoluteFillObject, borderRadius: 11 },
  captionWrap: { marginRight: 60, marginBottom: 10, alignItems: "flex-start" },
  original: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 8, marginBottom: 6 },
  postAuthor: { opacity: 0.75, fontWeight: "500" },
  originalText: { color: "#fff", fontSize: 14 },
  songArt: { width: 16, height: 16, borderRadius: 4 },
  repliesOff: { flex: 1, color: "rgba(255,255,255,0.6)", fontSize: 13 },
  /** The words' place inside the bar. */
  inBar: { flex: 1, minWidth: 0, alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: 8 },
  replyRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  footSpace: { height: 48 },
  replyInput: { flex: 1, color: "#fff", fontSize: 15 },
  // Grows with a long reply; the row stays the usual height until then.
  growBar: { height: undefined, minHeight: ROW_HEIGHT, paddingVertical: 4 },
  replyPlaceholder: { color: "rgba(255,255,255,0.8)", fontSize: 14 },
  countBadge: {
    position: "absolute",
    top: 3,
    right: -3,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 6,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  countText: { color: "#0b0b0c", fontSize: 10.5, fontWeight: "800" },
  statText: { color: "#fff", fontSize: 14, fontWeight: "600", marginRight: 6 },
  sheetBack: { ...StyleSheet.absoluteFillObject, zIndex: 10, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: "#16161A",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 14,
    paddingHorizontal: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.12)",
  },
  sheetTitle: { color: "#fff", fontSize: 15, fontWeight: "700", paddingHorizontal: 8, paddingBottom: 8 },
  sheetRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, paddingHorizontal: 8 },
  sheetRowText: { color: "#fff", fontSize: 15 },
  empty: { color: "rgba(255,255,255,0.65)", paddingHorizontal: 8, paddingVertical: 16 },
  viewerRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 8 },
  viewerName: { flex: 1, minWidth: 0, overflow: "hidden", color: "#fff", fontSize: 14 },
  sheetRowDisabled: { opacity: 0.65 },
}) };
