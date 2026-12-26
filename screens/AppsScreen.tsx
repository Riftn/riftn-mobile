import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
/**
 * AppsScreen
 * ==========
 * The mini app store — the native counterpart of dehubweb's /apps.
 *
 * Lists apps reviewed as `listed` or `verified`. Building one is a desktop
 * job, so "Build an app" opens the web developer page rather than a native
 * copy of it; the app side is where a build gets RUN, via
 * dehub.io/apps/dev/run?url=… links that open MiniAppScreen in developer mode.
 * That page opens in a browser tab, not through Linking.openURL: the app
 * claims dehub.io/apps/ links, so openURL would route it straight back here
 * as an app called "dev".
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageEmpty, PageSection, SceneGlass, ScenePane } from "../components/page/PageKit";
import { GlowTabs } from "../components/ui/GlowTabs";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import { ScreenNames } from "../navigation/ScreenNames";
import { WEBSITE_LINK } from "../config/links";
import { openInApp } from "../libs/links.utils";
import { colors } from "../theme/colors";
import {
  fetchAddedApps,
  fetchLatestScores,
  fetchListedApps,
  removeMiniApp,
  type AddedApp,
  type AppScore,
  type MiniAppListing,
} from "../services/miniapps.service";
import { useAuth } from "../context/AuthContext";
import { getAuthToken } from "../libs/auth.utils";
import { toastError, toastSuccess } from "../libs";
import env from "../config/env";
import { ARCADE_GAMES } from "../config/arcade-games";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

type WallApp = {
  key: string;
  name: string;
  blurb: string;
  art: string | null;
  /** Full captures fill the cover; a square app icon sits in the middle of a blurred copy of itself. */
  wide?: boolean;
  verified?: boolean;
  open: () => void;
};

function Cover({ app, width }: { app: WallApp; width: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={app.name}
      onPress={app.open}
      style={({ pressed }) => [{ width }, pressed && styles.pressed]}
    >
      <View style={styles.cover}>
        {app.art ? (
          app.wide ? (
            <Image source={{ uri: app.art }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <>
              <Image source={{ uri: app.art }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={40} />
              <View style={[StyleSheet.absoluteFill, styles.coverDim]} />
              <Image source={{ uri: app.art }} style={styles.coverIcon} contentFit="cover" />
            </>
          )
        ) : (
          <Icon name="LayoutGrid" size={32} color="#71717A" />
        )}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.coverEdge]} />
      </View>
      <View style={styles.caption}>
        <View style={styles.nameLine}>
          <Text numberOfLines={1} style={styles.name}>{app.name}</Text>
          {app.verified ? <Icon name="CircleCheck" size={14} color="#38BDF8" /> : null}
        </View>
        <Text numberOfLines={2} style={styles.subtitle}>{app.blurb}</Text>
      </View>
    </Pressable>
  );
}

const WALL_GAP = 12;

/**
 * Equal covers: two across on a phone, three on a tablet. One wrapping list,
 * not rows: built in rows, every tap on a tab took all the covers down and
 * loaded their pictures again.
 */
function CoverWall({ apps }: { apps: WallApp[] }) {
  const { width: windowWidth } = useWindowDimensions();
  const [wall, setWall] = useState(0);
  const across = windowWidth >= 700 ? 3 : 2;
  const cell = wall ? Math.floor((wall - WALL_GAP * (across - 1)) / across) : 0;
  return (
    <View style={styles.wall} onLayout={(event) => setWall(event.nativeEvent.layout.width)}>
      {cell ? apps.map((app) => <Cover key={app.key} app={app} width={cell} />) : null}
    </View>
  );
}

