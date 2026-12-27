import React, { useRef, useState } from "react";
import { Image, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { ScreenNames } from "../../navigation/ScreenNames";
import { roomPlace, useGameLobbies, type GameLobby } from "../../hooks/useGameLobbies";
import { useAppTheme } from "../../context/ThemeContext";
import { FLUSH_ORBIT, LiveAvatarOrbit } from "../common/LiveAvatarOrbit";
import { KitButton } from "../page/PageKit";
import GlassModal from "../ui/GlassModal";

const mint = "#16bd87";
const palette = {
  base: mint, trail: "#43e6ad", highlight: "#beffe7",
  colors: [mint, mint, "#43e6ad", "#beffe7", "#43e6ad", mint],
};

export function LobbyOrbit({ size, radius }: { size: number; radius: number }) {
  return <LiveAvatarOrbit size={size} radius={radius} palette={palette} {...FLUSH_ORBIT} />;
}

function LobbyDialog({ room, close, join }: { room?: GameLobby; close: () => void; join: (room: GameLobby) => void }) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  // The room it showed stays in it while it closes.
  const last = useRef(room);
  if (room) last.current = room;
  const shown = last.current;
  const full = !!shown && shown.players >= shown.max;
  return (
    <GlassModal visible={!!room} onClose={close} presentation="center">
      {shown ? (
        <View style={{ padding: 16, gap: 12 }}>
          <Text className="text-lg font-semibold" style={{ color: colors.foreground }}>{roomPlace(shown).name}</Text>
          <Image source={shown.hqFloor ? { uri: roomPlace(shown).cover } : require("../../assets/brand/chartopia-brand-v1.webp")}
            resizeMode={shown.hqFloor ? "cover" : "contain"} style={{ width: "100%", height: 112, borderRadius: 12 }} />
          <Text className="text-sm" style={{ color: colors.foreground }}>{shown.hqFloor ? "" : shown.name + " · "}{shown.host} · {shown.players}/{shown.max}</Text>
          <KitButton disabled={full} onPress={() => { close(); join(shown); }}
            label={full ? t("teamUp.full") : shown.hqFloor ? t("hq.enter", "Enter HQ") : t("games.spend.join")} />
        </View>
      ) : null}
    </GlassModal>
  );
}

export function useLobbyDetails(rooms: GameLobby[]) {
  const navigation = useNavigation<any>();
  const [code, select] = useState<string | null>(null);
  const join = ({ code: lobby, hqFloor }: GameLobby) => hqFloor
    ? navigation.navigate(ScreenNames.FeatureRequests, { hqFloor })
    : navigation.navigate(ScreenNames.ArcadeGame, { slug: "trenchstar", lobby });
  const room = rooms.find(entry => entry.code === code);
  return { select, join, details: <LobbyDialog room={room} close={() => select(null)} join={join} /> };
}

export function useProfileLobby(address: string | undefined | null, occupied: boolean) {
  const rooms = useGameLobbies();
  const room = !occupied && rooms.find(entry => entry.hostAddress.toLowerCase() === address?.toLowerCase());
  const { select, details } = useLobbyDetails(rooms);
  return { details, open: room ? () => select(room.code) : undefined };
}
