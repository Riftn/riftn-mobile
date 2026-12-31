import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { cancelDmUpload, useDmUploadProgress } from "../../libs/dm-upload-progress";
import { MediaControlIcon } from "../common/MediaControlGlyph";

/**
 * Over a photo or video you are sending: the picture is dimmed, a thin line
 * fills along its bottom with the percent sent, and an X cancels. When it
 * lands the veil fades out. Once the bytes are up and the server is still
 * filing it, the line stays full and breathes.
 */
export default function DmUploadVeil({ uploadKey, uploading }: { uploadKey?: string; uploading: boolean }) {
  const { t } = useTranslation();
  const { skin, colors } = useAppTheme();
  const percent = useDmUploadProgress(uploading ? uploadKey : undefined);
  const [shown, setShown] = useState(uploading);
  const [last, setLast] = useState(0);
  const fade = useRef(new Animated.Value(uploading ? 1 : 0)).current;
  const fill = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => { if (percent != null) setLast(percent); }, [percent]);
  const value = uploading ? (percent ?? last) : 100;
  const waiting = uploading && value >= 100;

  useEffect(() => {
    if (uploading) {
      setShown(true);
      Animated.timing(fade, { toValue: 1, duration: 160, useNativeDriver: true }).start();
      return;
    }
    Animated.timing(fade, { toValue: 0, duration: 280, easing: Easing.out(Easing.quad), useNativeDriver: true })
      .start(({ finished }) => { if (finished) setShown(false); });
  }, [uploading, fade]);

  useEffect(() => {
    Animated.timing(fill, { toValue: value, duration: 240, easing: Easing.out(Easing.quad), useNativeDriver: false }).start();
  }, [value, fill]);

  useEffect(() => {
    if (!waiting) { pulse.setValue(1); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.45, duration: 550, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 550, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [waiting, pulse]);

  if (!shown) return null;
  // System, System Light and Minimal: a white line. Canvas themes: their own colour.
  const lineColor = skin ? colors.accent : "#FFFFFF";
  const cancellable = uploading && percent != null && percent < 100 && !!uploadKey;
  return (
    <KeepDarkScope>
      <Animated.View pointerEvents="box-none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, opacity: fade, backgroundColor: "hsla(0,0%,0%,0.28)" }}>
        <View style={{ position: "absolute", top: 8, left: 8, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 8, backgroundColor: "hsla(0,0%,0%,0.5)" }}>
          <Text style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{`${value}%`}</Text>
        </View>
        {cancellable && (
          <Pressable
            onPress={() => cancelDmUpload(uploadKey!)}
            accessibilityRole="button"
            accessibilityLabel={t("dm.cancelUpload", "Cancel sending")}
            hitSlop={6}
            style={({ pressed }) => ({ position: "absolute", top: 2, right: 2, width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}
          >
            <MediaControlIcon name="X" size={18} plain />
          </Pressable>
        )}
        {/* Inset near the bottom, clear of the time chip the photo carries. */}
        <View pointerEvents="none" style={{ position: "absolute", left: 8, right: 8, bottom: 36, height: 3, borderRadius: 2, overflow: "hidden", backgroundColor: "hsla(0,0%,100%,0.22)" }}>
          <Animated.View
            style={{
              height: 3,
              borderRadius: 2,
              backgroundColor: lineColor,
              opacity: pulse,
              width: fill.interpolate({ inputRange: [0, 100], outputRange: ["0%", "100%"] }),
            }}
          />
        </View>
      </Animated.View>
    </KeepDarkScope>
  );
}
