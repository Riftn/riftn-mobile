/**
 * ArcadeScreen
 * ============
 * The front door to every game playable in the app: the street riftn.com/arcade
 * walks along, or the same games as a plain list. The list is also what a phone
 * without 3D or without a connection gets. It reads `config/arcade-games`; the
 * cards use the same approved branding or game captures as the web cards.
 */
import React, { useCallback } from "react";
import { View, Text, TextInput, StyleSheet, Pressable, ScrollView, Linking, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Avatar from "../components/common/Avatar";
import Icon from "../components/ui/Icon";
import PrimaryButton from "../components/ui/PrimaryButton";
import ScreenHeader from "../components/ScreenHeader";
import ArcadeStreet from "../components/Arcade/ArcadeStreet";
import ArcadeFilterSheet, { badgeUser, Ways, type ArcadeMaker } from "../components/Arcade/ArcadeFilterSheet";
import NameBadge from "../components/common/NameBadge";
import StreetWait from "../components/Arcade/StreetWait";
import OriginalsLogo, { ORIGINALS_NAME, OriginalsLine } from "../components/games/OriginalsLogo";
import { SquareWorld } from "../components/Stages/SquareDoor";
import BuilderSpaceSheet from "../components/DM/BuilderSpaceSheet";
import { PageEmpty, PageSection, SceneGlass } from "../components/page/PageKit";
import { ScreenNames } from "../navigation/ScreenNames";
import { ARCADE_GAMES, type ArcadeGame } from "../config/arcade-games";
import { ANY, factsOf, findGames, GENRES, originalsFirst, type Look } from "../config/arcade-finder";
import { COCHRANIZ3R, groupArcadeGames } from "../config/arcade-creators";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import { useUser } from "../context/AuthContext";
import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from "../hooks/useSearchFieldMaterial";
import { useKidsModeLock } from "../hooks/useKidsModeLock";
import { useSquareNow } from "../hooks/useSquareNow";
import { formatCount } from "../libs/format-count";
import { getAvatarUrl } from "../libs/misc";
import { getAccountSummaries, getAccountSummariesByUsernames } from "../services/user.service";
import { fetchArcadeBuilds } from "../services/builder-arcade.service";
import { ArcadePricing } from './ArcadePricing';
import { getArcadeListings, setArcadeListing, type ArcadeListingState } from "../services/games.service";
import { toastError } from "../libs/toast";
import { WEBSITE_LINK } from "../config/links";
import { colors } from "../theme/colors";
import { useMetaGrey } from "../theme/metaGrey";
import { useSceneText } from "../theme/sceneText";
import { useAppTheme } from '../context/ThemeContext';
import { useRouteBusy } from '../context/RouteBusyContext';

type CardGame = Pick<ArcadeGame, "slug" | "title" | "description" | "action" | "art" | "artAlt">
  & Partial<Pick<ArcadeGame, "artTitled" | "brand" | "creator">>;

const GameCard = ({
  game,
  now,
  soon,
  onPress,
  onManual,
  manualLabel,
  onPlayOnline,
  playOnlineLabel,
  onSlow,
  slowLabel,
  onPick,
  pickLabel,
}: {
  game: CardGame;
  /** One live line under the title, for a place with people in it. */
  now?: string;
  /** Not open yet: the button says so and nothing can be pressed. */
  soon?: boolean;
  onPress?: (slug: string) => void;
  /** Opens the game on its own manual. */
  onManual?: () => void;
  manualLabel?: string;
  onPlayOnline?: () => void;
  playOnlineLabel?: string;
  /** Correspondence play of the same game: days per move against a friend. */
  onSlow?: () => void;
  slowLabel?: string;
  /** Pick-your-move chess against the computer. */
  onPick?: () => void;
  pickLabel?: string;
}) => {
  const { theme } = useAppTheme();
  const glass = theme === 'glass';
  return (
  <PageSection flush style={styles.shelfCard}>
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={soon ? `${game.title}, ${game.action}` : game.title}
    disabled={soon}
    onPress={() => onPress?.(game.slug)}
    style={({ pressed }) => [styles.fill, glass && { padding: 10 }, pressed && styles.cardPressed]}
  >
    <View style={[styles.artWrap, glass && { borderRadius: 18, overflow: 'hidden', backgroundColor: 'rgba(0,16,23,.3)' }]}>
      <Image
        source={game.brand ?? { uri: game.art }}
        accessibilityLabel={game.brand ? game.title : game.artAlt}
        style={StyleSheet.absoluteFill}
        contentFit={game.brand ? "contain" : "cover"}
        // The capture is served with a year of `immutable` (dehubweb's
        // public/_headers), so it is worth holding on disk between sessions.
        cachePolicy="memory-disk"
        transition={200}
      />
      {/* Keeps the title legible over whatever the capture happens to be. */}
      {!game.brand && !game.artTitled && <>
        <View style={styles.artScrim} pointerEvents="none" />
        <View style={styles.artWords}>
          <Text style={styles.artTitle} numberOfLines={1}>
            {game.title}
          </Text>
          {!!now && <Text style={styles.artNow} numberOfLines={1}>{now}</Text>}
        </View>
      </>}
      {game.creator === "riftn" && <OriginalsLogo />}
    </View>

    <View style={[styles.cardBody, styles.fill]}>
      <Text style={[styles.description, styles.fill]}>{game.description}</Text>
      <View style={[styles.playButton, { backgroundColor: colors.accent }, glass && { backgroundColor: 'rgba(220,255,255,.07)', borderWidth: 1, borderColor: 'rgba(220,255,255,.22)', borderRadius: 14 }, soon && styles.playSoon]}>
        {!soon && <Icon name="Play" size={13} color={glass ? '#efffff' : colors.accentForeground} />}
        <Text style={[styles.playLabel, { color: colors.accentForeground }, glass && { color: '#efffff' }]}>{game.action}</Text>
      </View>
      {onManual ? (
        <Pressable
          accessibilityRole="button"
          onPress={onManual}
          style={({ pressed }) => [pressed && styles.cardPressed]}
        >
          <View style={styles.onlineButton}>
            <Icon name="BookOpen" size={13} color="#FFFFFF" />
            <Text style={styles.onlineLabel}>{manualLabel}</Text>
          </View>
        </Pressable>
      ) : null}
      {onPlayOnline ? (
        <Pressable
          accessibilityRole="button"
          onPress={onPlayOnline}
          style={({ pressed }) => [styles.onlineButton, pressed && styles.cardPressed]}
        >
          <Icon name="Users" size={13} color="#FFFFFF" />
          <Text style={styles.onlineLabel}>{playOnlineLabel}</Text>
        </Pressable>
      ) : null}
      {onSlow ? (
        <Pressable
          accessibilityRole="button"
          onPress={onSlow}
          style={({ pressed }) => [pressed && styles.cardPressed]}
        >
          <View style={styles.onlineButton}>
            <Icon name="Hourglass" size={13} color="#FFFFFF" />
            <Text style={styles.onlineLabel}>{slowLabel}</Text>
          </View>
        </Pressable>
      ) : null}
      {onPick ? (
        <Pressable
          accessibilityRole="button"
          onPress={onPick}
          style={({ pressed }) => [pressed && styles.cardPressed]}
        >
          <View style={styles.onlineButton}>
            <Icon name="Target" size={13} color="#FFFFFF" />
            <Text style={styles.onlineLabel}>{pickLabel}</Text>
          </View>
        </Pressable>
      ) : null}
    </View>
  </Pressable>
  </PageSection>
);
};

/** The town hall square: its own world, first on the Originals shelf. */
const SQUARE = { slug: "square", creator: "riftn" } as const;

/** Riftn HQ: the 3D office behind Build. */
const HQ = { slug: "hq", creator: "riftn" } as const;

/** In the list before it opens: its picture, and no way in yet. */
const LAST_CHAD = { slug: "last-chad-standing", creator: "riftn" } as const;

const LastChadCard = () => {
  const { t } = useTranslation();
  return (
    <GameCard
      soon
      game={{ ...LAST_CHAD, title: "Last Chad Standing", description: t("arcade.lastChadLine"), action: t("arcade.comingSoon"), art: "https://riftn.com/arcade/last-chad-standing-2.webp", artTitled: true, artAlt: "" }}
    />
  );
};

const HqCard = ({ onPress }: { onPress: () => void }) => {
  const { t } = useTranslation();
  return (
    <GameCard
      game={{ ...HQ, title: "Riftn HQ", description: t("arcade.hqLine"), action: t("hq.enter"), art: "https://riftn.com/arcade/hq-2.webp", artTitled: true, artAlt: "" }}
      onPress={onPress}
    />
  );
};

const SquareCard = ({ open, onPress }: { open: boolean; onPress: () => void }) => {
  const { t } = useTranslation();
  const now = useSquareNow(useIsFocused() && !open);
  const hall = now?.halls[0];
  return (
    <GameCard
      now={now?.people ? [
        t("square.here", { people: formatCount(now.people) }),
        hall && `${hall.name}: ${hall.title}`,
      ].filter(Boolean).join(" · ") : undefined}
      game={{
        ...SQUARE,
        title: t("square.title"),
        description: t("square.entryHint"),
        action: t("square.enter"),
        art: "https://riftn.com/arcade/town-hall-square.webp",
        artAlt: "",
      }}
      onPress={onPress}
    />
  );
};

const LINK_GAMES = [
  { screen: ScreenNames.Okey, creator: { username: 'galatasaray' }, icon: "Users", title: "games.okey.title", body: "games.okey.cardBlurb", tint: "hsla(155, 55%, 20%, 1)" },
  { screen: ScreenNames.SillyCoin, creator: COCHRANIZ3R, icon: "Coins", title: "games.sillycoin.title", body: "games.sillycoin.cardBlurb", tint: "hsla(35, 70%, 22%, 1)" },
  { screen: ScreenNames.PlayCoins, creator: COCHRANIZ3R, icon: "Coins", title: "games.playcoins.cardTitle", body: "games.playcoins.cardBlurb", tint: "hsla(45, 70%, 20%, 1)" },
  { screen: ScreenNames.StreamWich, creator: COCHRANIZ3R, icon: "Radio", title: "games.streamwich.title", body: "games.streamwich.cardBlurb", tint: "hsla(30, 45%, 16%, 1)" },
  { screen: ScreenNames.Chestard, creator: COCHRANIZ3R, icon: "Gamepad2", title: "games.chestard.title", body: "games.chestard.cardBlurb", tint: "hsla(300, 55%, 22%, 1)" },
  { screen: ScreenNames.Splurge, creator: COCHRANIZ3R, icon: "Banknote", title: "games.splurge.title", body: "games.splurge.cardBlurb", tint: "hsla(32, 64%, 19%, 1)" },
  { screen: ScreenNames.Gratitude, creator: COCHRANIZ3R, icon: "Heart", title: "games.gratitude.title", body: "games.gratitude.cardBlurb", tint: "hsla(265, 45%, 24%, 1)" },
  { screen: ScreenNames.Spend, creator: COCHRANIZ3R, icon: "Gamepad2", title: "games.spend.title", body: "games.spend.cardBlurb", tint: "hsla(143, 55%, 21%, 1)" },
] as const;

function arcadeListingSlug(game: { slug: string } | { screen: ScreenNames }): string | null {
  if (!("screen" in game)) return null;
  return game.screen.toLowerCase();
}

/** The games whose maker can ask tokens for a start. */
const PRICED = ["okey", "gratitude", "spend", "chestard"];

const CREATOR_GROUPS = groupArcadeGames([LAST_CHAD, SQUARE, HQ, ...LINK_GAMES, ...ARCADE_GAMES]);
const CREATOR_USERNAMES = ["riftn", ...CREATOR_GROUPS.flatMap((group) => group.username ? [group.username] : [])];

const LIST_KEY = "riftn.arcade.list";

const ArcadeScreen = () => {
  const navigation = useNavigation<any>();
  const { showUserProfile } = useUserProfileSheet();
  const kids = useKidsModeLock();
  const [view, setView] = React.useState<"street" | "list" | "boards" | null>(null);
  const [squareOpen, setSquareOpen] = React.useState(false);
  React.useEffect(() => {
    let left = false;
    AsyncStorage.getItem(LIST_KEY).catch(() => null).then((saved) => { if (!left) setView(saved === "1" ? "list" : "street"); });
    return () => { left = true; };
  }, []);
  const choose = (next: "street" | "list") => {
    setView(next);
    void AsyncStorage.setItem(LIST_KEY, next === "list" ? "1" : "0").catch(() => undefined);
  };

  const openPlace = (id: string, href: string) => {
    if (id === SQUARE.slug) { setSquareOpen(true); return; }
    if (id === HQ.slug) { navigation.navigate(ScreenNames.FeatureRequests, { hqFrom: "arcade" }); return; }
    if (href.startsWith("https://")) { void Linking.openURL(href); return; }
    const link = LINK_GAMES.find((game) => arcadeListingSlug(game) === id);
    if (link) navigation.navigate(link.screen);
    else if (href.startsWith("/arcade/correspondence-chess")) navigation.navigate(ScreenNames.CorrespondenceChess, href.includes("play=computer") ? { play: "computer" } : undefined);
    else if (href === "/arcade/kings-gambit/online") navigation.navigate(ScreenNames.ArcadeChessOnline);
    else navigation.navigate(ScreenNames.ArcadeGame, href.includes("manual=1") ? { slug: id, manual: true } : { slug: id });
  };
  const openPerson = (who: string) => {
    if (who.startsWith("https://")) void Linking.openURL(who);
    else if (who) showUserProfile(who);
  };

  const leave = () => navigation.canGoBack() ? navigation.goBack() : navigation.navigate(ScreenNames.Home);
  // The portal has filled the screen with light by now, so that fades off Home instead of the page sliding away.
  const throughPortal = () => {
    navigation.setOptions({ animation: "fade" });
    requestAnimationFrame(() => requestAnimationFrame(() => navigation.navigate(ScreenNames.Root, { screen: ScreenNames.Home }, { pop: true })));
  };
  if (view === null) return <StreetWait moonlight onBack={leave} />;
  return (
    <View style={styles.screen}>
      {view !== "list" ? (
        <ArcadeStreet
          key={view}
          boardsOnly={view === "boards"}
          kids={kids}
          covered={squareOpen}
          onBack={view === "boards" ? () => setView("list") : leave}
          onHome={throughPortal}
          onBuild={() => navigation.navigate(ScreenNames.FeatureRequests, { composeRequest: true })}
          onSubmit={() => { void Linking.openURL(`${WEBSITE_LINK}/arcade?submit=1`); }}
          onList={() => choose("list")}
          onFailed={() => setView("list")}
          onGame={openPlace}
          onPerson={openPerson}
        />
      ) : <ArcadeShelves squareOpen={squareOpen} onSquare={() => setSquareOpen(true)} onStreet={() => choose("street")} onBoards={() => setView("boards")} />}
      {squareOpen && <SquareWorld onLeave={() => setSquareOpen(false)} />}
    </View>
  );
};

/** Every game as a plain list, by maker. */
const ArcadeShelves = ({ squareOpen, onSquare, onStreet, onBoards }: { squareOpen: boolean; onSquare: () => void; onStreet: () => void; onBoards: () => void }) => {
  const onScene = useSceneText();
  const { theme, isLight } = useAppTheme();
  const scroller = theme === 'scroller';
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(width * 0.82, 344);
  const { showUserProfile } = useUserProfileSheet();
  const wallet = useUser()?.walletAddress?.toLowerCase() ?? null;
  const [manageGames, setManageGames] = React.useState(false);
  const [look, setLook] = React.useState<Look>(ANY);
  const [filtering, setFiltering] = React.useState(false);
  const change = (next: Partial<Look>) => setLook((now) => ({ ...now, ...next }));
  const clear = () => setLook((now) => ({ ...ANY, sort: now.sort }));
  const searchMaterial = useSearchFieldMaterial(true);
  const metaGrey = useMetaGrey();
  const wayWords = { single: t("arcade.waySingle"), multi: t("arcade.wayMulti"), online: t("arcade.wayOnline") };
  const genreWords = {
    action: t("arcade.genreAction"), strategy: t("arcade.genreStrategy"), puzzle: t("arcade.genrePuzzle"), table: t("arcade.genreTable"),
    explore: t("arcade.genreExplore"), casual: t("arcade.genreCasual"), social: t("arcade.genreSocial"),
  };
  const sortWords = { originals: t("arcade.sortOriginals"), newest: t("arcade.sortNewest"), name: t("arcade.sortName"), creator: t("arcade.sortCreator") };
  const kids = useKidsModeLock();
  const focused = useIsFocused();
  const queryClient = useQueryClient();
  const listingQueryKey = ["arcade-listings"];
  const listings = useQuery({
    queryKey: [...listingQueryKey, wallet],
    queryFn: () => getArcadeListings(Boolean(wallet)),
    enabled: focused,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const priceOf = (slug: string | null) => {
    const known = listings.data?.prices;
    if (slug && PRICED.includes(slug) && !known) return null;
    const rule = slug ? known?.[slug] : undefined;
    if (!rule?.price) return t("arcade.price", { price: t("arcade.priceFree") });
    const tokens = rule.price === 1 ? t("arcade.priceOneToken") : t("arcade.priceTokens", { amount: rule.price.toLocaleString() });
    return t("arcade.price", { price: rule.mode === "daily" && rule.free ? t("arcade.priceAfterFree", { free: formatCount(rule.free), tokens }) : tokens });
  };
  const changeListing = useMutation({
    mutationFn: ({ slug, hidden }: { slug: string; hidden: boolean }) => setArcadeListing(slug, hidden),
    onSuccess: async ({ slug, hidden }) => {
      await queryClient.cancelQueries({ queryKey: listingQueryKey });
      queryClient.setQueriesData<ArcadeListingState>({ queryKey: listingQueryKey }, (current) => current && ({
        ...current,
        hidden: hidden ? [...new Set([...current.hidden, slug])] : current.hidden.filter((id) => id !== slug),
      }));
      await queryClient.invalidateQueries({ queryKey: listingQueryKey });
    },
    onError: () => toastError(t("arcade.listingUpdateError")),
  });
  const { data: profiles = [] } = useQuery({
    queryKey: ["arcade-creator-profiles", CREATOR_USERNAMES],
    queryFn: () => getAccountSummariesByUsernames(CREATOR_USERNAMES),
    enabled: CREATOR_USERNAMES.length > 0,
    staleTime: 5 * 60_000,
  });

  // Games people made with Builder in their @assistant chat and published here.
  const { data: builds = [], isLoading: buildsLoading } = useQuery({
    queryKey: ["arcade-builds"],
    queryFn: () => fetchArcadeBuilds(),
    enabled: focused,
    staleTime: 60_000,
  });
  // Games wait for the listing answer and built games arrive on their own:
  // the opening placeholder stays up until both are in, so no row drops in later.
  useRouteBusy(listings.isLoading || buildsLoading);
  const buildOwners = [...new Set(builds.map((b) => b.owner_wallet?.toLowerCase()).filter(Boolean) as string[])].sort();
  const { data: ownerProfiles = [] } = useQuery({
    queryKey: ["arcade-build-owners", buildOwners.join(",")],
    queryFn: () => getAccountSummaries(buildOwners),
    enabled: buildOwners.length > 0,
    staleTime: 5 * 60_000,
  });

  const openGame = useCallback(
    (slug: string) => navigation.navigate(ScreenNames.ArcadeGame, { slug }),
    [navigation],
  );
  const openSlowChess = useCallback(
    () => navigation.navigate(ScreenNames.CorrespondenceChess),
    [navigation],
  );
  const openPickChess = useCallback(
    () => navigation.navigate(ScreenNames.CorrespondenceChess, { play: 'computer' }),
    [navigation],
  );
  const openChessOnline = useCallback(
    () => navigation.navigate(ScreenNames.ArcadeChessOnline),
    [navigation],
  );

  const placed = ({ game }: { game: (typeof CREATOR_GROUPS)[number]["games"][number] }) =>
    ({ id: "slug" in game ? game.slug : arcadeListingSlug(game) ?? "", original: "slug" in game && game.creator === "riftn" });
  const shelves = CREATOR_GROUPS.map((group) => {
    const profile = group.username ? profiles.find((entry) => entry.username?.toLowerCase() === group.username) : undefined;
    const name = profile?.displayName?.trim() || group.name || (group.id === "riftn" ? "Riftn" : t("arcade.otherGames"));
    const games = group.games.filter((game) => {
      if (game === SQUARE || game === HQ) return !kids;
      const slug = arcadeListingSlug(game);
      return !slug || (listings.data && (!listings.data.hidden.includes(slug) || listings.data.editable.includes(slug)));
    }).map((game) => ({ game, by: name })).sort((a, b) => originalsFirst(placed(a), placed(b)));
    const avatar = profile?.avatarImageUrl ? getAvatarUrl(profile.avatarImageUrl, 32) : group.avatarUrl;
    const handle = group.username ?? group.profileUrl?.split("/").pop() ?? (group.id === "riftn" ? "riftn" : undefined);
    const wearer = profile ?? (group.id === "riftn" ? profiles.find((entry) => entry.username === "riftn") : undefined);
    const maker: ArcadeMaker = { name, profile: wearer, handle, avatar: avatar === "default-avatar" ? undefined : avatar };
    return { group, maker, profile, name, games };
  });
  type Shown = (typeof shelves)[number]["games"][number];
  const about = ({ game, by }: Shown) => {
    const { id, original } = placed({ game });
    const { genre, ways } = factsOf(id);
    const [title, line] = game === LAST_CHAD ? ["Last Chad Standing", t("arcade.lastChadLine")] : game === HQ ? ["Riftn HQ", t("arcade.hqLine")] : !("title" in game) ? [t("square.title"), t("square.entryHint")] : "slug" in game ? [game.title, game.description] : [t(game.title), t(game.body)];
    return { id, original, title, line, creator: by, handle: shelves.find(({ name }) => name === by)?.group.username, words: [genreWords[genre], ...ways.map((way) => wayWords[way])].join(" ") };
  };
  const all = shelves.flatMap(({ games }) => games);
  const found = findGames(all, about, look);
  const genres = GENRES.filter((genre) => all.some((one) => factsOf(about(one).id).genre === genre));
  const typed = look.query.trim().toLowerCase();
  const makers = shelves.filter(({ games }) => games.length).sort((a, b) => b.games.length - a.games.length).map(({ maker }) => maker);
  const picked: { key: string; label: string; drop: Partial<Look> }[] = [];
  if (look.way) picked.push({ key: "way", label: wayWords[look.way], drop: { way: null } });
  if (look.genre) picked.push({ key: "genre", label: genreWords[look.genre], drop: { genre: null } });
  if (look.creator) picked.push({ key: "creator", label: look.creator, drop: { creator: null } });
  // Builder games have no kind of their own, so only a search finds them.
  const foundBuilds = picked.length ? [] : builds.filter((build) => build.name.toLowerCase().includes(typed));

  /** `named` says who made it, where the shelf does not. */
  const gameCard = ({ game, by }: Shown, width: number, named = false) => {
    const slug = arcadeListingSlug(game);
    const canEdit = slug !== null && listings.data?.editable.includes(slug);
    const hidden = slug !== null && Boolean(listings.data?.hidden.includes(slug));
    const price = game === LAST_CHAD ? null : priceOf(slug);
    const loading = changeListing.isPending && changeListing.variables?.slug === slug;
    const action = t(hidden ? "arcade.showListing" : "arcade.hideListing");
    return (
      <View key={"slug" in game ? game.slug : game.screen} style={[styles.listingCard, { width }]}>
        {game === LAST_CHAD ? <LastChadCard /> : game === HQ ? (
          <HqCard onPress={() => navigation.navigate(ScreenNames.FeatureRequests, { hqFrom: "arcade" })} />
        ) : !("title" in game) ? (
          <SquareCard open={squareOpen} onPress={onSquare} />
        ) : "slug" in game ? (
          <GameCard
            game={game}
            onPress={openGame}
            onManual={game.manual ? () => navigation.navigate(ScreenNames.ArcadeGame, { slug: game.slug, manual: true }) : undefined}
            manualLabel={t("games.chestard.howTitle")}
            onPlayOnline={game.slug === "kings-gambit" ? openChessOnline : undefined}
            playOnlineLabel={t("arcade.chessOnline.playOnline")}
            onSlow={game.slug === "kings-gambit" ? openSlowChess : undefined}
            slowLabel={t("games.chess.slowButton")}
            onPick={game.slug === "kings-gambit" ? openPickChess : undefined}
            pickLabel={t("games.chess.pickButton")}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(game.title)}
            onPress={() => navigation.navigate(game.screen)}
            style={({ pressed }) => [styles.fill, pressed && styles.cardPressed]}
          >
            <View className="dark-surface" style={[styles.friendCard, styles.fill, { backgroundColor: game.tint }]}>
              <Icon name={game.icon} size={18} color="#FFFFFF" />
              <View style={styles.fill} />
              <Text style={styles.friendTitle} numberOfLines={1}>{t(game.title)}</Text>
              <Text style={styles.friendBody} numberOfLines={3}>{t(game.body)}</Text>
            </View>
          </Pressable>
        )}
        <View style={styles.cardWays}><Ways id={about({ game, by }).id} words={wayWords} ink={onScene} /></View>
        {named && game.creator !== "riftn" && <Text className="text-theme-neutrals-100" style={[styles.price, onScene]} numberOfLines={1}>{`${t("arcade.createdBy")} ${by}`}</Text>}
        {price && <Text className="text-theme-neutrals-100" style={[styles.price, onScene]} numberOfLines={2}>{price}</Text>}
        {canEdit && slug && <ArcadePricing slug={slug} />}
        {canEdit && (
          <PrimaryButton
            title={action}
            accessibilityLabel={t("arcade.listingActionLabel", { action, game: "screen" in game ? t(game.title) : game.slug })}
            icon={hidden ? "Eye" : "EyeOff"}
            loading={loading}
            disabled={changeListing.isPending && !loading}
            hitSlop={2}
            style={styles.listingAction}
            onPress={() => changeListing.mutate({ slug, hidden: !hidden })}
          />
        )}
      </View>
    );
  };

  return (
    <View className="bg-theme-background" style={styles.screen}>
      <ScreenHeader title={t("nav.arcade")} icon="arcade" />
      {/* Above the list, not in it: the search stays while the games scroll. */}
      <View style={styles.finder}>
        <View style={styles.findRow}>
          <View style={[styles.searchWrap, searchMaterial.surface]}>
            <SceneGlass />
            <View style={styles.searchIcon}><Icon name="Search" size={16} color={metaGrey} /></View>
            <TextInput
              value={look.query}
              onChangeText={(query) => setLook((now) => ({ ...now, query }))}
              placeholder={t("arcade.findHint")}
              accessibilityLabel={t("arcade.findHint")}
              placeholderTextColor={metaGrey}
              style={[styles.searchInput, SEARCH_INPUT_CLEAR]}
              onFocus={searchMaterial.onFocus}
              onBlur={searchMaterial.onBlur}
              maxLength={60}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
            />
            {look.query.length > 0 && (
              <Pressable onPress={() => setLook((now) => ({ ...now, query: "" }))} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("sidebar.clearSearch")}>
                <Icon name="X" size={16} color={metaGrey} />
              </Pressable>
            )}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t("arcade.filters")} onPress={() => setFiltering(true)} style={({ pressed }) => pressed && styles.cardPressed}>
            <View style={styles.filterButton}>
              <SceneGlass />
              <Icon name="Filter" size={17} color="#FFFFFF" />
              <Text style={styles.filterLabel}>{t("arcade.filters")}</Text>
              {picked.length > 0 && <View style={styles.filterTotal}><Text style={styles.filterTotalLabel}>{formatCount(picked.length)}</Text></View>}
            </View>
          </Pressable>
        </View>
        {picked.length > 0 && (
          <View style={styles.picked}>
            {picked.map(({ key, label, drop }) => (
              <Pressable key={key} accessibilityRole="button" accessibilityLabel={t("arcade.removeFilter", { name: label })} hitSlop={6} onPress={() => change(drop)} style={({ pressed }) => pressed && styles.cardPressed}>
                <View style={styles.pick}>
                  <SceneGlass />
                  <Text style={styles.pickLabel} numberOfLines={1}>{label}</Text>
                  <Icon name="X" size={14} color="#FFFFFF" />
                </View>
              </Pressable>
            ))}
            <Pressable accessibilityRole="button" hitSlop={8} onPress={clear} style={({ pressed }) => pressed && styles.cardPressed}>
              <Text className="text-theme-neutrals-100" style={[styles.pickLabel, onScene]}>{t("arcade.clearFilters")}</Text>
            </Pressable>
          </View>
        )}
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.routes}>
          <PrimaryButton size="sm" neutral title={t("arcade.walkStreet")} style={styles.route} onPress={onStreet} />
          <PrimaryButton size="sm" neutral title={t("leaderboard.title")} style={styles.route} onPress={onBoards} />
        </View>
        {listings.isError && !listings.data && (
          <Text className="text-theme-neutrals-400" style={styles.listingHint}>{t("arcade.listingsLoadError")}</Text>
        )}
        {listings.data && !found.length && !foundBuilds.length && (
          <PageEmpty title={t("arcade.noGames")} action={<PrimaryButton size="sm" neutral title={t("arcade.clearFilters")} onPress={clear} />} />
        )}
        {look.sort !== "creator" && (
          <View style={styles.column}>
            {found.map((one) => gameCard(one, width - 24, true))}
          </View>
        )}
        {look.sort === "creator" && shelves.map(({ group, maker, profile, name, games }) => {
          const shown = games.filter((one) => found.includes(one));
          if (!shown.length) return null;
          const editable = shown.some(({ game }) => {
            const slug = arcadeListingSlug(game);
            return slug !== null && listings.data?.editable.includes(slug);
          });
          const { username, profileUrl } = group;
          const openProfile = username
            ? () => showUserProfile(profile?.address || username)
            : profileUrl ? () => Linking.openURL(profileUrl) : undefined;
          const identity = (
            <>
              <Avatar uri={maker.avatar} name={name.replace(/^@/, "")} size={32} />
              <View style={styles.creatorWords}>
                <Text className="text-theme-neutrals-400" style={[styles.createdBy, onScene]} numberOfLines={1}>{t("arcade.createdBy")}</Text>
                <View style={styles.nameRow}>
                  <Text className="text-theme-neutrals-100" style={[styles.creatorName, onScene]} numberOfLines={1}>{name}</Text>
                  <NameBadge address={maker.profile?.address} user={badgeUser(maker)} size={14} lineHeight={20} />
                </View>
              </View>
            </>
          );

          return (
            <View key={group.id} style={styles.creatorShelf}>
              <View style={styles.creatorHeader}>
                {group.id === "riftn" ? (
                  <View accessible accessibilityRole="header" accessibilityLabel={ORIGINALS_NAME}>
                    <OriginalsLine color={onScene ? "#FFFFFF" : isLight ? "#0B0B0D" : "#FFFFFF"} width={150} />
                  </View>
                ) : openProfile ? (
                  <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={`${t("arcade.createdBy")} ${name}`}
                    onPress={openProfile}
                    style={({ pressed }) => [styles.creatorIdentity, pressed && styles.cardPressed]}
                  >
                    {identity}
                  </Pressable>
                ) : (
                  <View style={styles.creatorIdentity}>{identity}</View>
                )}
                <Text className="text-theme-neutrals-400" style={[styles.gameCount, onScene]}>
                  {t("arcade.gameCount", { count: shown.length })}
                </Text>
              </View>
              {editable && (
                <Text className="text-theme-neutrals-400" style={styles.listingHint}>{t("arcade.listingHint")}</Text>
              )}
              <ScrollView
                horizontal
                keyboardShouldPersistTaps="handled"
                directionalLockEnabled
                nestedScrollEnabled
                contentContainerStyle={styles.creatorGames}
              >
                {shown.map((one) => gameCard(one, cardWidth))}
              </ScrollView>
            </View>
          );
        })}

        {foundBuilds.length > 0 && (
          <View style={styles.creatorShelf} testID="arcade-builder-shelf">
            <View style={styles.creatorHeader}>
              <Text className="text-theme-neutrals-100" style={[styles.creatorName, onScene]} numberOfLines={1}>
                {t("builderSpace.shelfTitle", "Made with Builder")}
              </Text>
              <Text className="text-theme-neutrals-400" style={[styles.gameCount, onScene]}>
                {t("arcade.gameCount", { count: foundBuilds.length })}
              </Text>
            </View>
            <ScrollView horizontal keyboardShouldPersistTaps="handled" directionalLockEnabled nestedScrollEnabled contentContainerStyle={styles.creatorGames}>
              {foundBuilds.map((build) => {
                const owner = ownerProfiles.find((p) => p.address?.toLowerCase() === build.owner_wallet?.toLowerCase());
                const by = owner?.username ? `@${owner.username}` : owner?.displayName || null;
                return (
                  <Pressable
                    key={build.id}
                    accessibilityRole="button"
                    accessibilityLabel={build.name}
                    onPress={() => navigation.navigate(ScreenNames.MiniApp, { slug: build.slug, from: "arcade" })}
                    style={({ pressed }) => [styles.buildCard, pressed && styles.cardPressed]}
                  >
                    <View style={styles.buildIcon}>
                      {build.icon_url ? (
                        <Image source={{ uri: build.icon_url }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                      ) : (
                        <Text style={styles.buildInitial}>{build.name.slice(0, 1).toUpperCase()}</Text>
                      )}
                    </View>
                    <Text className="text-theme-neutrals-100" style={styles.buildName} numberOfLines={1}>{build.name}</Text>
                    {by && <Text className="text-theme-neutrals-400" style={styles.buildBy} numberOfLines={1}>{by}</Text>}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}
        {wallet && (
          <PrimaryButton size="sm" neutral title={t("arcade.manageGames", "Manage my games")}
            style={styles.manage}
            onPress={() => setManageGames(true)} />
        )}

        <PageSection>
          {!kids && (
            <PrimaryButton size="sm" neutral title={t("arcade.buildGame", "Build game")}
              style={styles.manage} onPress={() => navigation.navigate(ScreenNames.FeatureRequests, { composeRequest: true })} />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("arcade.submitAccessibility")}
            onPress={() => Linking.openURL(`${WEBSITE_LINK}/arcade?submit=1`)}
            style={({ pressed }) => [styles.submitCard, pressed && styles.cardPressed]}
          >
            <Text style={styles.submitTitle}>{t("arcade.submitTitle")}</Text>
            <Text style={styles.submitDescription}>{t("arcade.submitDescription")}</Text>
            <Text style={styles.submitAction}>{t("arcade.submitAction")}</Text>
          </Pressable>
        </PageSection>
      </ScrollView>
      <ArcadeFilterSheet visible={filtering} onClose={() => setFiltering(false)} look={look} onChange={change} onClear={clear}
        left={(next) => findGames(all, about, { ...look, ...next }).length} found={found.length} genres={genres} makers={makers}
        words={{ way: wayWords, genre: genreWords, sort: sortWords }} />
      {wallet && manageGames && <BuilderSpaceSheet key={wallet} visible onClose={() => setManageGames(false)} />}
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  buildCard: { width: 132, gap: 6, padding: 10, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.04)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.1)" },
  buildIcon: { width: "100%", aspectRatio: 1, borderRadius: 12, overflow: "hidden", backgroundColor: "#000", alignItems: "center", justifyContent: "center" },
  buildInitial: { color: "#A1A1AA", fontSize: 28, fontWeight: "600" },
  buildName: { fontSize: 14, fontWeight: "600" },
  buildBy: { fontSize: 12, marginTop: -4 },
  content: { paddingTop: 4 },
  submitCard: { gap: 5 },
  submitTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "600" },
  submitDescription: { color: "#A1A1AA", fontSize: 12 },
  submitAction: { color: "#FFFFFF", fontSize: 12, fontWeight: "600", marginTop: 5 },
  cardPressed: { opacity: 0.85 },
  artWrap: {
    // The captures are 1280x720. Holding 16/9 means the art is never cropped
    // to a different shape than the one it was framed in.
    aspectRatio: 16 / 9,
    backgroundColor: "#000",
    justifyContent: "flex-end",
  },
  artScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.35)",
  },
  artTitle: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "600",
  },
  artWords: { padding: 14, gap: 2 },
  artNow: { color: "#FFFFFF", fontSize: 13, fontWeight: "500", textShadowColor: "rgba(0,0,0,0.9)", textShadowRadius: 4 },
  cardBody: { padding: 14, gap: 12 },
  description: { color: "#A1A1AA", fontSize: 12, lineHeight: 18 },
  manage: { alignSelf: "flex-start", marginHorizontal: 12, marginBottom: 12 },
  routes: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: 12, gap: 8, marginBottom: 12 },
  route: { minHeight: 44 },
  playSoon: { opacity: 0.6 },
  playButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 10,
    paddingVertical: 10,
    backgroundColor: colors.accent,
  },
  playLabel: {
    color: colors.accentForeground,
    fontSize: 12,
    fontWeight: "600",
  },
  onlineButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 10,
    paddingVertical: 10,
    backgroundColor: "#27272A",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  onlineLabel: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
  finder: { gap: 10, paddingTop: 4, paddingBottom: 12, paddingHorizontal: 12 },
  searchIcon: { flexShrink: 0 },
  findRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  filterButton: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, borderRadius: 12, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  filterLabel: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  filterTotal: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" },
  filterTotalLabel: { color: "#0B0B0C", fontSize: 12, lineHeight: 16, fontWeight: "600" },
  picked: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  pick: { minHeight: 32, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, borderRadius: 8, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.07)" },
  pickLabel: { flexShrink: 1, color: "#FFFFFF", fontSize: 13, lineHeight: 17, fontWeight: "600" },
  cardWays: { paddingHorizontal: 12 },
  nameRow: { flexDirection: "row", alignItems: "center" },
  searchWrap: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderRadius: 12, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  searchInput: { flex: 1, minHeight: 42, color: "#FFFFFF", fontSize: 15, padding: 0 },
  column: { paddingHorizontal: 12, gap: 20, marginBottom: 18 },
  creatorShelf: { marginBottom: 18 },
  creatorHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, marginBottom: 8, gap: 12 },
  creatorIdentity: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  creatorName: { flexShrink: 1, fontSize: 14, fontWeight: "600" },
  creatorWords: { flexShrink: 1 },
  createdBy: { fontSize: 11, lineHeight: 15 },
  price: { fontSize: 12, lineHeight: 16, fontWeight: "600", paddingHorizontal: 12 },
  gameCount: { fontSize: 12, fontVariant: ["tabular-nums"] },
  // Every card of a shelf is as tall as its tallest, its buttons on one line.
  creatorGames: { paddingHorizontal: 8, gap: 8, alignItems: "stretch" },
  fill: { flexGrow: 1 },
  shelfCard: { flexGrow: 1, marginBottom: 0 },
  listingCard: { gap: 8 },
  listingAction: { alignSelf: "flex-start" },
  listingHint: { fontSize: 13, lineHeight: 18, marginHorizontal: 16, marginBottom: 8 },
  friendCard: { minHeight: 112, gap: 5, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)" },
  friendTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  friendBody: { color: "rgba(255,255,255,0.72)", fontSize: 11, lineHeight: 15 },
});

export default ArcadeScreen;
