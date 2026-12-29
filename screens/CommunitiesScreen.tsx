import { useAppTheme } from "../context/ThemeContext";
import { useRouteBusy } from "../context/RouteBusyContext";
import { useFlatStyles } from "../components/page/openPage";
import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from '../hooks/useSearchFieldMaterial';
import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
} from "react-native";

import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import Animated from "react-native-reanimated";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import ScreenHeader from "../components/ScreenHeader";
import { CleanWords } from "../components/page/CleanWords";
import { CollapsibleHeader } from "../components/common/CollapsibleHeader";
import { UnderHeader } from "../components/common/UnderHeader";
import { useCollapsibleScreen } from "../hooks/useCollapsibleScreen";
import { useGroupDirectory, type GroupSort } from "../hooks/useGroupDirectory";
import CommunityCard from "../components/Communities/CommunityCard";
import { CommunityTile, CommunityTilesLoading } from "../components/Communities/CommunityTile";
import CreateCommunitySheet from "../components/Communities/CreateCommunitySheet";
import Icon from "../components/ui/Icon";
import { PageEmpty, PageTabs, ScenePane, useSideGap } from "../components/page/PageKit";
import LoadErrorState from "../components/ui/LoadErrorState";
import { theme } from "../theme";
import { useUser, useAuthState, useAuthActions } from "../context/AuthContext";
import {
  discoverCommunities,
  getCommunityActivityScores,
  getUserCommunities,
} from "../services/communities.service";
import type { Community, UserCommunityRow } from "../types/community";
import { ScreenNames } from "../navigation/ScreenNames";
import { wallRows } from "../components/common/RowWall";
import { SceneGlass } from "../components/page/tileGlass";

type SortMode = "top" | "new" | "hot";

// What the page last showed, kept for the session. Opening it again draws
// the list at once and refreshes behind it (a join or a new community made
// meanwhile lands with that refresh), instead of a skeleton every time.
type Shown = {
  wallet: string;
  discover: Community[];
  scores: Record<string, number>;
  mine: UserCommunityRow[];
};
let lastShown: Shown | null = null;

type Row = Community & { _section?: string; _role?: string; _beside?: Row };
const NO_ROWS: Row[] = [];
const TOP_GAP = <View style={{ height: 12 }} />;
const shownFor = (wallet: string): Shown | null => (lastShown && lastShown.wallet === wallet ? lastShown : null);

