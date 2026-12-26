/**
 * StagesChart — stages on the Music feed, as a chart
 * ==================================================
 * Live now, upcoming, most listened and most recent, built on ChartShelf
 * like the other Music shelves. Port of web's `StagesChart`.
 *
 * @module components/Music/StagesChart
 */

import React, { useCallback, useMemo, useRef, useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useNavigation } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";

import Icon from "../ui/Icon";
import Avatar from "../common/Avatar";
import { useStages } from "../../context/StageContext";
import { useStagesFailed, useStagesLoading } from "../../hooks/useStages";
import { storedAvatarSources } from "../../libs/misc";
import StageCoverArt from "../Stages/StageCoverArt";
import { ScheduledStageCard, formatStageDate } from "../Stages/StageCards";
import { ScreenNames } from "../../navigation/ScreenNames";
import { supabase } from "../../services/supabase";
import ChartShelf from "./ChartShelf";
import { useChartSearch } from "../../hooks/useChartSearch";
import { STAGE_FIELDS, searchStageRecordings, type RankedStage } from "../../libs/stage-search";
import { StageCard, styles } from "./StagesCarousel";
import { PersonName } from "../../components/common/PersonName";
import { someone } from "../../libs/person-name";

type StagesChartSort = "live" | "upcoming" | "listened" | "recent";

const NO_STAGES: RankedStage[] = [];
const noop = () => {};

/** Ended stages with the most listens. StageProvider only keeps the newest. */
function useMostListenedStages(enabled: boolean) {
  return useQuery({
    queryKey: ["music-stages-most-listened"],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("audio_spaces")
        .select(STAGE_FIELDS)
        .eq("status", "ended")
        .order("total_listens", { ascending: false, nullsFirst: false })
        .limit(20);
      if (error) throw error;
      return (data as unknown as RankedStage[]) || [];
    },
  });
}

/** A finished stage in the chart: its poster, and a tap opens the recording. */
const RecordedPanel: React.FC<{ space: RankedStage }> = ({ space }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => navigation.navigate(ScreenNames.StageRecording, { spaceId: space.id, space })}
      style={[styles.card, styles.cardWide]}
    >
      <StageCoverArt uri={space.cover_image_url} title={space.title} stage={space} />
      <View style={styles.cardBody}>
        <View style={styles.hostRow}>
          <Avatar
            {...storedAvatarSources(space.host_avatar, space.host_wallet_address, 40)}
            size={40}
            name={space.host_username || space.host_wallet_address}
            borderWidth={2}
            borderColor="rgba(255,255,255,0.2)"
          />
          <View style={styles.hostText}>
            <Text style={styles.hostedBy}>{t("stages.hostedBy")}</Text>
            <Text style={styles.hostName} numberOfLines={1}><PersonName handle address={space.host_wallet_address} person={{ username: space.host_username }} /></Text>
          </View>
          <Icon name="Play" size={18} color="#fff" />
        </View>
        <Text style={styles.title} numberOfLines={2}>{space.title}</Text>
      </View>
    </TouchableOpacity>
  );
};

/**
 * Stages as a chart, like the audio one: live now, upcoming, most listened
 * and most recent. Opens on Live when something is on, else Upcoming, else
 * Most listened.
 */
