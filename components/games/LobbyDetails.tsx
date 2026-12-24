import React, { useState } from "react";
import { Image, Modal, Pressable, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { ScreenNames } from "../../navigation/ScreenNames";
import { roomPlace, useGameLobbies, type GameLobby } from "../../hooks/useGameLobbies";
import { FLUSH_ORBIT, LiveAvatarOrbit } from "../common/LiveAvatarOrbit";

const mint = "#16bd87";
const palette = {
  base: mint, trail: "#43e6ad", highlight: "#beffe7",
  colors: [mint, mint, "#43e6ad", "#beffe7", "#43e6ad", mint],
};

export function LobbyOrbit({ size, radius }: { size: number; radius: number }) {
  return <LiveAvatarOrbit size={size} radius={radius} palette={palette} {...FLUSH_ORBIT} />;
}

function LobbyDialog({ room, close, join }: { room: GameLobby; close: () => void; join: (room: GameLobby) => void }) {
  const { t } = useTranslation();
  const full = room.players >= room.max;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View className="flex-1 justify-center items-center px-5">
        <Pressable accessibilityLabel={t("common.close", { defaultValue: "Close" })} onPress={close}
          style={{ position: "absolute", inset: 0, backgroundColor: "rgba(0,0,0,0.65)" }} />
        <View className="w-full max-w-sm rounded-2xl bg-black border border-white/20 p-5 gap-4">
          <Text className="text-white text-lg font-semibold">{roomPlace(room).name}</Text>
          <Image source={room.hqFloor ? { uri: roomPlace(room).cover } : require("../../assets/brand/chartopia-brand-v1.webp")}
            resizeMode={room.hqFloor ? "cover" : "contain"} style={{ width: "100%", height: 112, borderRadius: 12 }} />
          <Text className="text-white">{room.hqFloor ? "" : room.name + " · "}{room.host} · {room.players}/{room.max}</Text>
          <Pressable accessibilityRole="button" disabled={full} style={{ backgroundColor: mint, borderRadius: 12, padding: 14 }}
            onPress={() => {
              close();
              join(room);
            }}>
            <Text style={{ textAlign: "center", fontWeight: "600", color: "#071b14" }}>
              {full ? t("teamUp.full") : room.hqFloor ? t("hq.enter", "Enter HQ") : t("games.spend.join")}
            </Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={close} className="py-2">
            <Text className="text-center text-white">{t("common.close", { defaultValue: "Close" })}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

export function useLobbyDetails(rooms: GameLobby[]) {
  const navigation = useNavigation<any>();
  const [code, select] = useState<string | null>(null);
  const join = ({ code: lobby, hqFloor }: GameLobby) => hqFloor
    ? navigation.navigate(ScreenNames.FeatureRequests, { hqFloor })
    : navigation.navigate(ScreenNames.ArcadeGame, { slug: "trenchstar", lobby });
  const room = rooms.find(entry => entry.code === code);
  return { select, join, details: room ? <LobbyDialog room={room} close={() => select(null)} join={join} /> : null };
}

export function useProfileLobby(address: string | undefined | null, occupied: boolean) {
  const rooms = useGameLobbies();
  const room = !occupied && rooms.find(entry => entry.hostAddress.toLowerCase() === address?.toLowerCase());
  const { select, details } = useLobbyDetails(rooms);
  return { details, open: room ? () => select(room.code) : undefined };
}