export default function AppsScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const [apps, setApps] = useState<MiniAppListing[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const mounted = useRef(true);
  const [query, setQuery] = useSurfaceDraft("screens/AppsScreen.tsx:query", "");
  const { user } = useAuth();
  const [added, setAdded] = useState<AddedApp[]>([]);
  useEffect(() => {
    let live = true;
    fetchAddedApps(user?.walletAddress).then((rows) => {
      if (live) setAdded(rows);
    });
    return () => {
      live = false;
    };
  }, [user?.walletAddress]);
  const remove = useCallback(
    async (slug: string) => {
      try {
        const session = await getAuthToken();
        if (!session) return;
        await removeMiniApp(session, env.SUPABASE_URL, slug);
        setAdded((rows) => rows.filter((r) => r.miniapp_apps?.slug !== slug));
        toastSuccess(t("miniApps.store.removed"));
      } catch (error) {
        toastError((error as Error).message);
      }
    },
    [t],
  );
  const [category, setCategory] = useState("all");
  const [scores, setScores] = useState<Map<string, AppScore>>(new Map());
  useEffect(() => {
    let live = true;
    fetchLatestScores().then((map) => {
      if (live) setScores(map);
    });
    return () => {
      live = false;
    };
  }, []);
  const builtInApps = useMemo(
    () => [
      {
        slug: "binary-metal",
        art: `${WEBSITE_LINK}/og/music-binary-metal.jpg`,
        title: t("binaryMetal.title"),
        tagline: t("binaryMetal.cardBlurb"),
        category: "music",
        search: `${t("binaryMetal.title")} ${t("binaryMetal.cardBlurb")}`.toLowerCase(),
        open: () => navigation.navigate(ScreenNames.BinaryMetal),
      },
      ...ARCADE_GAMES.map((game) => ({
        slug: game.slug,
        art: game.art,
        title: game.title,
        tagline: game.tagline,
        category: "games",
        search: `${game.title} ${game.tagline} ${game.description}`.toLowerCase(),
        open: () => navigation.navigate(ScreenNames.ArcadeGame, { slug: game.slug }),
      })),
    ],
    [navigation, t],
  );
  const q = query.trim().toLowerCase();
  const inTab = (kind?: string | null) => category === "all" || kind === category;
  const categories = useMemo(
    () =>
      [...new Set([...builtInApps, ...(apps ?? [])].map((a) => a.category).filter((c): c is string => Boolean(c)))].sort(),
    [apps, builtInApps],
  );
  const ranked = useMemo(() => {
    // Ranked by the published nightly score; unscored (new) apps follow by name.
    const rankOf = (id: string) => scores.get(id)?.rank ?? Number.MAX_SAFE_INTEGER;
    return [...(apps ?? [])].sort((a, b) => rankOf(a.id) - rankOf(b.id) || a.name.localeCompare(b.name));
  }, [apps, scores]);
  const rising = useMemo(() => (apps ?? []).filter((a) => scores.get(a.id)?.is_new), [apps, scores]);

  // A failed read keeps whatever is already listed; only an empty store turns
  // into the failed state, so a bad refresh never blanks the list.
  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    const rows = await fetchListedApps().catch(() => null);
    if (!mounted.current) return;
    if (rows) {
      setApps(rows);
      setFailed(false);
    } else {
      setFailed(true);
      setApps((prev) => prev ?? []);
    }
    setRefreshing(false);
  }, []);

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  const retry = () => {
    setApps(null);
    void load();
  };

  const open = useCallback(
    (slug: string) => navigation.navigate(ScreenNames.MiniApp, { slug, from: "store" }),
    [navigation],
  );
  const listed = (app: MiniAppListing): WallApp => ({
    key: app.id,
    name: app.name,
    blurb: app.subtitle ?? app.domain,
    art: app.icon_url,
    verified: app.tier === "verified",
    open: () => open(app.slug),
  });
  const wall: WallApp[] = [
    // The built-in apps answer to search and the category tabs like any other app.
    ...builtInApps
      .filter((a) => inTab(a.category) && (!q || a.search.includes(q)))
      .map((a) => ({ key: a.slug, name: a.title, blurb: a.tagline, art: a.art, wide: true, open: a.open })),
    ...ranked
      .filter((a) => inTab(a.category) && (!q || [a.name, a.subtitle, a.description, a.domain].some((v) => v?.toLowerCase().includes(q))))
      .map(listed),
  ];
  const build = () => openInApp(`${WEBSITE_LINK}/apps/dev`);
  return (
    <View className="bg-theme-background" style={styles.screen}>
      <ScreenHeader
        title={t("miniApps.store.title")}
        rightContent={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("miniApps.store.buildCta")}
            onPress={build}
            hitSlop={6}
            style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
          >
            <Icon name="CodeXml" size={18} color="#FFFFFF" />
          </Pressable>
        }
      />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<DeHubRefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor="#ffffff" />}
      >
        <View style={[styles.search, styles.gutter]}>
          <SceneGlass radius={12} />
          <Icon name="Search" size={16} color="#A1A1AA" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t("miniApps.store.search")}
            placeholderTextColor="#A1A1AA"
            accessibilityLabel={t("miniApps.store.search")}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.searchInput}
          />
        </View>

        {categories.length > 0 ? (
          <ScenePane pinned><GlowTabs
            style={styles.tabs}
            tabs={["all", ...categories].map((c) => ({
              id: c,
              label: c === "all" ? t("miniApps.store.all") : t(`miniApps.category.${c}`),
            }))}
            value={category}
            onChange={setCategory}
          /></ScenePane>
        ) : null}

        {!query && category === "all" && added.length > 0 ? (
          <PageSection eyebrow={t("miniApps.store.yourApps")}>
            <View style={styles.list}>
            {added.map((row) =>
              row.miniapp_apps ? (
                <View key={row.app_id} style={styles.row}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={row.miniapp_apps.name}
                    onPress={() => open(row.miniapp_apps!.slug)}
                    style={styles.addedMain}
                  >
                    {row.miniapp_apps.icon_url ? (
                      <Image source={{ uri: row.miniapp_apps.icon_url }} style={styles.icon} />
                    ) : (
                      <View style={[styles.icon, styles.iconFallback]} />
                    )}
                    <View style={styles.rowText}>
                      <Text numberOfLines={1} style={styles.name}>{row.miniapp_apps.name}</Text>
                      <Text style={styles.subtitle}>
                        {row.notifications_on ? t("miniApps.store.notificationsOn") : row.miniapp_apps.domain}
                      </Text>
                    </View>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void remove(row.miniapp_apps!.slug)}
                    style={styles.removeButton}
                  >
                    <Text style={styles.removeLabel}>{t("miniApps.store.remove")}</Text>
                  </Pressable>
                </View>
              ) : null,
            )}
            </View>
          </PageSection>
        ) : null}

        {!query && category === "all" && rising.length > 0 ? (
          <PageSection eyebrow={t("miniApps.store.rising")}>
            <CoverWall apps={rising.map(listed)} />
          </PageSection>
        ) : null}

        {wall.length > 0 ? (
          <PageSection>
            <CoverWall apps={wall} />
          </PageSection>
        ) : null}

        {apps !== null && wall.length === 0 ? (
          <Text style={styles.intro}>{t("miniApps.store.noMatch")}</Text>
        ) : null}

        {apps === null ? (
          <PageContentSkeleton style={{ marginTop: 24 }} />
        ) : apps.length === 0 && failed ? (
          <PageSection>
            <PageEmpty
              title={t("common.failedToLoad")}
              action={<KitButton label={t("common.retry")} onPress={retry} />}
            />
          </PageSection>
        ) : null}
      </ScrollView>
      <DeHubRefreshMark refreshing={refreshing} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingTop: 4, gap: 8 },
  gutter: { marginHorizontal: 16 },
  intro: { color: "#A1A1AA", fontSize: 12, lineHeight: 18, paddingHorizontal: 16 },
  list: { gap: 14 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  headerButton: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.85 },
  icon: { width: 52, height: 52, borderRadius: 12 },
  tabs: { marginHorizontal: 4 },
  wall: { flexDirection: "row", flexWrap: "wrap", columnGap: WALL_GAP, rowGap: 20 },
  cover: { aspectRatio: 16 / 9, borderRadius: 16, overflow: "hidden", backgroundColor: "#18181B", alignItems: "center", justifyContent: "center" },
  coverDim: { backgroundColor: "rgba(0,0,0,0.5)" },
  coverIcon: { width: 56, height: 56, borderRadius: 14 },
  coverEdge: { borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)" },
  caption: { paddingHorizontal: 4, paddingTop: 10, gap: 2 },
  iconFallback: { backgroundColor: "#27272A", alignItems: "center", justifyContent: "center" },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: 4 },
  name: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", flexShrink: 1 },
  subtitle: { color: "#A1A1AA", fontSize: 12 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
  },
  addedMain: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 },
  removeButton: { borderRadius: 8, backgroundColor: "rgba(255,255,255,0.12)", paddingHorizontal: 12, paddingVertical: 6 },
  removeLabel: { color: "#E4E4E7", fontSize: 12, fontWeight: "600" },
  searchInput: { flex: 1, height: 40, color: "#FFFFFF", fontSize: 14 },
});
