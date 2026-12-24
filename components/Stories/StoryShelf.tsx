/** Live broadcasts and Stories share a horizontal shelf at the top of Home. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { Image } from "expo-image";
import MaskedView from "@react-native-masked-view/masked-view";
import Svg, { Path } from "react-native-svg";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useSnapshot } from "valtio";

import { useStoriesEnabled } from "../../hooks/useStoriesEnabled";
import { roomPlace, useGameLobbies, useGameLobbiesLoading } from "../../hooks/useGameLobbies";
import { useLobbyDetails } from "../games/LobbyDetails";
import Icon from "../ui/Icon";
import Avatar from "../common/Avatar";
import { useUser, useAuthActions } from "../../context/AuthContext";
import { useHorizontalSectionGuard, usePagerGestureRef } from "../../context/PagerGestureContext";
import { useAppTheme } from "../../context/ThemeContext";
import { useHomeMatureAllowed } from "../../hooks/useHomePostFilter";
import { useLiveNowItems, LiveFace, type LiveNowItem } from "../Home/LiveNowBar";
import { expectedRowLook, rememberRowLook, rowOwner, savedActivityRow, saveActivityRow, useSteadyRow, type ActivityRow, type RowLook, type ShelfData } from "../../libs/activity-first-paint";
import { useFacesReady } from "./useFacesReady";
import { getStoryShelf, type ShelfEntry, type StoryAuthor, type StoryItem } from "../../services/stories.service";
import { closeStoryViewer, openStoryCreator, openStoryViewer, storiesState, type PendingMoment } from "../../store/stories.store";
import { XmasSnowCap, useXmasPageSnow } from "../Christmas/XmasDecor";
import { avatarOf, nameOf, playable } from "./story-utils";
import { useBadgeAccount } from "../../hooks/useAccountBadge";
import { getAvatarUrl, getBadgeUrlFor } from "../../libs/misc";
import { useFeedViewMode, type FeedViewMode } from "../../libs/feedViewMode";
import StoryCreateBar, { StoryCreateTile, useStoryFeedLineMode } from "./StoryCreateBar";
import { useCreateBackground } from "../../libs/today-bar";
import { markActivityViewed, useViewedActivity } from "../../libs/activity-viewed";
import { storage } from "../../libs/storage";
import { formatCount } from "../../libs/format-count";
import { personHandle, personName } from "../../libs/person-name";
import { byLatest, activityLabel, colors, detailOf, elapsed, isSoftTag, RIFTN_ACCOUNT, tagFills, tagWord, timeLeft, type ActivityKind, type Extra } from "./activity";
import { activityItem, groupFor, type ActivityPlay } from "./activity-play";
import { useExtraActivity } from "./useExtraActivity";
import { useShelfJackpot } from "./useShelfJackpot";
import { useShelfTv } from "./useShelfTv";
import { TV_FACE, TV_SCENE, tvKey, tvPath } from "../../libs/shelf-tv";
import { JACKPOT_FACE, JACKPOT_KEY, JACKPOT_PATH } from "../../libs/jackpot-shelf";
import { tokenLabel } from "../../libs/token-label";
import { useActivityShelfPreferences } from "../../libs/activity-shelf-preferences";
import { ActivityShelfMenu, type ActivityTarget } from "./ActivityShelfMenu";

/** What Home's Moments seat held last time, read before the first frame. */
type ShelfSeat = "row" | "ask" | "none";
const SHELF_SEAT_KEY = "story-shelf-seat";
function readShelfSeat(): ShelfSeat {
  try {
    const value = storage.getString(SHELF_SEAT_KEY);
    return value === "ask" || value === "none" ? value : "row";
  } catch {
    return "row";
  }
}
function saveShelfSeat(seat: ShelfSeat) {
  try { storage.set(SHELF_SEAT_KEY, seat); } catch { /* the row is assumed next time */ }
}

/**
 * Moments on the shelf, refreshed every minute while Home is up.
 *
 * One cache entry per viewer, not one per live list: the live list arrives
 * after the feed (stages load on mount), and keying on it started a second,
 * empty request that hid the row and dropped it in late, pushing the first
 * post down. Live hosts only ask which faces may show as Live tiles, so a new
 * list refetches in place while the row stays up. The single entry is also
 * what the saved startup cache holds, so a launch paints the shelf with the
 * feed from the first frame.
 */