const CommunitiesScreen: React.FC = () => {
  const searchMaterial = useSearchFieldMaterial(true);
  const { openRow } = useFlatStyles();
  const { t } = useTranslation();
  const { headerProps, underProps, listProps, refreshOffset } = useCollapsibleScreen('communities');
  const navigation = useNavigation<any>();
  const user = useUser() as any;
  const { isSignedIn } = useAuthState();
  const { requireAuth } = useAuthActions();
  const walletAddress = user?.address || user?.walletAddress || "";

  const [search, setSearch] = useSurfaceDraft("screens/CommunitiesScreen.tsx:search", "");
  const [section, setSection] = useState<"communities" | "groups">("communities");
  const [groupSort, setGroupSort] = useState<GroupSort>("trending");
  const appTheme = useAppTheme();
  const colourful = appTheme.themeChoice === "colourful";
  const showGroups = section === "groups";
  const { groups, favorites, toggle, directory, settling, refresh } = useGroupDirectory(showGroups, walletAddress, groupSort, search);
  const [sortMode, setSortMode] = useState<SortMode>("top");
  const [userRows, setUserRows] = useState<UserCommunityRow[]>(() => shownFor(walletAddress)?.mine ?? []);
  const [allCommunities, setAllCommunities] = useState<Community[]>(() => shownFor(walletAddress)?.discover ?? []);
  const [activityScores, setActivityScores] = useState<Record<string, number>>(() => shownFor(walletAddress)?.scores ?? {});
  const [loading, setLoading] = useState(() => !shownFor(walletAddress));
  const [loadError, setLoadError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const [discover, scores, mine] = await Promise.all([
        discoverCommunities(),
        getCommunityActivityScores(),
        walletAddress ? getUserCommunities(walletAddress) : Promise.resolve([]),
      ]);
      lastShown = { wallet: walletAddress, discover, scores, mine };
      setAllCommunities(discover);
      setActivityScores(scores);
      setUserRows(mine);
      setLoadError(false);
    } catch {
      // Keep previous data; the flag only surfaces when there is none to show.
      setLoadError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [walletAddress]);

  useEffect(() => {
    const kept = shownFor(walletAddress);
    if (kept) {
      setAllCommunities(kept.discover);
      setActivityScores(kept.scores);
      setUserRows(kept.mine);
      setLoading(false);
    } else {
      setLoading(true);
    }
    load();
  }, [load, walletAddress]);

  const userCommunityIds = useMemo(() => new Set(userRows.map((r) => r.community_id)), [userRows]);
  const roleMap = useMemo(() => {
    const map: Record<string, string> = {};
    userRows.forEach((r) => {
      map[r.community_id] = r.role;
    });
    return map;
  }, [userRows]);

  const myCommunities = useMemo(() => {
    return userRows
      .filter((m) => m.communities?.id)
      .map((m) => ({ ...m.communities, _role: m.role } as Community & { _role: string }));
  }, [userRows]);

  const otherCommunities = useMemo(() => {
    const list = allCommunities.filter((c) => !userCommunityIds.has(c.id));
    if (sortMode === "new") {
      return [...list].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );
    }
    if (sortMode === "hot") {
      return [...list].sort((a, b) => {
        const sa = (a.member_count || 0) + (activityScores[a.id] || 0);
        const sb = (b.member_count || 0) + (activityScores[b.id] || 0);
        return sb - sa;
      });
    }
    return list;
  }, [allCommunities, userCommunityIds, sortMode, activityScores]);

  const filterBySearch = useCallback(
    <T extends Community>(list: T[]) =>
      search.trim()
        ? list.filter((c) => c.name.toLowerCase().includes(search.toLowerCase()))
        : list,
    [search],
  );

  const flatData = useMemo(() => {
    const sortedMine = [...myCommunities].sort((a, b) => {
      if (a._role === "owner" && b._role !== "owner") return -1;
      if (a._role !== "owner" && b._role === "owner") return 1;
      return 0;
    });
    const mine = filterBySearch(sortedMine);
    const others = filterBySearch(otherCommunities);
    const out: Row[] = [];
    if (mine.length) {
      mine.forEach((c) => out.push({ ...c, _section: t("communities.myCommunities", "My communities"), _role: c._role }));
    }
    if (others.length) {
      others.forEach((c) => out.push({ ...c, _section: mine.length ? t("communities.discover", "Discover") : undefined, _role: roleMap[c.id] }));
    }
    return out;
  }, [myCommunities, otherCommunities, filterBySearch, roleMap, t]);

  // The page's first frame holds no rows, so the slide in starts at the tap:
  // a list kept from the last visit is drawn straight after, while it runs.
  const communities = useDeferredValue(flatData, NO_ROWS);
  const listed: Row[] = showGroups ? groups : communities;
  // Scroller draws communities as tiles, two to a row, each section on its own.
  const tiles = !showGroups && appTheme.theme === "scroller";
  const side = useSideGap();
  const rows = useMemo<Row[]>(() => {
    if (!tiles) return listed;
    const out: Row[] = [];
    for (const row of listed) {
      const last = out[out.length - 1];
      if (last && !last._beside && last._section === row._section) out[out.length - 1] = { ...last, _beside: row };
      else out.push(row);
    }
    return out;
  }, [tiles, listed]);
  const filling = !showGroups && rows.length === 0 && flatData.length > 0;
  const listLoading = showGroups ? directory.isLoading || settling : loading || filling;
  useRouteBusy(listLoading);
  const listError = showGroups ? directory.isError : loadError;

  const openCommunity = (slug: string) => {
    navigation.navigate(ScreenNames.CommunityDetail, { slug });
  };

  const handleCreate = () => {
    requireAuth(() => setCreateOpen(true));
  };

  const createButton = isSignedIn ? (
    <TouchableOpacity
      onPress={handleCreate}
      accessibilityRole="button"
      accessibilityLabel={t("communities.create")}
      className="items-center justify-center"
      style={{ width: 36, height: 36, borderRadius: 10 }}
    >
      <Icon name="Plus" size={18} color="#FFFFFF" />
    </TouchableOpacity>
  ) : undefined;

  const headerControls = (
    <View>
      <View className="flex-row items-center border border-white/10 bg-white/5 rounded-xl px-3 mb-3" style={searchMaterial.surface}>
        <SceneGlass />
        <Icon name="Search" size={18} color="#A1A1AA" />
        <TextInput
          className="flex-1 text-white py-3 px-2 text-sm"
          placeholder={showGroups ? t("messagesTabs.groups") : t("communities.searchPlaceholder")}
          placeholderTextColor="#8B8D90"
          value={search}
          onChangeText={setSearch}
          style={SEARCH_INPUT_CLEAR}
          onFocus={searchMaterial.onFocus}
          onBlur={searchMaterial.onBlur}
        />
      </View>
    </View>
  );

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      <UnderHeader {...underProps}><Animated.FlatList
        key={section}
        {...listProps({ paddingHorizontal: tiles ? 8 : side })}
        data={listLoading ? NO_ROWS : rows}
        keyExtractor={(item) => item.id}
        initialNumToRender={8}
        maxToRenderPerBatch={6}
        windowSize={9}
        // Keep result taps usable while the header search has focus; the first tap
        // on a result only dismissed the keyboard.
        keyboardShouldPersistTaps="handled"
        removeClippedSubviews={false}
        // The first row stands clear of the line under the tabs.
        ListHeaderComponent={TOP_GAP}
        refreshControl={
          <DeHubRefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              if (showGroups) {
                void refresh().finally(() => setRefreshing(false));
              } else {
                load();
              }
            }}
            tintColor={theme.colors.accent}
            progressViewOffset={refreshOffset}
          />
        }
        ListEmptyComponent={
          // While loading, the page is already its real self (header, search,
          // tabs) with card shapes where the communities will land.
          listLoading ? (
            <View accessibilityLabel={t("common.loading", "Loading")}>
              {tiles ? <CommunityTilesLoading /> : [0, 1, 2, 3, 4].map((i) => (
                <View key={i} className="flex-row items-center bg-theme-neutrals-800 rounded-xl p-3 mb-2" style={[{ opacity: 0.6 }, openRow]}>
                  <View className="bg-theme-neutrals-700 rounded-xl" style={{ width: 48, height: 48 }} />
                  <View className="flex-1 ml-3">
                    <View className="bg-theme-neutrals-700 rounded" style={{ height: 12, width: "55%", marginBottom: 8 }} />
                    <View className="bg-theme-neutrals-700 rounded" style={{ height: 10, width: "80%" }} />
                  </View>
                </View>
              ))}
            </View>
          ) : listError ? (
            <LoadErrorState art="communities" onRetry={() => {
                    if (showGroups) { void directory.refetch(); return; }
                    setLoading(true);
                    load();
                  }} />
          ) : (
            <PageEmpty icon="communities" title={showGroups ? t("filters.noMatches") : t("communities.noCommunities")} />
          )
        }
        renderItem={wallRows(({ item, index }) => {
          if (showGroups) {
            const starred = favorites.includes(item.id);
            return (
              <View className="flex-row items-center" style={colourful ? {
                marginBottom: 8, borderRadius: 18, borderWidth: 1,
                borderColor: starred ? "#ba8b48" : "#56458a",
                backgroundColor: starred ? "#302044" : "#251d4a",
                boxShadow: starred
                  ? "inset 0 1px 0 rgba(255,216,117,0.16), 0 4px 12px rgba(10,6,35,0.28)"
                  : "inset 0 1px 0 rgba(255,255,255,0.07), 0 3px 9px rgba(10,6,35,0.24)",
              } : undefined}>
                <View className="flex-1">
                  <CommunityCard
                    grouped
                    community={item}
                    role={roleMap[item.id]}
                    onPress={() => navigation.navigate(ScreenNames.CommunityDetail, { slug: item.slug, tab: "chat" })}
                  />
                </View>
                <TouchableOpacity
                  onPress={() => toggle(item.id)}
                  accessibilityRole="togglebutton"
                  accessibilityState={{ checked: starred }}
                  accessibilityLabel={t(starred ? "music.radioRemoveFavorite" : "music.radioAddFavorite", { name: item.name })}
                  style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
                >
                  <Icon name="Star" size={20} color={starred ? "#EAB308" : "#A1A1AA"} fill={starred ? "#EAB308" : "none"} />
                </TouchableOpacity>
              </View>
            );
          }
          const showSection =
            !!item._section && (index === 0 || rows[index - 1]?._section !== item._section);
          return (
            <View>
              {showSection && (
                <Text className="text-zinc-400 text-xs font-semibold mb-2 mt-2">
                  {item._section}
                </Text>
              )}
              {tiles ? (
                <View style={{ flexDirection: "row", gap: 8, marginBottom: 16 }}>
                  {[item, item._beside].map((one, side) => (
                    <View key={side} style={{ flex: 1, minWidth: 0 }}>
                      {one ? <CommunityTile community={one} role={one._role} onPress={() => openCommunity(one.slug)} /> : null}
                    </View>
                  ))}
                </View>
              ) : (
                <CommunityCard
                  community={item}
                  role={item._role}
                  onPress={() => openCommunity(item.slug)}
                />
              )}
            </View>
          );
        }, "communities")}
      /></UnderHeader>
      {/* After the list, not before it: the header floats over the content and
          Android decides draw order by sibling order. */}
      <CollapsibleHeader {...headerProps}>
        <ScreenHeader
          icon="communities"
          title={t("communities.title")}
          rightContent={createButton}
          tabs={
            <PageTabs
              value={section}
              onChange={setSection}
              tabs={[
                { id: "communities", label: t("communities.title") },
                { id: "groups", label: t("messagesTabs.groups") },
              ]}
            />
          }
        >
          {headerControls}
        </ScreenHeader>
        {/* Sort words sit under the pill, always in view, as on web. */}
        <ScenePane pinned><View className="bg-theme-neutrals-900" style={{ paddingTop: 2 }}>
          {showGroups ? (
            <CleanWords<GroupSort>
              value={groupSort}
              onChange={setGroupSort}
              items={[
                { id: "trending", label: t("explorePage.trending") },
                { id: "new", label: t("communities.sort.new") },
                { id: "favorites", label: t("nav.groups.favorites") },
              ]}
            />
          ) : (
            <CleanWords<SortMode>
              value={sortMode}
              onChange={setSortMode}
              items={(["top", "new", "hot"] as SortMode[]).map((mode) => ({ id: mode, label: mode === "hot" ? t("explorePage.trending") : t(`communities.sort.${mode}`) }))}
            />
          )}
        </View></ScenePane>
      </CollapsibleHeader>
      <CreateCommunitySheet
        visible={createOpen}
        walletAddress={walletAddress}
        onClose={() => setCreateOpen(false)}
        onCreated={(c) => openCommunity(c.slug)}
      />
      <DeHubRefreshMark refreshing={refreshing} topInset={refreshOffset} />
    </View>
  );
};

export default CommunitiesScreen;
