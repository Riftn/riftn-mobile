/**
 * ArcadeScreen
 * ============
 * The front door to every game playable in the app: the street riftn.com/arcade
 * walks along, or the same games as a plain list. The list is also what a phone
 * without 3D or without a connection gets. It reads `config/arcade-games`; the
 * cards use the same approved branding or game captures as the web cards.
 */
import React, { useCallback } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, Linking, useWindowDimensions } from "react-native";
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
import StreetWait from "../components/Arcade/StreetWait";
import { SquareWorld } from "../components/Stages/SquareDoor";
import BuilderSpaceSheet from "../components/DM/BuilderSpaceSheet";
import { PageSection } from "../components/page/PageKit";
import { ScreenNames } from "../navigation/ScreenNames";
import { ARCADE_GAMES, type ArcadeGame } from "../config/arcade-games";
import { COCHRANIZ3R, groupArcadeGames } from "../config/arcade-creators";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import { useUser } from "../context/AuthContext";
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
import { useSceneText } from "../theme/sceneText";
import { useAppTheme } from '../context/ThemeContext';
import { useRouteBusy } from '../context/RouteBusyContext';

type CardGame = Pick<ArcadeGame, "slug" | "title" | "description" | "action" | "art" | "artAlt">
  & Partial<Pick<ArcadeGame, "artTitled" | "brand">>;

