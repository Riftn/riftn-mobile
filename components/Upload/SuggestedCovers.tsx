import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import SmartImage from "../common/SmartImage";
import Icon from "../ui/Icon";
import { coverSuggestionTimes, grabFrames } from "../../libs/video-suggest";

interface SuggestedCoversProps {
  uri: string;
  /** Seconds. */
  duration?: number;
  trimStart?: number;
  trimEnd?: number;
  /** Width / height of the finished picture, so the tiles keep its shape. */
  aspect: number;
  /** The frame time the cover was taken from, or undefined for an uploaded picture. */
  coverAt?: number;
  onPick: (frameUri: string, at: number) => void;
}

const TILE_H = 80;
const TILE_MAX_W = 96;

/**
 * Three frames from the video (a quarter, half and three quarters in) to tap
 * as the post's cover, under the video in the composer. Upload-your-own and
 * the exact frame picker stay in the Edit video screen.
 */
export default function SuggestedCovers({ uri, duration, trimStart, trimEnd, aspect, coverAt, onPick }: SuggestedCoversProps) {
  const { t } = useTranslation();
  const [frames, setFrames] = useState<Array<{ uri: string; at: number }> | null>(null);

  useEffect(() => {
    if (!duration || duration < 1) return;
    let alive = true;
    const times = coverSuggestionTimes(duration, trimStart, trimEnd);
    setFrames(null);
    void grabFrames(uri, times, duration).then((shots) => {
      if (!alive) return;
      setFrames(shots.flatMap((s, i) => (s ? [{ uri: s, at: times[i] }] : [])));
    });
    return () => { alive = false; };
  }, [uri, duration, trimStart, trimEnd]);

  if (!duration || duration < 1) return null;
  if (frames && frames.length === 0) return null;

  const w = Math.min(TILE_MAX_W, Math.round(TILE_H * aspect));
  const h = Math.round(w / aspect);

  return (
    <View style={{ marginTop: 12, gap: 6 }} testID="upload-suggested-covers">
      <Text className="text-theme-neutrals-400" style={{ fontSize: 12, fontWeight: "500" }}>{t("upload.suggest.covers")}</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {(frames ?? [null, null, null]).map((f, i) => {
          if (!f) return <View key={i} style={{ width: w, height: h, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.08)" }} />;
          const picked = coverAt != null && Math.abs(coverAt - f.at) < 0.01;
          return (
            <Pressable
              key={f.uri}
              onPress={() => { if (!picked) onPick(f.uri, f.at); }}
              accessibilityRole="button"
              accessibilityLabel={t("upload.suggest.useFrame")}
              accessibilityState={{ selected: picked }}
              style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
            >
              <View style={{ width: w, height: h, borderRadius: 8, overflow: "hidden", borderWidth: 1, borderColor: picked ? "#FFFFFF" : "rgba(255,255,255,0.1)", backgroundColor: "#111" }}>
                <SmartImage source={{ uri: f.uri }} recyclingKey={f.uri} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                {picked ? (
                  <View style={{ position: "absolute", top: 4, right: 4, width: 16, height: 16, borderRadius: 8, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" }}>
                    <Icon name="Check" size={11} color="#0B0B0C" strokeWidth={3} />
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
