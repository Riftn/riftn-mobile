import React, { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";
import { useAuthActions } from "../../context/AuthContext";
import { liveStreamRows, liveStreamsQuery } from "../../hooks/useLiveStreams";
import { scrollerRooms } from "../../libs/live-shorts";
import { ScreenNames } from "../../navigation/ScreenNames";
import { TAB_BAR_PILL_HEIGHT } from "../../navigation/tabBarLayout";
import Icon from "../ui/Icon";
import LiveShortSlide from "./LiveShortSlide";

export default function ScrollerLive({ active, onClose }: { active: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const { requireAuth } = useAuthActions();
  const navigation = useNavigation<any>();
  const [height, setHeight] = useState(0);
  const [index, setIndex] = useState(0);
  const query = useQuery({ ...liveStreamsQuery, enabled: active, refetchOnMount: "always" });
  const rooms = useMemo(() => scrollerRooms(liveStreamRows(query.data)), [query.data]);
  const list = useRef<FlatList<(typeof rooms)[number]>>(null);
  const half = height / 2;
  const stops = useMemo(() => [0, ...rooms.map((_, i) => half + height * i)], [half, height, rooms]);

  useFocusEffect(useCallback(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => { onClose(); return true; });
    return () => back.remove();
  }, [onClose]));

  return (
    <View className="dark-surface" style={s.root} onLayout={e => {
      const next = e.nativeEvent.layout.height;
      if (next !== height) { setHeight(next); setIndex(0); }
    }}>
      {height > 0 && <FlatList
        key={height}
        ref={list}
        data={rooms}
        extraData={active}
        keyExtractor={room => room.id}
        showsVerticalScrollIndicator={false}
        snapToOffsets={stops}
        disableIntervalMomentum
        decelerationRate="fast"
        initialNumToRender={2}
        windowSize={5}
        getItemLayout={(_, i) => ({ index: i, length: height, offset: half + height * i })}
        onScroll={e => setIndex(Math.max(0, Math.floor(e.nativeEvent.contentOffset.y / height)))}
        scrollEventThrottle={32}
        ListHeaderComponent={
          <LinearGradient colors={["#09090b", "#25171e", "#101013"]} style={[s.center, { height: half }]}>
            {half >= 216 && <View style={s.halo}>
              <Icon name="Radio" color="#ff4164" size={40} />
            </View>}
            <Pressable accessibilityRole="button" style={[s.go, { backgroundColor: colors.accent }]}
              onPress={() => requireAuth(() => navigation.navigate(ScreenNames.Upload, { live: true }))}>
              <Icon name="Plus" size={21} color="#000" />
              <Text style={s.label}>{t("upload.goLive")}</Text>
            </Pressable>
            {!!rooms.length && half >= 150 && <Pressable accessibilityRole="button" accessibilityLabel={rooms[0].title || (rooms[0].replay ? t("stageCover.replay") : t("liveShorts.live"))}
              style={s.down} onPress={() => list.current?.scrollToOffset({ offset: half, animated: true })}>
              <Icon name="ChevronDown" size={22} color="#fff" />
            </Pressable>}
          </LinearGradient>
        }
        ListEmptyComponent={<View style={[s.center, { height: half }]}>
          {query.isFetching ? <ActivityIndicator color={colors.accent} /> :
            <Pressable accessibilityRole="button" onPress={() => void query.refetch()} style={s.center}>
              <Text style={s.empty}>{query.isError ? t("common.retry") : t("live.noLiveStreams")}</Text>
              <Icon name="RefreshCw" size={20} color="#fff" />
            </Pressable>}
        </View>}
        renderItem={({ item, index: i }) => (
          <LiveShortSlide slide={item} height={height} isActive={active && i === index} />
        )}
      />}
      <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} style={s.back}>
        <Icon name="ArrowLeft" size={23} color="#fff" />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, marginBottom: TAB_BAR_PILL_HEIGHT, backgroundColor: "#000" },
  center: { alignItems: "center", justifyContent: "center", gap: 16 },
  halo: { width: 76, height: 76, borderRadius: 38, backgroundColor: "#ff41641a", borderWidth: 1, borderColor: "#ff416438", alignItems: "center", justifyContent: "center" },
  go: { minHeight: 48, paddingHorizontal: 36, borderRadius: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  label: { fontWeight: "700", fontSize: 17, color: "#000" },
  empty: { fontSize: 16, color: "#fff" },
  back: { position: "absolute", top: 8, left: 10, width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "#0006" },
  down: { position: "absolute", bottom: 0, width: 56, height: 44, alignItems: "center", justifyContent: "center" },
});
