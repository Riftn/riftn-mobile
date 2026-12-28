/**
 * Explore's Radio row: stages opened as radio shows (see
 * libs/stage-radio-show.ts), live first, then upcoming, plus a way to start
 * one. Twin of web's ExploreRadioShows.
 */
import React, { useCallback, useMemo, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useNavigation } from "@react-navigation/native";
import Icon from "../ui/Icon";
import StatusWord from "../ui/StatusWord";
import { LiveDot } from "../common/LiveDot";
import Avatar from "../common/Avatar";
import { ExploreSection, exploreRowStyles as row } from "./ExploreSection";
import { useStages } from "../../context/StageContext";
import { isRadioShow } from "../../libs/stage-radio-show";
import { formatCount } from "../../libs/format-count";
import { storedAvatarSources } from "../../libs/misc";
import { ScreenNames } from "../../navigation/ScreenNames";

const MAX_ROWS = 5;

function ExploreRadioShows({ first }: { first?: boolean }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { liveSpaces, scheduledSpaces, currentSpace, openModal, joinSpace, guestListenSpace } = useStages();

  const shows = useMemo(() => {
    const live = (liveSpaces ?? []).filter(isRadioShow);
    const soon = (scheduledSpaces ?? []).filter(isRadioShow);
    return [...live, ...soon].slice(0, MAX_ROWS);
  }, [liveSpaces, scheduledSpaces]);

  const joiningRef = useRef(false);
  const open = useCallback(
    async (space: (typeof shows)[number]) => {
      if (space.status !== "live") {
        navigation.navigate(ScreenNames.Stages);
        return;
      }
      if (currentSpace?.id === space.id) {
        openModal("live");
        return;
      }
      if (joiningRef.current) return;
      joiningRef.current = true;
      try {
        if ((await joinSpace(space.id)) || (await guestListenSpace(space.id))) openModal("live");
        else openModal("browse");
      } finally {
        joiningRef.current = false;
      }
    },
    [navigation, currentSpace?.id, openModal, joinSpace, guestListenSpace],
  );

  return (
    <ExploreSection
      first={first}
      icon="audio"
      title={t("stages.radioShow.row")}
      action={t("stages.radioShow.start")}
      onAction={() => openModal("create")}
    >
      {shows.map((space) => {
        const live = space.status === "live";
        return (
          <Pressable key={space.id} onPress={() => void open(space)} style={row.row}>
            <Avatar {...storedAvatarSources(space.host_avatar, space.host_wallet_address, 40)} size={40} name={space.host_username || space.title} />
            <View style={row.flex}>
              <Text className="text-white" style={row.name} numberOfLines={1}>
                {space.title}
              </Text>
              <Text className="text-theme-neutrals-500" style={row.sub} numberOfLines={1}>
                {space.host_username ? `@${space.host_username}` : ""}
                {live && space.listener_count
                  ? `${space.host_username ? " · " : ""}${t("stages.radioShow.listening", {
                      count: space.listener_count,
                      formatted: formatCount(space.listener_count),
                    })}`
                  : ""}
              </Text>
            </View>
            <View style={styles.state}>
              {live ? <LiveDot /> : null}
              <StatusWord>{live ? t("stages.radioShow.onAir") : t("stages.radioShow.soon")}</StatusWord>
            </View>
          </Pressable>
        );
      })}
    </ExploreSection>
  );
}

const styles = StyleSheet.create({
  state: { flexDirection: "row", alignItems: "center", gap: 6 },
});

export default React.memo(ExploreRadioShows);
