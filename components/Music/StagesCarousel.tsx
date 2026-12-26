/**
 * StagesCarousel — live stages on the Music feed
 * ==============================================
 * Port of web's `components/app/music/StagesCarousel`. Reads the live list
 * from StageProvider's single fetch rather than querying `audio_spaces` again.
 * A card joins that room and opens the live stage, the same way the Stages
 * screen does; See all and the empty state open the Stages hub.
 *
 * Kept in its own memoised component on purpose: the stage context value churns
 * on every floating reaction and participant update, and the Music feed is one
 * of six pager pages that all stay mounted.
 *
 * @module components/Music/StagesCarousel
 */

import React, { useCallback, useMemo, useRef } from "react";
import PageContentSkeleton from "../common/PageContentSkeleton";
import LoadErrorState from "../ui/LoadErrorState";
import { FlatList, StyleSheet, Text, TouchableOpacity, View, type ListRenderItem } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import { useTranslation } from "react-i18next";

import Icon from "../ui/Icon";
import Avatar from "../common/Avatar";
import { useStages } from "../../context/StageContext";
import { useHorizontalScrollGuard } from "../../context/PagerGestureContext";
import { storedAvatarSources } from "../../libs/misc";
import { useStagesFailed, useStagesLoading, type AudioSpace } from "../../hooks/useStages";
import { FEED_SIDE } from "../Home/feedLayout";
import SectionHeader from "./SectionHeader";
import StageCoverArt from "../Stages/StageCoverArt";

import { formatCount } from '../../libs/format-count';
import { someone } from "../../libs/person-name";
import { wallRows } from "../common/RowWall";
export const StageCard: React.FC<{ space: AudioSpace; onPress: () => void; wide?: boolean }> = ({ space, onPress, wide = false }) => {
  const { t } = useTranslation();
  const heads = Math.max(1, (space.speaker_count || 1) + (space.listener_count || 0));
  const host = space.host_username || someone();

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={[styles.card, wide && styles.cardWide]}>
      {/* The host's cover, or the stage's generated poster when there is none. */}
      <StageCoverArt uri={space.cover_image_url} title={space.title} stage={space} />
      <View style={styles.cardBody}>
      <View style={styles.topRow}>
        <View style={styles.liveChip}>
          <View style={styles.liveDot} />
          <Text style={styles.liveText}>{t("stages.live")}</Text>
        </View>
        <View style={styles.headRow}>
          <Icon name="Users" size={13} color="rgba(255,255,255,0.5)" />
          <Text style={styles.headText}>{formatCount(heads)}</Text>
        </View>
      </View>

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
          <Text style={styles.hostName} numberOfLines={1}>
            @{host}
          </Text>
        </View>
      </View>

      <Text style={styles.title} numberOfLines={2}>
        {space.title}
      </Text>
      {!!space.description && (
        <Text style={styles.desc} numberOfLines={1}>
          {space.description}
        </Text>
      )}
      </View>
    </TouchableOpacity>
  );
};

// One card of the rail. Memoised with a stable press handler so the rail's
// cards (cover art, avatar) are not rebuilt each time the stage context moves.
const CarouselCard = React.memo(function CarouselCard({ space, onOpen }: { space: AudioSpace; onOpen: (id: string) => Promise<void> }) {
  const id = space.id;
  const onPress = useCallback(() => { void onOpen(id); }, [onOpen, id]);
  return <StageCard space={space} onPress={onPress} />;
});

const stageKey = (item: AudioSpace) => item.id;

const StagesCarousel: React.FC = () => {
  const { t } = useTranslation();
  const { liveSpaces, openModal, joinSpace, guestListenSpace, currentSpace, refreshSpaces } = useStages();
  const failed = useStagesFailed();
  const loading = useStagesLoading();
  const scrollGuard = useHorizontalScrollGuard();

  const openStages = useCallback(() => openModal("browse"), [openModal]);

  // Mirrors StagesScreen.handleOpenLive. Joining the room you are already in
  // would restart a host's recording and re-mute everyone, so just show it.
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
        // joinSpace refuses signed-out users and ended rooms silently; a room
        // nobody can open falls back to the hub, as the card did before.
        if ((await joinSpace(id)) || (await guestListenSpace(id))) openModal("live");
        else openModal("browse");
      } finally {
        joiningRef.current = false;
      }
    },
    [currentId, joinSpace, guestListenSpace, openModal],
  );

  const renderItem = useCallback<ListRenderItem<AudioSpace>>(
    ({ item }) => <CarouselCard space={item} onOpen={openStage} />,
    [openStage],
  );

  // The stage context changes on every floating reaction and speaker update
  // while you are in a room; the same element lets React skip the whole rail.
  const list = useMemo(
    () => (
      <FlatList
        data={liveSpaces}
        keyExtractor={stageKey}
        renderItem={wallRows(renderItem, "stages-rail")}
        horizontal
        showsHorizontalScrollIndicator={false}
        nestedScrollEnabled
        contentContainerStyle={styles.listContent}
      />
    ),
    [liveSpaces, renderItem],
  );

  return (
    <View style={styles.section}>
      <SectionHeader icon="Mic" title={t("nav.stages")} count={liveSpaces.length} onSeeAll={openStages} />
      {liveSpaces.length === 0 && loading ? (
        <PageContentSkeleton section count={1} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
      ) : liveSpaces.length === 0 && failed ? (
        <LoadErrorState compact onRetry={refreshSpaces} />
      ) : liveSpaces.length === 0 ? (
        <TouchableOpacity onPress={openStages} activeOpacity={0.85} style={styles.empty}>
          <View style={styles.emptyIcon}>
            <Icon name="Plus" size={20} color="rgba(255,255,255,0.6)" />
          </View>
          <View style={styles.emptyText}>
            <Text style={styles.emptyTitle}>{t("stages.noLiveStages")}</Text>
          </View>
        </TouchableOpacity>
      ) : scrollGuard ? (
        <GestureDetector gesture={scrollGuard}>{list}</GestureDetector>
      ) : (
        list
      )}
    </View>
  );
};

export const styles = StyleSheet.create({
  section: {
    marginBottom: 20,
  },
  listContent: {
    gap: 12,
    paddingHorizontal: FEED_SIDE,
  },
  cardWide: {
    width: "100%",
  },
  card: {
    width: 260,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(255,255,255,0.03)",
    overflow: "hidden",
  },
  cardBody: {
    padding: 12,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  liveChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#FAFAFA",
  },
  liveText: {
    color: "#F4F4F5",
    fontSize: 11,
    fontWeight: "600",
  },
  headRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  headText: {
    color: "rgba(255,255,255,0.5)",
    fontSize: 12,
  },
  hostRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 10,
  },
  hostText: {
    flex: 1,
    minWidth: 0,
  },
  hostedBy: {
    color: "rgba(255,255,255,0.4)",
    fontSize: 10,
  },
  hostName: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "500",
  },
  title: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
  desc: {
    color: "rgba(255,255,255,0.4)",
    fontSize: 12,
    marginTop: 3,
  },
  empty: {
    marginHorizontal: FEED_SIDE,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(255,255,255,0.03)",
  },
  emptyIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyText: {
    flex: 1,
    minWidth: 0,
  },
  emptyTitle: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "500",
  },
});

export default React.memo(StagesCarousel);
