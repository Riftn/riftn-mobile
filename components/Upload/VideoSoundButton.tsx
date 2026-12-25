import React, { memo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInRight, FadeOut } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { MediaControlIcon } from "../common/MediaControlGlyph";
import { KeepDarkScope } from "../../libs/jsx/tone";

/** The speaker in the corner of an attached video: one tap posts it with no sound. Same as the website. */
const VideoSoundButton: React.FC<{ off: boolean; busy?: boolean; onPress: () => void }> = ({ off, busy, onPress }) => {
  const { t } = useTranslation();
  return (
    <KeepDarkScope>
      <View style={styles.row} pointerEvents="box-none">
        {off ? (
          <Animated.View entering={FadeInRight.duration(200)} exiting={FadeOut.duration(140)} style={styles.chip} pointerEvents="none" accessibilityLiveRegion="polite">
            <Text style={styles.chipText} numberOfLines={1}>{t("upload.soundOff", { defaultValue: "Sound off" })}</Text>
          </Animated.View>
        ) : null}
        <Pressable
          onPress={onPress}
          disabled={busy}
          testID="upload-video-sound"
          accessibilityRole="switch"
          accessibilityState={{ checked: !off, busy: !!busy }}
          accessibilityLabel={off ? t("upload.soundBack", { defaultValue: "Bring the sound back" }) : t("upload.soundRemove", { defaultValue: "Post without sound" })}
          style={styles.button}
        >
          {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <MediaControlIcon name={off ? "VolumeX" : "Volume2"} size={22} />}
        </Pressable>
      </View>
    </KeepDarkScope>
  );
};

const styles = StyleSheet.create({
  row: { position: "absolute", top: 0, right: 0, zIndex: 30, flexDirection: "row", alignItems: "center" },
  chip: { marginRight: -6, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: "rgba(0,0,0,0.6)" },
  chipText: { color: "#FFFFFF", fontSize: 11, fontWeight: "600" },
  button: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});

export default memo(VideoSoundButton);
