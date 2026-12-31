/**
 * Every duet, stitch or reaction made from one video, newest first. The app
 * side of web's /app/post/:id/duets, /app/post/:id/reactions and the
 * Stitches sheet; the two web paths deep-link here on their tab.
 */
import { MenuViewport } from "../components/Chat/MenuViewport";
import LoadErrorState from "../components/ui/LoadErrorState";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, View } from "react-native";
import { useRoute, type RouteProp } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import ScreenHeader from "../components/ScreenHeader";
import { PageEmpty, PageTabs } from "../components/page/PageKit";
import FeedCard from "../components/Home/FeedCard";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { useFeedCardVisibility } from "../hooks/useFeedCardVisibility";
import { getNFT } from "../services/nft.service";
import { listRemixLinks, type RemixKind } from "../services/remix-links.service";
import { ScreenNames } from "../navigation/ScreenNames";
import { TAB_BAR_PAGE_END } from "../navigation/tabBarPageEnd";
import type { AppStackParamList } from "../navigation/types";
import { PAGE_LEAD } from "../libs/pageLead";

type Route = RouteProp<AppStackParamList, ScreenNames.RemixList | ScreenNames.RemixReactions>;

const TABS: RemixKind[] = ["duet", "stitch", "react"];

interface Row { key: string; item: any }

async function loadPage(tokenId: string, kind: RemixKind, page: number): Promise<{ rows: Row[]; hasMore: boolean }> {
  const { links, hasMore } = await listRemixLinks(tokenId, kind, page);
  const rows = await Promise.all(links.map(async (link): Promise<Row | null> => {
    const id = link.remixTokenId ?? link.streamTokenId;
    if (id == null) return null;
    try {
      const res = await getNFT(id, { allowAnonymous: true });
      const item = res?.result;
      return item ? { key: `${link.id}`, item } : null;
    } catch {
      // A remix whose post is gone or hidden drops out of the list.
      return null;
    }
  }));
  return { rows: rows.filter((row): row is Row => !!row), hasMore };
}

export default function RemixListScreen() {
  const { t } = useTranslation();
  const route = useRoute<Route>();
  const tokenId = String(route.params?.tokenId ?? "");
  const startKind: RemixKind = route.name === ScreenNames.RemixReactions ? "react" : (route.params as any)?.kind ?? "duet";
  const [kind, setKind] = useState<RemixKind>(startKind);
  const [rows, setRows] = useState<Row[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);

  const valid = /^[1-9]\d{0,14}$/.test(tokenId);

  const load = useCallback(async (nextKind: RemixKind, nextPage: number) => {
    const id = ++request.current;
    if (nextPage === 0) { setLoading(true); setFailed(false); } else setLoadingMore(true);
    try {
      const result = await loadPage(tokenId, nextKind, nextPage);
      if (id !== request.current) return;
      setRows((prev) => (nextPage === 0 ? result.rows : [...prev, ...result.rows]));
      setHasMore(result.hasMore);
      setPage(nextPage);
    } catch {
      if (id === request.current && nextPage === 0) setFailed(true);
    } finally {
      if (id === request.current) { setLoading(false); setLoadingMore(false); }
    }
  }, [tokenId]);

  useEffect(() => {
    if (!valid) { setLoading(false); return; }
    setRows([]);
    void load(kind, 0);
  }, [kind, load, valid]);

  const keyExtractor = useCallback((row: any) => String(row.key), []);
  const { viewabilityConfig, onViewableItemsChanged, isItemVisible, isItemAutoplayActive, visibilityExtraData } = useFeedCardVisibility(keyExtractor);

  const renderItem = useCallback(({ item: row }: { item: Row }) => (
    <View className="px-4 mb-3">
      <FeedCard item={row.item} isVisible={isItemVisible(row.key)} isAutoplayActive={isItemAutoplayActive(row.key)} />
    </View>
  ), [isItemVisible, isItemAutoplayActive]);

  const tabLabel = (tab: RemixKind) =>
    tab === "duet" ? t("duet.pageHeading", { defaultValue: "Duets" })
      : tab === "stitch" ? t("remixLinks.stitch.listTitle", { defaultValue: "Stitches" })
        : t("reactions.heading", { defaultValue: "Reactions" });

  const empty = useMemo(() => {
    if (loading) return null;
    if (valid && failed) return <LoadErrorState art="videos" onRetry={() => load(kind, 0)} />;
    const text = !valid ? t("duet.notFound", { defaultValue: "This video is not available." })
        : kind === "duet" ? t("duet.empty", { defaultValue: "No duets yet." })
          : kind === "stitch" ? t("remixLinks.stitch.listEmpty", { defaultValue: "No stitches yet." })
            : t("reactions.empty", { defaultValue: "No reactions yet." });
    return (
      <PageEmpty icon="videos" title={text} />
    );
  }, [loading, valid, failed, kind, load, t]);

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      <ScreenHeader
        title={tabLabel(kind)}
        tabs={<PageTabs value={kind} onChange={setKind} tabs={TABS.map((tab) => ({ id: tab, label: tabLabel(tab) }))} />}
      />
      {loading ? (
        <PageContentSkeleton count={8} />
      ) : (
        <MenuViewport>
        <FlatList
          key={kind}
          data={rows}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          windowSize={7}
          maxToRenderPerBatch={4}
          initialNumToRender={4}
          viewabilityConfig={viewabilityConfig}
          onViewableItemsChanged={onViewableItemsChanged}
          extraData={visibilityExtraData}
          onEndReached={() => { if (hasMore && !loadingMore) void load(kind, page + 1); }}
          onEndReachedThreshold={PAGE_LEAD}
          ListEmptyComponent={empty}
          ListFooterComponent={loadingMore ? <PageContentSkeleton section count={1} style={{ paddingVertical: 12 }} /> : <View className="h-6" />}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: TAB_BAR_PAGE_END, paddingTop: 8 }}
        />
        </MenuViewport>
      )}
    </View>
  );
}
