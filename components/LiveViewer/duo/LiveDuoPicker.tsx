/** The other lives on air, as pictures: a tap puts one beside the live you are in. */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import GlassModal from "../../ui/GlassModal";
import Icon from "../../ui/Icon";
import Avatar from "../../common/Avatar";
import { LiveDot } from "../../common/LiveDot";
import { PersonName } from "../../common/PersonName";
import { formatCount } from "../../../libs/format-count";
import { liveHost, livePicture } from "../../../libs/live-duo";
import { getAvatarUrl } from "../../../libs/misc";
import { watchingNow } from "../../../libs/viewers.util";
import type { LiveStreamEntity } from "../../../services/live.service";

export default function LiveDuoPicker({ visible, lives, onClose, onPick }: {
  visible: boolean;
  lives: LiveStreamEntity[];
  onClose: () => void;
  onPick: (stream: LiveStreamEntity) => void;
}) {
  const { t } = useTranslation();
  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" scrollable dragFromContent maxHeight="70%"
      header={<Text style={styles.title}>{t("liveDuo.pick")}</Text>}>
      <View style={styles.grid}>
        {lives.map((stream) => {
          const host = liveHost(stream);
          const picture = livePicture(stream);
          const watching = watchingNow(stream as { viewerCount?: unknown });
          return (
            <Pressable key={stream._id} testID="live-duo-pick" onPress={() => onPick(stream)} accessibilityRole="button"
              accessibilityLabel={stream.title} style={({ pressed }) => [styles.cell, pressed && styles.pressed]}>
              <View className="dark-surface" style={styles.tile}>
                {picture ? <Image source={{ uri: picture }} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} cachePolicy="memory-disk" /> : null}
                <LinearGradient pointerEvents="none" colors={["rgba(0,0,0,0.35)", "rgba(0,0,0,0)", "rgba(0,0,0,0.7)"]} style={StyleSheet.absoluteFill} />
                <View style={styles.live}>
                  <LiveDot />
                  <Text style={styles.liveText}>{t("live.liveBadge")}</Text>
                </View>
                <View style={styles.foot}>
                  <Avatar uri={getAvatarUrl(host?.avatarImageUrl) || undefined} size={22} name={host?.username} />
                  <Text numberOfLines={1} style={styles.name}><PersonName address={stream.address} person={host} /></Text>
                  {watching ? (
                    <View style={styles.count}>
                      <Icon name="Eye" size={12} color="#fff" />
                      <Text style={styles.countText}>{formatCount(watching)}</Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
    </GlassModal>
  );
}

const styles = StyleSheet.create({
  title: { color: "#F4F4F5", fontSize: 18, fontWeight: "700", paddingHorizontal: 12, paddingTop: 6, paddingBottom: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 12, paddingBottom: 20 },
  cell: { flexBasis: "47%", flexGrow: 1, maxWidth: "49%" },
  pressed: { opacity: 0.85 },
  tile: { aspectRatio: 16 / 9, borderRadius: 12, overflow: "hidden", backgroundColor: "#0b0b0d" },
  live: { position: "absolute", top: 8, left: 8, flexDirection: "row", alignItems: "center", gap: 5 },
  liveText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  foot: { position: "absolute", left: 8, right: 8, bottom: 8, flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flex: 1, color: "#fff", fontSize: 13, fontWeight: "600" },
  count: { flexDirection: "row", alignItems: "center", gap: 3 },
  countText: { color: "#fff", fontSize: 12, fontWeight: "600" },
});
