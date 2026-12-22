import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { haptic } from "../../libs/haptics";
import { seenOnceLabel } from "../../libs/dm-destruct";
import { KeepDarkScope } from "../../libs/jsx/tone";

/** The dashed circle with a 1: this note plays once. Same mark as the website. */
export const PlayOnceMark: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = "#FFFFFF" }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={9.6} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeDasharray="4.4 3.14" />
    <Path d="M10.3 9.4 12.4 8v8" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

/** What a played note leaves behind, for both people: "Voice note · Opened". */
export const OpenedNoteLine: React.FC<{ kind: "voice" | "note"; onLongPress?: () => void }> = ({ kind, onLongPress }) => (
  <Pressable onLongPress={onLongPress} delayLongPress={350} style={styles.line} testID={`note-opened-${kind}`}>
    <PlayOnceMark color="#F4F4F5" />
    <Text className="text-[14px] font-medium text-white">{seenOnceLabel(kind, true)}</Text>
  </Pressable>
);

/** The dashed 1 next to Send while recording, with "Play once: on" above it. */
export const PlayOnceToggle: React.FC<{ on: boolean; onToggle: () => void; size: number; radius: number; chip: "above" | "below" }> = ({ on, onToggle, size, radius, chip }) => {
  const { t } = useTranslation();
  return (
    <View>
      {on ? (
        <View pointerEvents="none" style={[styles.chipWrap, chip === "above" ? { bottom: size + 14 } : { top: size + 10 }]}>
          <KeepDarkScope>
            <View style={styles.chip} accessibilityLiveRegion="polite">
              <Text style={styles.chipText} numberOfLines={1}>{t("dm.playOnce.on", { defaultValue: "Play once: on" })}</Text>
            </View>
          </KeepDarkScope>
        </View>
      ) : null}
      <Pressable
        onPress={() => { haptic.select(); onToggle(); }}
        hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }}
        accessibilityRole="switch"
        accessibilityState={{ checked: on }}
        accessibilityLabel={t("dm.playOnce.button", { defaultValue: "Play once" })}
      >
        <View style={[styles.toggle, { width: size, height: size, borderRadius: radius }, on ? styles.toggleOn : null]}>
          <PlayOnceMark size={Math.round(size * 0.54)} color={on ? "#000000" : "#F4F4F5"} />
        </View>
      </Pressable>
    </View>
  );
};

/** A play-once video note before it is opened: covered, never a preview of what is inside. */
export const SealedVideoNote: React.FC<{ onPress: () => void; loading?: boolean; onLongPress?: () => void }> = ({ onPress, loading, onLongPress }) => {
  const { t } = useTranslation();
  return (
    <KeepDarkScope>
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={350}
        accessibilityRole="button"
        accessibilityLabel={t("dm.videoNotePlay", { defaultValue: "Play video note" })}
      >
        <View style={styles.sealed}>
          {loading ? <ActivityIndicator color="#FFFFFF" /> : <Icon name="Play" size={34} color="#FFFFFF" />}
          <View style={styles.sealedMark}><PlayOnceMark size={16} /></View>
        </View>
      </Pressable>
    </KeepDarkScope>
  );
};

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
  chipWrap: { position: "absolute", right: -48, width: 200, alignItems: "flex-end" },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "#121216" },
  chipText: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
  toggle: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.1)" },
  toggleOn: { backgroundColor: "#FFFFFF", borderColor: "#FFFFFF" },
  sealed: { width: 188, height: 188, borderRadius: 94, alignItems: "center", justifyContent: "center", backgroundColor: "#27272B" },
  sealedMark: { position: "absolute", bottom: 8, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: "rgba(0,0,0,0.6)" },
});