function useStoryShelf(me: string, liveHosts: string, canSeeMature: boolean, enabled: boolean) {
  const hostsRef = useRef(liveHosts);
  hostsRef.current = liveHosts;
  const query = useQuery<ShelfData>({
    queryKey: ["story-shelf", me, canSeeMature],
    queryFn: async () => {
      const askedHosts = hostsRef.current;
      return { ...(await getStoryShelf(!!me, askedHosts)), askedHosts };
    },
    enabled,
    // Signing in or a mature-content switch changes the key: keep the row up
    // while the new shelf loads, minus a "Your day" that was someone else's.
    placeholderData: (previous, previousQuery) =>
      !previous || previousQuery?.queryKey[1] === me ? previous : { ...previous, shelf: previous.shelf.filter((entry) => !entry.own) },
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  const { data, isFetching, isPlaceholderData, refetch } = query;
  useEffect(() => {
    if (enabled && data && !isFetching && !isPlaceholderData && (data.askedHosts ?? "") !== liveHosts) void refetch?.();
  }, [enabled, data, isFetching, isPlaceholderData, liveHosts, refetch]);
  return query;
}

/** Everything the shelf reads, shared by the row and its early start on Home. */
function useShelfState() {
  const user = useUser();
  const me = (user?.walletAddress || user?.address || "").toLowerCase();
  const { items: live, open: openLive, loading: liveLoading } = useLiveNowItems(undefined, true);
  const canSeeMature = useHomeMatureAllowed();
  const rooms = useGameLobbies();
  const { hidden } = useActivityShelfPreferences();
  const roomsLoading = useGameLobbiesLoading();
  const { rows: extras, loading: extrasLoading } = useExtraActivity(me, !hidden);
  const { jackpot, openJackpot, loading: jackpotLoading } = useShelfJackpot(!hidden);
  const { tv, openTv, loading: tvLoading } = useShelfTv(!hidden);
  const liveHosts = [...new Set(live.map(item => (item.wallet || "").toLowerCase()).filter(Boolean).concat(rooms.map(room => room.hostAddress.toLowerCase()), extras.map(row => row.wallet.toLowerCase())))].slice(0, 100).sort().join(",");
  const { storiesEnabled, storiesSettingLoading } = useStoriesEnabled();
  const shelfEnabled = storiesEnabled || !!liveHosts;
  const { data, isPending, isFetching, isError } = useStoryShelf(me, liveHosts, canSeeMature, shelfEnabled);
  // Still waiting on the setting or the first shelf (a cold start, or the saved
  // copy still being restored): the row cannot know its final shape yet.
  const waiting = storiesSettingLoading || (shelfEnabled && isPending && !data);
  // The shelf checks the hosts of everything else once they are all in, so
  // the row is complete when that check is back.
  const vetting = !!data && !isError && (data.askedHosts ?? "") !== liveHosts;
  const ready = !waiting && !isFetching && !vetting && !liveLoading && !roomsLoading && !extrasLoading && !jackpotLoading && !tvLoading;
  const now: ActivityRow = { live, rooms, extras, jackpot, tv, storiesEnabled, data };
  return { user, me, now, ready, openJackpot, openTv, openLive, canSeeMature };
}

/**
 * The shelf sits in the feed's first row, which only exists once the feed has
 * its first page, so on its own it started loading after the feed had already
 * painted. Home mounts this at once, so Moments load alongside the first feed
 * page and are ready when the row is drawn.
 */
export function StoryShelfWarm() {
  useShelfState();
  return null;
}


/** More than six things up: the row drops to faces only (rings still show the kind). */
const AvatarsOnly = React.createContext(false);

function StoryShelf() {
  const { hidden, dismissed } = useActivityShelfPreferences();
  return hidden ? <StoryCreateBar /> : <VisibleStoryShelf dismissed={dismissed} />;
}

const EMPTY_ROW: ActivityRow = { live: [], rooms: [], extras: [], jackpot: null, tv: null, storiesEnabled: false };

const liveKey = (item: LiveNowItem) => `${item.kind}:${item.id}`;

function VisibleStoryShelf({ dismissed }: { dismissed: string[] }) {
  const { view } = useActivityShelfPreferences();
  const { t, i18n } = useTranslation();
  const { ink } = usePillColors();
  const { requireAuth } = useAuthActions();
  const { user, me, now, ready, openJackpot, openTv, openLive, canSeeMature } = useShelfState();
  const owner = rowOwner(me, canSeeMature);
  const saved = useMemo(() => savedActivityRow(owner), [owner]);
  const facesReady = useFacesReady(now, ready);
  const row = useSteadyRow(now, ready && facesReady, owner, saved);
  const holding = !row;
  const { live, rooms, extras: rows, jackpot: jackpotUp, tv: tvUp, storiesEnabled, data } = row ?? EMPTY_ROW;
  // A row from last time can't carry its links, so a tap uses today's.
  const extras = rows.map(one => typeof one.open === "function" ? one : { ...one, open: () => {
    const same = now.extras.find(({ kind, id }) => kind === one.kind && id === one.id);
    if (same) same.open(); else if (one.path) void Linking.openURL("https://riftn.com" + one.path).catch(() => {});
  } });
  const heldSeat = useRef<ShelfSeat>(readShelfSeat());
  const lobbies = rooms.filter(room => !dismissed.includes("lobby:" + room.code) && data?.liveHosts?.includes(room.hostAddress.toLowerCase()));
  const more = extras.filter(row => data?.liveHosts?.includes(row.wallet.toLowerCase()) && !dismissed.includes(row.kind + ":" + row.id) && !live.some(item => item.id === row.id));
  const jackpot = jackpotUp && !dismissed.includes(JACKPOT_KEY) ? jackpotUp : null;
  const tv = tvUp && !dismissed.includes(tvKey(tvUp.id)) ? tvUp : null;
  const { select, join, details } = useLobbyDetails(lobbies);
  const eligibleLive = live.filter(item => !dismissed.includes(liveKey(item)) && data?.liveHosts?.includes((item.wallet || "").toLowerCase()))
    .sort(byLatest(Date.now()));
  const { pending } = useSnapshot(storiesState);
  const [menu, setMenu] = useState<{ target?: ActivityTarget } | null>();
  const closeMenu = useCallback(() => setMenu(null), []);
  const createIndex = useCreateBackground();
  const openBarMenu = () => setMenu({});
  const menuElement = (compact: boolean) => menu !== undefined && <ActivityShelfMenu compact={compact} target={menu?.target} visible={!!menu} onClose={closeMenu} />;

  const viewed = useViewedActivity();
  const storiesSeen = (entry: ShelfEntry) => entry.items.every(item => item.viewed || viewed.has("story:" + item.id));
  // Opened straight from the menu, past the viewer.
  const viewing = (key: string, open: () => void) => () => { markActivityViewed([key]); open(); };

  const shelf = useMemo(() => data?.shelf ?? [], [data]);
  const watchable = useMemo(
    () => shelf.map((e) => ({ ...e, items: playable(e.items).filter(item => !dismissed.includes(`story:${item.id}`) && (canSeeMature || !item.isMature)) })).filter((e) => e.items.length > 0),
    [shelf, canSeeMature, dismissed],
  );
  const own = shelf.find((e) => e.own) ?? null;
  const ownWatchable = watchable.find((e) => e.own) ?? null;
  const others = watchable.filter((e) => !e.own);

  const openEntry = useCallback(
    (entry: ShelfEntry) => {
      const index = watchable.findIndex((e) => e.author.address === entry.author.address);
      if (index >= 0) openStoryViewer(watchable, index);
    },
    [watchable],
  );
  const add = useCallback(() => requireAuth(() => openStoryCreator()), [requireAuth]);
  const openStoryMenu = (entry: ShelfEntry) => setMenu({ target: {
    kind: "story", ids: entry.items.map(item => `story:${item.id}`),
    open: () => openEntry(entry), add: entry.own ? add : undefined, creator: entry.own ? undefined : entry.author.address,
  } });

  const hidden = (!storiesEnabled || (!me && others.length === 0)) && eligibleLive.length === 0 && lobbies.length === 0 && more.length === 0 && !jackpot && !tv;
  // Signed in and nobody has a Moment up (yours included): the ask bar takes
  // the row's place instead of a lone "Your day" tile.
  const hasOwnMoment = !!own?.items.some(item => !dismissed.includes(`story:${item.id}`));
  const bare = storiesEnabled && !!me && !pending && !hasOwnMoment && others.length === 0 && eligibleLive.length === 0 && lobbies.length === 0 && more.length === 0 && !jackpot && !tv;
  const seat: ShelfSeat = hidden ? "none" : bare ? "ask" : "row";
  // Until every list is in, keep the shape already on screen (or Home's last
  // one): row of loading tiles, ask bar, or nothing, so the feed never moves.
  if (!holding) heldSeat.current = seat;
  const lastSeat = heldSeat.current;
  useEffect(() => {
    if (!holding) saveShelfSeat(seat);
  }, [holding, seat]);
  // The next launch starts from this row, or from empty seats that match it.
  const look = useRef<RowLook | null>(null);
  const complete = ready && !!row;
  const keep = useRef<ActivityRow | null>(null);
  keep.current = complete && row ? { ...row, live: eligibleLive, rooms: lobbies, extras: more.slice(0, 40) } : null;
  const contents = [complete, owner, seat, storiesEnabled, data?.shelf.length, jackpot?.phase, tv?.id, ...eligibleLive.map(liveKey), ...lobbies.map(room => room.code), ...more.map(one => one.id)].join();
  useEffect(() => {
    if (!complete) return;
    const id = setTimeout(() => {
      if (keep.current) saveActivityRow(owner, keep.current);
      if (look.current) rememberRowLook(look.current);
    }, 1000);
    return () => clearTimeout(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `contents` changes when anything in the row does
  }, [contents]);
  if (holding ? lastSeat === "none" || (lastSeat === "ask" && !me) : hidden) return null;
  if (holding ? lastSeat === "ask" : bare) return <StoryCreateBar />;

  // While you are on air your tile is your live, like everybody else sees it;
  // your Moments stay behind it in the viewer.
  const onAir = !!me && eligibleLive.some(item => (item.wallet || "").toLowerCase() === me);
  const showMe = !!(storiesEnabled && me && (pending || (ownWatchable && !onAir)));
  // On air first, then the rest newest first (owner 2026-12-22).
  // One tile per person (owner rule): a live or stage first, then a game
  // lobby, then Moments, then the newest other activity. Your own tile counts
  // as you, so none of your other activity repeats beside it.
  const seen = new Set<string>(showMe && me ? [me] : []);
  const firstFor = (wallet?: string | null) => {
    const key = (wallet || "").toLowerCase();
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  };
  const liveOne = eligibleLive.filter(item => firstFor(item.wallet));
  const lobbyOne = lobbies.filter(room => firstFor(room.hostAddress));
  const shownOthers = (storiesEnabled ? others : []).filter(entry => firstFor(entry.author.address));
  const moreOne = more.filter(row => firstFor(row.wallet));
  const rest = [
    ...shownOthers.map(entry => ({ at: entry.latestAt, wallet: entry.author.address, entry, row: null })),
    ...moreOne.map(row => ({ at: row.at, wallet: row.wallet, entry: null, row })),
  ].sort(byLatest(Date.now()));
  // Replays close the row, with live TV just before them (owner 2026-12-24).
  const isReplay = ({ row }: (typeof rest)[number]) => row?.kind === "replay";
  const beforeTv = rest.filter(one => !isReplay(one));
  const replays = rest.filter(isReplay);
  const upCount = (showMe ? 1 : 0) + liveOne.length + lobbyOne.length + (jackpot ? 1 : 0) + (tv ? 1 : 0) + shownOthers.length + moreOne.length;
  const single = upCount === 1;
  // Every tile plays in the Moments viewer (owner 2026-12-21): one page per
  // thing, one person after another in row order, and a button to go further.
  // Pages opened from it go on top, so Back shows the viewer again.
  const onNow = t("stories.play.liveNow", { defaultValue: "Live now" });
  const livePlay = (item: LiveNowItem): ActivityPlay => item.kind === "stage" ? {
    kind: "stage", hideIds: [liveKey(item)], title: item.title,
    detail: item.count ? t("stories.spot.listening", { n: item.count, defaultValue: "{{n}} listening" }) : null, when: elapsed(item.at) || onNow,
    show: { type: "stage", spaceId: item.id }, share: "/stages/" + item.id,
    main: { label: t("stories.play.joinStage", { defaultValue: "Join stage" }), icon: "mic", run: () => { closeStoryViewer(); openLive(item); } },
  } : {
    kind: "stream", hideIds: [liveKey(item)], title: item.title,
    detail: item.count ? t("stories.spot.watching", { n: item.count, defaultValue: "{{n}} watching" }) : null, when: elapsed(item.at) || onNow,
    share: item.tokenId ? "/app/post/" + item.tokenId : undefined,
    live: item.playbackUrl ? { streamId: item.id, urls: [item.playbackUrl], tokenId: Number(item.tokenId) || undefined } : undefined,
    heart: Number(item.tokenId) ? String(item.tokenId) : undefined,
    main: { label: t("stories.play.joinLive", { defaultValue: "Join live" }), icon: "play", run: () => openLive(item) },
  };
  const extraPlay = (row: Extra): ActivityPlay => {
    const go = (label: string, icon: "play" | "go" = "go", run: () => void = row.open) => ({ label, icon, run });
    const toPost = t("stories.play.goToPost", { defaultValue: "Go to post" });
    const base = { kind: row.kind, hideIds: [row.kind + ":" + row.id], title: row.title, detail: detailOf(row), share: row.path,
      when: row.kind === "event" || row.kind.startsWith("scheduled") ? t("stories.activity.inTime", { time: timeLeft(row.at, Date.now()), defaultValue: "in {{time}}" }) : elapsed(row.at) };
    switch (row.kind) {
      case "replay": return { ...base, heart: row.tokenId ?? undefined,
        show: row.replayUrl ? { type: "replay", url: row.replayUrl, views: row.views } : undefined,
        main: go(t("stories.play.watchReplay", { defaultValue: "Watch replay" }), "play") };
      case "mint": return { ...base,
        show: { type: "mint", postId: row.id, price: row.price, chain: row.chain },
        main: go(row.price ? t("stories.play.collectPrice", { price: row.price, defaultValue: "Collect · {{price}}" }) : t("stories.play.collect", { defaultValue: "Collect" })),
        second: row.openPost ? go(toPost, "go", row.openPost) : undefined };
      case "event": return { ...base,
        show: { type: "event", eventId: row.id, at: row.at, place: row.place, going: row.going },
        toggle: row.rsvpOpen ? { type: "rsvp", eventId: row.id } : undefined,
        main: go(t("stories.play.goToEvent", { defaultValue: "Go to event" })) };
      case "scheduledStage": return { ...base,
        show: { type: "countdown", at: row.at, spaceId: row.id },
        toggle: { type: "stageReminder", spaceId: row.id },
        main: go(t("stories.play.openStage", { defaultValue: "Open stage" }), "go", () => { closeStoryViewer(); row.open(); }) };
      case "scheduledLive": return { ...base,
        show: { type: "countdown", at: row.at },
        toggle: { type: "notifyLive", creator: row.wallet, name: row.name },
        main: go(toPost) };
      default: return { ...base, heart: row.tokenId ?? undefined,
        show: { type: "post", text: row.text, video: row.video, views: row.views },
        main: go(toPost) };
    }
  };
  const authorOf = (address: string, name: string | null | undefined, avatar: string | null | undefined, username?: string | null): StoryAuthor =>
    ({ address: address.toLowerCase(), username: username ?? null, displayName: name ?? null, avatarImageUrl: avatar ?? null });
  // The jackpot is Riftn's own: it has a tile of its own, never a person's.
  const jackpotKey = jackpot?.phase === "won" ? JACKPOT_KEY + ":won" : JACKPOT_KEY;
  const amount = jackpot ? jackpot.prize.toLocaleString(i18n?.language || "en") : "";
  const jackpotPrize = `${amount} ${tokenLabel()}`;
  const jackpotEntry = (): ShelfEntry => {
    const author = authorOf(RIFTN_ACCOUNT, t("jackpotPage.title", { defaultValue: "Christmas Jackpot" }), null);
    return { author, own: false, following: false, seen: false, latestAt: null, items: [activityItem(author, jackpotKey, null, null, {
      kind: "jackpot", hideIds: [JACKPOT_KEY], detail: jackpotPrize, when: t("jackpotPage.eyebrow", { defaultValue: "One night. One winner." }), show: { type: "jackpot" }, house: { face: JACKPOT_FACE }, share: JACKPOT_PATH,
      main: { label: t("stories.play.seeJackpot", { defaultValue: "See the jackpot" }), icon: "go", run: openJackpot },
    })] };
  };
  // The TV channel most people are watching, with the number it shows itself.
  const tvId = tv ? tvKey(tv.id) : "";
  const tvLine = tv?.watching ? t("stories.spot.watching", { n: formatCount(tv.watching), defaultValue: "{{n}} watching" }) : onNow;
  const tvEntry = (channel: NonNullable<typeof tv>): ShelfEntry => {
    const author: StoryAuthor = { address: tvId, username: null, displayName: channel.name, avatarImageUrl: null };
    return { author, own: false, following: false, seen: false, latestAt: null, items: [activityItem(author, tvId, null, TV_SCENE, {
      kind: "tv", hideIds: [tvId], title: channel.name, detail: tvLine, when: onNow, show: { type: "tv", url: channel.streamUrl }, house: { face: TV_FACE }, share: tvPath(channel.id),
      main: { label: t("stories.activity.watch", { defaultValue: "Watch" }), icon: "play", run: openTv },
    })] };
  };
  const people = new Map<string, { author: StoryAuthor; stories: StoryItem[]; activity: StoryItem[]; base?: ShelfEntry }>();
  const person = (author: StoryAuthor) => {
    const key = author.address.toLowerCase();
    if (!people.has(key)) people.set(key, { author, stories: [], activity: [] });
    return people.get(key)!;
  };
  if (storiesEnabled && me && ownWatchable) Object.assign(person(ownWatchable.author), { stories: ownWatchable.items, base: ownWatchable });
  for (const entry of storiesEnabled ? others : []) Object.assign(person(entry.author), { stories: entry.items, base: entry });
  for (const item of eligibleLive) {
    if (!item.wallet) continue;
    const author = authorOf(item.wallet, item.displayName || item.username, item.avatar, item.username);
    person(author).activity.push(activityItem(author, liveKey(item), null, item.cover, livePlay(item)));
  }
  for (const room of lobbies) {
    const author = authorOf(room.hostAddress, room.host.replace(/^@/, ""), room.hostAvatar);
    const place = roomPlace(room), enter = room.hqFloor ? t("hq.enter", "Enter HQ") : undefined;
    person(author).activity.push(activityItem(author, "lobby:" + room.code, null, null, {
      kind: "lobby", hideIds: ["lobby:" + room.code], title: room.hqFloor ? null : room.name || null, detail: room.players + "/" + room.max, when: onNow, share: place.path,
      show: { type: "lobby", game: place.name, players: room.players, max: room.max, cover: place.cover, enter,
        seat: () => { closeStoryViewer(); join(room); } },
      main: { label: enter ?? t("stories.play.joinGame", { defaultValue: "Join game" }), icon: "game", run: () => { closeStoryViewer(); select(room.code); } },
    }));
  }
  for (const row of more) {
    const author = authorOf(row.wallet, row.name, row.avatar);
    person(author).activity.push(activityItem(author, row.kind + ":" + row.id, row.at, row.cover, extraPlay(row)));
  }
  // Each person opens on what their tile shows, then the rest of what they have up.
  const leadOf = ({ wallet, row }: (typeof rest)[number]) => ({ address: wallet, lead: row ? row.kind + ":" + row.id : "moment" });
  const rowOrder = [
    ...(showMe && me ? [{ address: me, lead: "moment" }] : []),
    ...liveOne.map(item => ({ address: item.wallet, lead: liveKey(item) })),
    ...lobbyOne.map(room => ({ address: room.hostAddress, lead: "lobby:" + room.code })),
    ...(jackpot ? [{ address: JACKPOT_KEY, lead: jackpotKey }] : []),
    ...beforeTv.map(leadOf),
    ...(tv ? [{ address: tvId, lead: tvId }] : []),
    ...replays.map(leadOf),
  ];
  const playlist = rowOrder.flatMap(({ address, lead }) => {
    if (address === JACKPOT_KEY) return [jackpotEntry()];
    if (tv && address === tvId) return [tvEntry(tv)];
    const p = people.get(address.toLowerCase());
    return p ? [groupFor(p.author, p.stories, p.activity, p.base, lead)] : [];
  }).filter(entry => entry.items.length > 0);
  const openPlaylist = (address: string | null | undefined, fallback: () => void) => {
    const index = playlist.findIndex(entry => address === JACKPOT_KEY ? entry.items[0].activity?.kind === "jackpot"
      : entry.items[0].activity?.kind !== "jackpot" && entry.author.address === (address || "").toLowerCase());
    if (index < 0) return fallback();
    openStoryViewer(playlist, index);
  };
  const seats = expectedRowLook();
  // Faces only when busy, unless the row's menu fixed one look.
  const avatarsOnly = view === "faces" || (view === "auto" && (holding ? seats.faces : upCount > 6));
  if (!holding) look.current = { faces: avatarsOnly, count: upCount };
  const shelfFace = avatarsOnly ? { size: BUSY_FACE, radius: BUSY_FACE / 2 } : { size: FACE_SIZE, radius: FACE_RADIUS };

  const restTile = ({ entry, row }: (typeof rest)[number]) => entry ? (
    <PersonTile key={entry.author.address} entry={entry} seen={storiesSeen(entry)} single={single} onOpen={() => openPlaylist(entry.author.address, () => openEntry(entry))} onMenu={() => openStoryMenu(entry)} />
  ) : row && (
    <Pill key={row.kind + ":" + row.id} label={[row.name, activityLabel(row.kind, t), detailOf(row)].join(", ")} onPress={() => openPlaylist(row.wallet, viewing(row.kind + ":" + row.id, row.open))}
      onMenu={() => setMenu({ target: { kind: "activity", ids: [row.kind + ":" + row.id], creator: row.wallet, open: viewing(row.kind + ":" + row.id, row.open) } })}>
      <PillFace kind={row.kind} seen={viewed.has(row.kind + ":" + row.id)}>
        <Avatar uri={row.avatar ? getAvatarUrl(row.avatar, 96) ?? null : null} size={shelfFace.size} radius={shelfFace.radius} name={row.name} />
      </PillFace>
      <PillText kind={row.kind} name={<TileIdentity displayName={row.name && row.name.toLowerCase() !== row.wallet.toLowerCase() ? row.name : null} fallback={row.name} lookup={row.wallet} />} line={detailOf(row)} startsAt={countdownOf(row)} />
    </Pill>
  );

  return (
    <>
      <AvatarsOnly.Provider value={avatarsOnly}>
      <ShelfScroll single={single} createIndex={createIndex} showCreate={!!((storiesEnabled || holding) && me)} paused={holding || !!menu}>
        {showMe ? (
          <MeTile
            single={single}
            address={me}
            pending={pending as PendingMoment | null}
            avatar={user?.avatarImageUrl ? getAvatarUrl(user.avatarImageUrl, 96) ?? null : avatarOf(own?.author ?? { address: me, username: null, displayName: null, avatarImageUrl: null }, 96)}
            name={personHandle(own?.author) || personHandle(user) || t("stories.you", { defaultValue: "You" })}
            entry={ownWatchable}
            seen={!pending && !!ownWatchable && storiesSeen(ownWatchable)}
            processing={!!own?.items.some((i) => i.status === "processing")}
            onOpen={() => ownWatchable && openPlaylist(ownWatchable.author.address, () => openEntry(ownWatchable))}
            onMenu={ownWatchable && !pending ? () => openStoryMenu(ownWatchable) : openBarMenu}
            onAdd={add}
          />
        ) : null}
        {holding ? Array.from({ length: seats.count }, (_, index) => <LoadingPill key={`loading-${index}`} />) : null}
        {liveOne.map((item) => (
          <LiveTile key={liveKey(item)} item={item} seen={item.kind === "stage" && viewed.has(liveKey(item))} single={single} onOpen={() => openPlaylist(item.wallet, viewing(liveKey(item), () => openLive(item)))}
            onMenu={() => setMenu({ target: { kind: item.kind, ids: [liveKey(item)], creator: item.wallet, open: viewing(liveKey(item), () => openLive(item)) } })} />
        ))}
        {lobbyOne.map(room => (
          <Pill key={room.code} single={single} label={`${room.host}, ${roomPlace(room).name}, ${room.players}/${room.max}`}
            onPress={() => openPlaylist(room.hostAddress, viewing("lobby:" + room.code, () => select(room.code)))} onMenu={() => setMenu({ target: { kind: "activity", ids: ["lobby:" + room.code], creator: room.hostAddress, open: viewing("lobby:" + room.code, () => select(room.code)) } })}>
            <PillFace kind="lobby" seen={viewed.has("lobby:" + room.code)}>
              <Avatar uri={room.hostAvatar ? getAvatarUrl(room.hostAvatar, 96) ?? null : null} size={shelfFace.size} radius={shelfFace.radius} name={room.host} />
            </PillFace>
            <PillText kind="lobby" name={<TileIdentity fallback={room.host} lookup={room.hostAddress} />}
              line={`${room.players}/${room.max}`} />
          </Pill>
        ))}
        {jackpot ? (
          <Pill single={single} label={`${tagWord("jackpot", t)}, ${jackpotPrize}`} onPress={() => openPlaylist(JACKPOT_KEY, viewing(jackpotKey, openJackpot))}
            onMenu={() => setMenu({ target: { kind: "activity", ids: [JACKPOT_KEY], open: viewing(jackpotKey, openJackpot) } })}>
            <PillFace kind="jackpot" seen={viewed.has(jackpotKey)}>
              <Avatar uri={JACKPOT_FACE} size={shelfFace.size} radius={shelfFace.radius} name={tagWord("jackpot", t)} />
            </PillFace>
            <PillText kind="jackpot" name={<TileIdentity fallback={jackpot.winner ? personName(jackpot.winner) : jackpotPrize} />}
              startsAt={jackpot.phase === "open" ? jackpot.drawAt : undefined} line={jackpot.phase === "won" ? amount : t("events.now", { defaultValue: "Now" })} />
          </Pill>
        ) : null}
        {beforeTv.map(restTile)}
        {tv ? (
          <Pill single={single} label={`${tv.name}, ${tagWord("tv", t)}, ${tvLine}`} onPress={() => openPlaylist(tvId, viewing(tvId, openTv))}
            onMenu={() => setMenu({ target: { kind: "activity", ids: [tvId], open: viewing(tvId, openTv) } })}>
            <PillFace kind="tv" seen={viewed.has(tvId)}>
              <Avatar uri={TV_FACE} size={shelfFace.size} radius={shelfFace.radius} name={tagWord("tv", t)} />
            </PillFace>
            <PillText kind="tv" name={<TileIdentity fallback={tv.name} />} line={tvLine} />
          </Pill>
        ) : null}
        {replays.map(restTile)}
      </ShelfScroll>
      </AvatarsOnly.Provider>
      {details}
      {menuElement(avatarsOnly)}
    </>
  );
}

// Keep the same live and Moment children when only the Create artwork pauses.
function ShelfScroll({ single, createIndex, showCreate, paused, children }: React.PropsWithChildren<{
  single: boolean;
  createIndex: number;
  showCreate: boolean;
  paused: boolean;
}>) {
  const thinLine = useStoryFeedLineMode();
  const { theme, skin } = useAppTheme();
  const viewMode = useFeedViewMode("home");
  const immersive = theme === "immersive" && !skin;
  const busy = React.useContext(AvatarsOnly);
  const snow = useXmasPageSnow() && !busy;
  const [createInView, setCreateInView] = useState(true);
  const pagerRef = usePagerGestureRef();
  // Keep a swipe in the native scroll view even if the finger drifts below the shelf.
  const scrollGuard = useMemo(() => pagerRef
    ? Gesture.Native().shouldCancelWhenOutside(false).blocksExternalGesture(pagerRef)
    : null, [pagerRef]);
  // Reserve sideways drags before Android's native scroll view starts moving.
  const sectionGuard = useHorizontalSectionGuard(Platform.OS === "android" ? scrollGuard : null);

  const shelfScroll = (
    <ScrollView
      horizontal
      nestedScrollEnabled
      decelerationRate={Platform.OS === "android" ? 0.99 : "normal"}
      scrollEnabled={!single}
      onScrollBeginDrag={createIndex >= 0 ? () => setCreateInView(false) : undefined}
      onScrollEndDrag={createIndex >= 0 ? e => setCreateInView(e.nativeEvent.contentOffset.x < 22) : undefined}
      onMomentumScrollBegin={createIndex >= 0 ? () => setCreateInView(false) : undefined}
      onMomentumScrollEnd={createIndex >= 0 ? e => setCreateInView(e.nativeEvent.contentOffset.x < 22) : undefined}
      directionalLockEnabled
      bounces={false}
      overScrollMode="never"
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.row, single && styles.singleRow, snow && styles.snowRow]}
      style={[styles.wrap, busy && styles.busyWrap, thinLine && styles.thinLineGap, snow && styles.snowWrap,
        immersive && { marginTop: 6, marginBottom: IMMERSIVE_GAP_BELOW[viewMode] }]}
    >
      {showCreate ? <CreateTile index={createIndex} paused={paused || (!single && !createInView)} /> : null}
      {children}
    </ScrollView>
  );
  const shelf = scrollGuard ? <GestureDetector gesture={scrollGuard}>{shelfScroll}</GestureDetector> : shelfScroll;
  return sectionGuard ? (
    <GestureDetector gesture={sectionGuard}>
      <View collapsable={false}>{shelf}</View>
    </GestureDetector>
  ) : shelf;
}

/** Pill colours. Written as hsla so the System Light tone pass leaves them alone. */
function usePillColors() {
  const { isLight, skin, accent } = useAppTheme();
  return useMemo(() => {
    const acc = skin && accent ? `rgba(${accent[0]},${accent[1]},${accent[2]},0.65)` : null;
    return isLight
      ? { ink: "hsla(240,8%,7%,1)", sub: "hsla(240,8%,4%,0.56)", line: "hsla(240,8%,4%,0.08)", fill: "transparent", ring: "hsla(240,8%,7%,0.45)", wash: "hsla(240,5%,50%,0.2)" }
      : { ink: "hsla(0,0%,100%,1)", sub: "rgba(255,255,255,0.6)", line: skin ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.09)", fill: skin ? "rgba(255,255,255,0.05)" : "rgba(255,255,255,0.03)", ring: acc ?? "hsla(0,0%,100%,0.5)", wash: "rgba(127,127,135,0.25)" };
  }, [isLight, skin, accent]);
}

const PILL_H = 52;
const FACE_SIZE = 36;
const FACE_RADIUS = FACE_SIZE / 2;
/** Faces-only row: faces about 20% bigger, in the same row height. */
const BUSY_FACE = 44;
/** The face size for the row this tile sits in. */
function useFace() {
  const busy = React.useContext(AvatarsOnly);
  return busy ? { size: BUSY_FACE, radius: BUSY_FACE / 2 } : { size: FACE_SIZE, radius: FACE_RADIUS };
}
const FACE_INSET = (PILL_H - FACE_SIZE) / 2;
const PILL_RADIUS = FACE_RADIUS + FACE_INSET;

function CreateTile({ index, paused }: { index: number; paused: boolean }) {
  const { ink, line, fill } = usePillColors();
  return (
    <StoryCreateTile height={PILL_H} keyStyle={styles.createKey} index={index} paused={paused}>
      <View style={[styles.createKey, index >= 0 ? { borderColor: "rgba(255,255,255,0.12)" } : { borderColor: line, backgroundColor: fill }]}>
        <Icon name="Plus" size={18} color={index >= 0 ? "hsla(0,0%,100%,1)" : ink} strokeWidth={2} />
      </View>
    </StoryCreateTile>
  );
}

function Pill({ label, onPress, onMenu, children }: {
  label: string;
  onPress: () => void;
  onMenu: () => void;
  single?: boolean;
  children: React.ReactNode;
}) {
  const c = usePillColors();
  const { t } = useTranslation();
  const avatarsOnly = React.useContext(AvatarsOnly);
  const snow = useXmasPageSnow();
  return (
    <TouchableOpacity
      // The fill sits on an inner View: theme button material repaints a filled
      // pressable with its own corners, and these pills stay fully round.
      style={avatarsOnly ? styles.avatarButton : styles.pillPress}
      activeOpacity={0.85}
      onPress={onPress}
      onLongPress={onMenu}
      accessibilityActions={[{ name: "activityOptions", label: t("stories.activity.options", { defaultValue: "Activity options" }) }]}
      onAccessibilityAction={event => { if (event.nativeEvent.actionName === "activityOptions") onMenu(); }}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {avatarsOnly ? children : <View style={[styles.pill, { borderColor: c.line, backgroundColor: c.fill }]}>{children}</View>}
      {snow && !avatarsOnly ? <XmasSnowCap radius={PILL_RADIUS} /> : null}
    </TouchableOpacity>
  );
}

/** The face with its ring: none once viewed, green for Close Friends on full pills. */
function PillFace({ children, seen, closeFriends, kind }: { children: React.ReactNode; seen?: boolean; closeFriends?: boolean; kind?: ActivityKind }) {
  const c = usePillColors();
  const { isLight } = useAppTheme();
  // One even ring for every kind, in its tag's colour. Once viewed only the ring goes, the word tag stays.
  const busy = React.useContext(AvatarsOnly);
  const { tagsHidden } = useActivityShelfPreferences();
  const kindRing = kind ? tagFills[kind][isLight ? 2 : 0] : c.ring;
  const ring = seen ? "transparent" : closeFriends && !busy ? "#22c55e" : kindRing;
  const face = useFace();
  const ringed = (
    <View style={[styles.ring, busy && { width: face.size + 8, height: face.size + 8, borderRadius: face.radius + 4, borderWidth: 2 }, { borderColor: ring }]} pointerEvents="none">
      {children}
    </View>
  );
  return busy && kind && !tagsHidden ? <TaggedFace kind={kind}>{ringed}</TaggedFace> : ringed;
}

/** Time left until `at`. Ticks each second only in the last minute or two. */
function useTimeLeft(at?: string) {
  const [now, setNow] = useState(() => Date.now());
  const near = !!at && Date.parse(at) - now < 120_000;
  useEffect(() => {
    if (!at) return;
    const id = setInterval(() => setNow(Date.now()), near ? 1000 : 15_000);
    return () => clearInterval(id);
  }, [at, near]);
  return at ? timeLeft(at, now) : "";
}

/** Scheduled Stages, Lives and events count down; everything else says its detail. */
const countdownOf = (row: Extra) => (row.kind === "event" || row.kind.startsWith("scheduled") ? row.at : undefined);

/** Word tag colours: solid is on now or new, soft is later or over. */
function useTagColors(kind: ActivityKind) {
  const { isLight } = useAppTheme();
  const at = isLight ? 2 : 0;
  return isSoftTag(kind)
    ? { fill: softFills[kind as keyof typeof softFills][isLight ? 1 : 0], ink: colors[kind][isLight ? 1 : 0] }
    : { fill: tagFills[kind][at], ink: tagFills[kind][at + 1] };
}
/** The kind's fill at 26% over near-black, or 14% over white. */
const softFills = {
  scheduledStage: ["hsl(262,50%,18%)", "hsl(263,70%,93%)"], scheduledLive: ["hsl(350,58%,16%)", "hsl(351,68%,93%)"],
  event: ["hsl(28,63%,18%)", "hsl(24,60%,92%)"], replay: ["hsl(223,4%,25%)", "hsl(220,6%,91%)"],
};

function PillText({ name, line, kind, busy, startsAt }: { name: React.ReactNode; line?: string; kind: ActivityKind; busy?: boolean; startsAt?: string }) {
  const c = usePillColors();
  const { t } = useTranslation();
  const tag = useTagColors(kind);
  const avatarsOnly = React.useContext(AvatarsOnly);
  const left = useTimeLeft(avatarsOnly ? undefined : startsAt);
  if (avatarsOnly) return null;
  const detail = left ? t("stories.activity.inTime", { time: left, defaultValue: "in {{time}}" }) : line;
  return (
    <View style={styles.text} pointerEvents="none">
      <View style={styles.nameRow}>
        {name}
      </View>
      <View style={styles.lineRow}>
        {!busy && (
          <View style={[styles.tag, { backgroundColor: tag.fill }]}>
            <Text style={[styles.tagText, { color: tag.ink }]} numberOfLines={1}>{tagWord(kind, t)}</Text>
          </View>
        )}
        {detail ? <Text style={[styles.line, { color: c.sub }]} numberOfLines={1}>{detail}</Text> : null}
      </View>
    </View>
  );
}

/** Tag widths by word, so a face is cut to the right size from its first frame. */
const tagWidths = new Map<string, number>();
const TAG_GAP = 2;
/** The tile's square with a rounded slot for the tag taken out of its bottom edge. */
function tagCutout(tagWidth: number) {
  const r = 7.5 + TAG_GAP;
  const top = PILL_H - 15 - TAG_GAP;
  const left = (PILL_H - tagWidth) / 2 - TAG_GAP;
  const right = PILL_H - left;
  return `M0 0H${PILL_H}V${PILL_H}H0ZM${left + r} ${top}H${right - r}A${r} ${r} 0 0 1 ${right - r} ${top + 2 * r}H${left + r}A${r} ${r} 0 0 1 ${left + r} ${top}Z`;
}

/** Faces only: the same word on the face, scheduled or not. The face and its
    ring are cut out around the tag, so the theme shows between them. */
function TaggedFace({ kind, children }: { kind: ActivityKind; children: React.ReactElement }) {
  const { t } = useTranslation();
  const tag = useTagColors(kind);
  const word = tagWord(kind, t);
  const [, redraw] = useState(0);
  const width = tagWidths.get(word) ?? 10 + word.length * 6;
  return (
    <View style={styles.tagged} pointerEvents="none">
      <MaskedView style={styles.tagged} maskElement={<Svg width={PILL_H} height={PILL_H}><Path d={tagCutout(width)} fill="#000" fillRule="evenodd" /></Svg>}>
        {children}
      </MaskedView>
      <View style={styles.faceTagSeat}>
        <View
          style={[styles.tag, { backgroundColor: tag.fill }]}
          onLayout={event => {
            const measured = event.nativeEvent.layout.width;
            if (Math.abs((tagWidths.get(word) ?? 0) - measured) < 0.5) return;
            tagWidths.set(word, measured);
            redraw(n => n + 1);
          }}
        >
          <Text style={[styles.tagText, { color: tag.ink }]} numberOfLines={1}>{word}</Text>
        </View>
      </View>
    </View>
  );
}

function LoadingPill() {
  const c = usePillColors();
  if (React.useContext(AvatarsOnly)) return <View style={styles.avatarButton}><View style={[styles.loadingFace, styles.loadingBusyFace, { backgroundColor: c.wash }]} /></View>;
  return (
    <View style={[styles.pill, styles.loadingPill, { borderColor: c.line }]}>
      <View style={[styles.loadingFace, { backgroundColor: c.wash }]} />
      <View style={styles.loadingBars}>
        <View style={[styles.loadingBar, { backgroundColor: c.wash }]} />
        <View style={[styles.loadingBar, styles.loadingBarShort, { backgroundColor: c.wash }]} />
      </View>
    </View>
  );
}

function MeTile({
  address,
  pending,
  avatar,
  name,
  entry,
  seen,
  processing,
  single,
  onOpen,
  onAdd,
  onMenu,
}: {
  single: boolean;
  address: string;
  pending: PendingMoment | null;
  avatar: string | null;
  name: string;
  entry: ShelfEntry | null;
  seen: boolean;
  processing: boolean;
  onOpen: () => void;
  onAdd: () => void;
  onMenu: () => void;
}) {
  const { t } = useTranslation();
  const c = usePillColors();
  const failed = pending?.state === "failed";
  const avatarsOnly = React.useContext(AvatarsOnly);
  const face = useFace();
  const line = failed
    ? t("stories.tapRetry", { defaultValue: "Tap to retry" })
    : pending || processing
      ? t("stories.posting", { defaultValue: "Posting…" })
      : "";
  return (
    <Pill
      single={single}
      label={failed ? line : name}
      onPress={failed ? () => pending?.retry?.() : entry ? onOpen : onAdd}
      onMenu={onMenu}
    >
      <PillFace kind="moment" seen={seen}>
        {failed && !avatarsOnly
          ? <View style={[styles.retry, { backgroundColor: c.wash }]}><Icon name="RotateCcw" size={16} color={c.ink} /></View>
          : <Avatar uri={avatar} size={face.size} radius={face.radius} name={name} />}
      </PillFace>
      <PillText kind="moment" busy={!!line} name={<TileIdentity displayName={name} fallback={name} lookup={address} />} line={line || elapsed(entry?.latestAt)} />
      {pending && !failed && !avatarsOnly ? (
        <View style={[styles.progressTrack, { backgroundColor: c.wash }]} pointerEvents="none">
          <View style={[styles.progressFill, { backgroundColor: c.ink, width: `${pending.state === "processing" ? 100 : Math.max(6, Math.round(pending.progress * 100))}%` }]} />
        </View>
      ) : null}
    </Pill>
  );
}

function LiveTile({ item, seen, single, onOpen, onMenu }: { item: LiveNowItem; seen: boolean; single: boolean; onOpen: () => void; onMenu: () => void }) {
  const { t } = useTranslation();
  const face = useFace();
  const liveLabel = t("stages.live");
  const line = item.kind === "stage"
    ? [item.count ? t("stories.play.going", { n: item.count, defaultValue: "{{n}} going" }) : ""]
    : [
        item.count ? t("stories.spot.watching", { n: item.count, defaultValue: "{{n}} watching" }) : "",
        item.views != null ? t("stories.spot.views", { count: item.views, n: formatCount(item.views) }) : "",
      ];
  return (
    <Pill
      single={single}
      label={`${item.title}, ${liveLabel}`}
      onPress={onOpen}
      onMenu={onMenu}
    >
      <PillFace kind={item.kind} seen={seen}>
        <LiveFace item={item} size={face.size} radius={face.radius} live={false} />
      </PillFace>
      <PillText kind={item.kind}
        name={<TileIdentity displayName={item.displayName} fallback={item.username || item.title} lookup={item.badge == null ? item.wallet : undefined} badge={item.badge} />}
        line={line.find(Boolean) || undefined}
      />
    </Pill>
  );
}

/**
 * One person's badge: the row's own art when it carried one, else looked up by
 * wallet, so no kind of activity draws a name without its badge.
 */
function useTileBadge(lookup?: string, badge?: number) {
  const account = useBadgeAccount(badge == null ? lookup : undefined);
  const artwork = badge ?? (account && !account.hideBadgeAndBalance ? getBadgeUrlFor(account) : undefined);
  return { account, artwork };
}

function TileIdentity({ displayName, fallback, lookup, badge }: {
  displayName?: string | null;
  fallback: string;
  lookup?: string;
  badge?: number;
}) {
  const { account, artwork } = useTileBadge(lookup, badge);
  const c = usePillColors();
  return (
    <>
      <Text style={[styles.name, { color: c.ink }]} numberOfLines={1}>
        {displayName?.trim() || account?.displayName?.trim() || fallback}
      </Text>
      {artwork != null && <Image source={artwork} style={styles.identityBadge} contentFit="contain" />}
    </>
  );
}

function PersonTile({ entry, seen, single, onOpen, onMenu }: { entry: ShelfEntry; seen: boolean; single: boolean; onOpen: () => void; onMenu: () => void }) {
  const name = personHandle(entry.author) || nameOf(entry.author);
  const face = useFace();
  return (
    <Pill single={single} label={name} onPress={onOpen} onMenu={onMenu}>
      <PillFace kind="moment" seen={seen} closeFriends={!!entry.closeFriends && !entry.own}>
        <Avatar uri={avatarOf(entry.author, 96)} size={face.size} radius={face.radius} name={name} />
      </PillFace>
      <PillText kind="moment" line={elapsed(entry.latestAt)} name={<TileIdentity displayName={name} fallback={name} lookup={entry.author.address} />} />
    </Pill>
  );
}

// Immersive keeps 14pt above the row and 14pt below it. A post card starts with
// 20pt of its own space, a list row with 4pt and a grid row with none.
const IMMERSIVE_GAP_BELOW: Record<FeedViewMode, number> = { posts: -8, list: 8, grid: 12 };

const styles = StyleSheet.create({
  wrap: { marginTop: 6, marginBottom: 8, flexGrow: 0 },
  thinLineGap: { marginBottom: 0 },
  createKey: { width: PILL_H, height: PILL_H, borderRadius: PILL_RADIUS, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  row: { flexGrow: 1, gap: 6, paddingVertical: 2, alignItems: "center" },
  // The row scrolls sideways, so it clips: leave the snow on the pills its room,
  // clear of the lights under the tabs.
  snowWrap: { marginTop: 4 },
  snowRow: { paddingTop: 10 },
  singleRow: { width: "100%" },
  avatarButton: { width: 52, height: PILL_H, alignItems: "center", justifyContent: "center" },
  // Bigger faces fill the row, so the space above and below is set evenly here.
  busyWrap: { marginTop: 9, marginBottom: 9 },
  pillPress: { flexGrow: 0, width: 176, height: PILL_H, borderRadius: PILL_RADIUS },
  pill: {
    flexGrow: 0,
    width: 176,
    minWidth: 0,
    height: PILL_H,
    borderRadius: PILL_RADIUS,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: FACE_INSET - 3.5 - 1,
    overflow: "hidden",
  },
  ring: { width: FACE_SIZE + 7, height: FACE_SIZE + 7, borderRadius: FACE_RADIUS + 3.5, borderWidth: 1.5, padding: 2, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, minWidth: 0, gap: 3 },
  lineRow: { flexDirection: "row", alignItems: "center", gap: 5, minWidth: 0 },
  tag: { flexShrink: 0, height: 15, paddingHorizontal: 5, borderRadius: 7.5, justifyContent: "center" },
  tagText: { fontSize: 10, lineHeight: 13, fontWeight: "800", includeFontPadding: false },
  // Inside the row's height, so the scroll view never clips it.
  faceTagSeat: { position: "absolute", left: -6, right: -6, bottom: 0, alignItems: "center" },
  tagged: { width: PILL_H, height: PILL_H, alignItems: "center", justifyContent: "center" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 5, minWidth: 0 },
  name: { flexShrink: 1, fontSize: 13.5, fontWeight: "700" },
  line: { flexShrink: 1, fontSize: 11.5, fontWeight: "500" },
  identityBadge: { width: 14, height: 14, transform: [{ translateY: -0.5 }] },
  loadingPill: { flexGrow: 0 },
  loadingFace: { width: FACE_SIZE, height: FACE_SIZE, borderRadius: FACE_RADIUS, marginLeft: 2 },
  loadingBusyFace: { width: BUSY_FACE, height: BUSY_FACE, borderRadius: BUSY_FACE / 2, marginLeft: 0 },
  loadingBars: { gap: 6 },
  loadingBar: { width: 64, height: 8, borderRadius: 4 },
  loadingBarShort: { width: 44 },
  progressTrack: { position: "absolute", left: 8, right: 8, bottom: 4, height: 2, borderRadius: 2, overflow: "hidden" },
  progressFill: { height: 2 },
  retry: { width: FACE_SIZE, height: FACE_SIZE, borderRadius: FACE_RADIUS, alignItems: "center", justifyContent: "center" },
});

export default React.memo(StoryShelf);