const StagesChart: React.FC = () => {
  const { t } = useTranslation();
  const { liveSpaces, scheduledSpaces, pastSpaces, refreshSpaces, openModal, joinSpace, guestListenSpace, currentSpace } = useStages();
  const fallback: StagesChartSort = liveSpaces.length ? "live" : scheduledSpaces.length ? "upcoming" : "listened";
  const [picked, setPicked] = useState<StagesChartSort | null>(null);
  const sort = picked ?? fallback;
  const mostListened = useMostListenedStages(sort === "listened");

  const joiningRef = useRef(false);
  const currentId = currentSpace?.id;
  const openStage = useCallback(
    async (id: string) => {
      if (currentId === id) {
        openModal("live");
        return;
      }
      if (joiningRef.current) return;
      joiningRef.current = true;
      try {
        if ((await joinSpace(id)) || (await guestListenSpace(id))) openModal("live");
        else openModal("browse");
      } finally {
        joiningRef.current = false;
      }
    },
    [currentId, joinSpace, guestListenSpace, openModal],
  );

  const spaces: RankedStage[] = useMemo(() => {
    if (sort === "live") return liveSpaces;
    if (sort === "upcoming") return scheduledSpaces;
    if (sort === "listened") return mostListened.data ?? [];
    return pastSpaces;
  }, [sort, liveSpaces, scheduledSpaces, pastSpaces, mostListened.data]);

  // Search covers every stage: live and upcoming rooms are all loaded already,
  // recordings are searched on the server.
  const [search, setSearch] = useState("");
  const found = useChartSearch("stages", search, searchStageRecordings);
  const term = search.trim().toLocaleLowerCase();
  // The hook hands back a fresh [] while it has nothing; keep one identity.
  const foundItems = found.items.length ? found.items : NO_STAGES;
  const otherMatches: RankedStage[] = useMemo(
    () => term.length >= 2
      ? [...liveSpaces, ...scheduledSpaces, ...foundItems].filter(space => `${space.title} ${space.description ?? ""} ${space.host_username ?? ""}`.toLocaleLowerCase().includes(term))
      : NO_STAGES,
    [term, liveSpaces, scheduledSpaces, foundItems],
  );

  // Rows are built once per list, not once per render: each subtitle formats a
  // date, and the stage context re-renders this on every reaction in a room.
  const { rows, moreRows } = useMemo(() => {
    const subtitle = (space: RankedStage) => {
      const host = space.host_username ? `@${space.host_username}` : someone();
      if (space.status === "live") return [host, t("music.listeningCount", { count: Math.max(1, (space.speaker_count || 1) + (space.listener_count || 0)) })].join(" · ");
      if (space.status === "scheduled") return [host, formatStageDate(space.scheduled_at)].filter(Boolean).join(" · ");
      if ((sort === "listened" || !spaces.includes(space)) && space.total_listens) return [host, t("audioPost.listens", { count: space.total_listens })].join(" · ");
      return [host, formatStageDate(space.ended_at)].filter(Boolean).join(" · ");
    };

    const stageRow = (space: RankedStage) => ({
      id: space.id,
      title: space.title,
      subtitle: subtitle(space),
      thumb: space.cover_image_url || undefined,
      face: { ...storedAvatarSources(space.host_avatar, space.host_wallet_address, 44), name: space.host_username || undefined },
    });

    return { rows: spaces.map(stageRow), moreRows: otherMatches.map(stageRow) };
  }, [spaces, otherMatches, sort, t]);

  const sorts = useMemo<{ value: StagesChartSort; label: string }[]>(
    () => [
      { value: "live", label: t("music.stagesLive", { defaultValue: "Live now" }) },
      { value: "upcoming", label: t("music.upcoming", { defaultValue: "Upcoming" }) },
      { value: "listened", label: t("music.mostListened", { defaultValue: "Most listened" }) },
      { value: "recent", label: t("music.recentStages", { defaultValue: "Recent" }) },
    ],
    [t],
  );

  const renderSelected = useCallback(
    (id: string) => {
      const space = spaces.find(item => item.id === id) || otherMatches.find(item => item.id === id);
      if (!space) return null;
      if (space.status === "live") return <StageCard space={space} wide onPress={() => { void openStage(space.id); }} />;
      if (space.status === "scheduled") return <ScheduledStageCard space={space} isMine={false} onStart={noop} onCancel={noop} />;
      return <RecordedPanel space={space} />;
    },
    [spaces, otherMatches, openStage],
  );

  const liveCount = liveSpaces.length || undefined;
  const searchingMore = found.isSearching;
  const stagesLoading = useStagesLoading();
  const stagesFailed = useStagesFailed();
  const loading = sort === "listened" ? mostListened.isLoading : stagesLoading && !spaces.length;
  const refetchListened = mostListened.refetch;
  const retry = sort === "listened"
    ? (mostListened.isLoadingError ? refetchListened : undefined)
    : stagesFailed ? refreshSpaces : undefined;

  // One element until something the chart shows changes, so a reaction or a
  // speaker update in the room you are in does not rebuild the whole chart.
  return useMemo(
    () => (
      <ChartShelf
        icon="Mic"
        title={t("nav.stages")}
        count={liveCount}
        sorts={sorts}
        sort={sort}
        onSort={setPicked}
        rows={rows}
        search={search}
        onSearchChange={setSearch}
        moreRows={moreRows}
        searchingMore={searchingMore}
        loading={loading}
        onRetry={retry}
        emptyText={t("music.noStages", { defaultValue: "No stages here yet" })}
        thumbs="square"
        renderSelected={renderSelected}
      />
    ),
    [t, liveCount, sorts, sort, rows, search, moreRows, searchingMore, loading, retry, renderSelected],
  );
};

export default React.memo(StagesChart);