const GameCard = ({
  game,
  now,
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
  onPress: (slug: string) => void;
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
    accessibilityLabel={game.title}
    onPress={() => onPress(game.slug)}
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
    </View>

    <View style={[styles.cardBody, styles.fill]}>
      <Text style={[styles.description, styles.fill]}>{game.description}</Text>
      <View style={[styles.playButton, { backgroundColor: colors.accent }, glass && { backgroundColor: 'rgba(220,255,255,.07)', borderWidth: 1, borderColor: 'rgba(220,255,255,.22)', borderRadius: 14 }]}>
        <Icon name="Play" size={13} color={glass ? '#efffff' : colors.accentForeground} />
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
        slug: SQUARE.slug,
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

const CREATOR_GROUPS = groupArcadeGames([SQUARE, ...LINK_GAMES, ...ARCADE_GAMES]);
const CREATOR_USERNAMES = CREATOR_GROUPS.flatMap((group) => group.username ? [group.username] : []);

const LIST_KEY = "riftn.arcade.list";

const ArcadeScreen = () => {
  const navigation = useNavigation<any>();
  const { showUserProfile } = useUserProfileSheet();
  const kids = useKidsModeLock();
  const [view, setView] = React.useState<"street" | "list" | null>(null);
  const [able, setAble] = React.useState(true);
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
  if (view === null) return <StreetWait onBack={leave} />;
  return (
    <View style={styles.screen}>
      {view === "street" && able ? (
        <ArcadeStreet
          kids={kids}
          covered={squareOpen}
          onBack={leave}
          onList={() => choose("list")}
          onFailed={() => setAble(false)}
          onGame={openPlace}
          onPerson={openPerson}
        />
      ) : <ArcadeShelves squareOpen={squareOpen} onSquare={() => setSquareOpen(true)} onStreet={able ? () => choose("street") : undefined} />}
      {squareOpen && <SquareWorld onLeave={() => setSquareOpen(false)} />}
    </View>
  );
};

/** Every game as a plain list, by maker. */
const ArcadeShelves = ({ squareOpen, onSquare, onStreet }: { squareOpen: boolean; onSquare: () => void; onStreet?: () => void }) => {
  const onScene = useSceneText();
  const scroller = useAppTheme().theme === 'scroller';
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(width * 0.82, 344);
  const { showUserProfile } = useUserProfileSheet();
  const wallet = useUser()?.walletAddress?.toLowerCase() ?? null;
  const [manageGames, setManageGames] = React.useState(false);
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
    const tokens = t("arcade.priceTokens", { amount: rule.price.toLocaleString() });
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

  return (
    <View className="bg-theme-background" style={styles.screen}>
      <ScreenHeader title={t("nav.arcade")} icon="arcade" />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        {onStreet && <PrimaryButton size="sm" neutral title={t("arcade.walkStreet")} style={styles.manage} onPress={onStreet} />}
        {listings.isError && !listings.data && (
          <Text className="text-theme-neutrals-400" style={styles.listingHint}>{t("arcade.listingsLoadError")}</Text>
        )}
        {CREATOR_GROUPS.map((group) => {
          const games = group.games.filter((game) => {
            if (game === SQUARE) return !kids;
            const slug = arcadeListingSlug(game);
            return !slug || (listings.data && (!listings.data.hidden.includes(slug) || listings.data.editable.includes(slug)));
          });
          if (!games.length) return null;
          const editable = games.some((game) => {
            const slug = arcadeListingSlug(game);
            return slug !== null && listings.data?.editable.includes(slug);
          });
          const profile = group.username ? profiles.find((entry) => entry.username?.toLowerCase() === group.username) : undefined;
          const name = profile?.displayName?.trim() || group.name || (
            group.id === "riftn" ? "Riftn" : t("arcade.otherGames")
          );
          const avatarUrl = profile?.avatarImageUrl ? getAvatarUrl(profile.avatarImageUrl, 32) : group.avatarUrl;
          const { username, profileUrl } = group;
          const openProfile = username
            ? () => showUserProfile(profile?.address || username)
            : profileUrl ? () => Linking.openURL(profileUrl) : undefined;
          const identity = (
            <>
              <Avatar uri={avatarUrl === "default-avatar" ? undefined : avatarUrl} name={name.replace(/^@/, "")} size={32} />
              <View style={styles.creatorWords}>
                <Text className="text-theme-neutrals-400" style={[styles.createdBy, onScene]} numberOfLines={1}>{t("arcade.createdBy")}</Text>
                <Text className="text-theme-neutrals-100" style={[styles.creatorName, onScene]} numberOfLines={1}>{name}</Text>
              </View>
            </>
          );

          return (
            <View key={group.id} style={styles.creatorShelf}>
              <View style={styles.creatorHeader}>
                {openProfile ? (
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
                  {t("arcade.gameCount", { count: games.length })}
                </Text>
              </View>
              {editable && (
                <Text className="text-theme-neutrals-400" style={styles.listingHint}>{t("arcade.listingHint")}</Text>
              )}
              <ScrollView
                horizontal
                directionalLockEnabled
                nestedScrollEnabled
                contentContainerStyle={styles.creatorGames}
              >
                {games.map((game) => {
                  const slug = arcadeListingSlug(game);
                  const canEdit = slug !== null && listings.data?.editable.includes(slug);
                  const hidden = slug !== null && Boolean(listings.data?.hidden.includes(slug));
                  const price = priceOf(slug);
                  const loading = changeListing.isPending && changeListing.variables?.slug === slug;
                  const action = t(hidden ? "arcade.showListing" : "arcade.hideListing");
                  return (
                    <View key={"slug" in game ? game.slug : game.screen} style={[styles.listingCard, { width: cardWidth }]}>
                      {!("title" in game) ? (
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
                })}
              </ScrollView>
            </View>
          );
        })}

        {builds.length > 0 && (
          <View style={styles.creatorShelf} testID="arcade-builder-shelf">
            <View style={styles.creatorHeader}>
              <Text className="text-theme-neutrals-100" style={[styles.creatorName, onScene]} numberOfLines={1}>
                {t("builderSpace.shelfTitle", "Made with Builder")}
              </Text>
              <Text className="text-theme-neutrals-400" style={[styles.gameCount, onScene]}>
                {t("arcade.gameCount", { count: builds.length })}
              </Text>
            </View>
            <ScrollView horizontal directionalLockEnabled nestedScrollEnabled contentContainerStyle={styles.creatorGames}>
              {builds.map((build) => {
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
