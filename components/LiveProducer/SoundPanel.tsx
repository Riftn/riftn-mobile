import React, { useEffect, useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import Slider from "@react-native-community/slider";
import { useTranslation } from "react-i18next";
import {
  AMBER_END,
  GREEN_END,
  MAX_LEVEL,
  MODE_LEVELS,
  MUSIC_CEILING,
  SOUND_MODES,
  appCeiling,
  levelsFor,
  loadLiveSound,
  meterPosition,
  saveLiveSound,
  type LiveSound,
} from "../../libs/liveSound";
import { liveBroadcastStatus, setLiveSound } from "../../modules/media-bridge";

const METER_MS = 500;
/* hsl, so the light themes' tone pass leaves them alone: this sheet is always dark. */
const MODE_ON = { backgroundColor: "hsl(0,0%,100%)", borderColor: "hsl(0,0%,100%)" };
const MODE_OFF = { backgroundColor: "transparent", borderColor: "hsla(0,0%,100%,0.18)" };
const pct = (n: number) => `${Math.round(n * 1000) / 10}%` as const;

/** The colours sit still on the bar, so green only ever means quiet enough. */
function Meter({ level }: { level: number }) {
  const end = meterPosition(level);
  const zones = [
    { from: 0, to: GREEN_END, color: "#34d399" },
    { from: GREEN_END, to: AMBER_END, color: "#fbbf24" },
    { from: AMBER_END, to: 1, color: "#ef4444" },
  ];
  return (
    <View className="h-1.5 rounded-full overflow-hidden bg-white/10">
      {zones.map((zone) =>
        end > zone.from ? (
          <View
            key={zone.color}
            style={{ position: "absolute", top: 0, bottom: 0, left: pct(zone.from), width: pct(Math.min(end, zone.to) - zone.from), backgroundColor: zone.color }}
          />
        ) : null,
      )}
    </View>
  );
}

function Channel({ name, value, level, note, onChange, onDone }: {
  name: string;
  value: number;
  level: number;
  note?: string;
  onChange: (value: number) => void;
  onDone: (value: number) => void;
}) {
  return (
    <View className="mb-4">
      <View className="flex-row items-center justify-between">
        <Text className="text-white text-sm font-semibold">{name}</Text>
        <Text className="text-white/70 text-xs">{note ? `${note} · ` : ""}{Math.round(value * 100)}%</Text>
      </View>
      <Slider
        style={{ width: "100%", height: 40 }}
        minimumValue={0}
        maximumValue={MAX_LEVEL}
        step={0.05}
        value={value}
        onValueChange={onChange}
        onSlidingComplete={onDone}
        minimumTrackTintColor="#fff"
        maximumTrackTintColor="rgba(255,255,255,0.25)"
        thumbTintColor="#fff"
        accessibilityLabel={name}
      />
      <Meter level={level} />
    </View>
  );
}

/**
 * Talking, Gaming or Music for a screen share, with a slider and a level bar
 * for the shared sound and the mic. The share does the mixing; this keeps the
 * choice and hands it over, before the share starts or while it runs.
 */
export default function SoundPanel({ shareId }: { shareId: string | null }) {
  const { t } = useTranslation();
  const [sound, setSound] = useState<LiveSound>(loadLiveSound);
  const [peaks, setPeaks] = useState({ app: 0, mic: 0 });

  useEffect(() => {
    if (!shareId) {
      setPeaks({ app: 0, mic: 0 });
      return;
    }
    const id = setInterval(() => {
      const status = liveBroadcastStatus(shareId);
      setPeaks({ app: status?.appPeak ?? 0, mic: status?.micPeak ?? 0 });
    }, METER_MS);
    return () => clearInterval(id);
  }, [shareId]);

  const apply = (next: LiveSound) => {
    setSound(next);
    setLiveSound(levelsFor(next));
  };
  const music = sound.mode === "music";

  return (
    <View>
      <View className="flex-row" style={{ gap: 8 }} accessibilityLabel={t("studioDeck.sound.title")}>
        {SOUND_MODES.map((mode) => {
          const selected = sound.mode === mode;
          return (
            <TouchableOpacity
              key={mode}
              onPress={() => {
                const next = { mode, ...MODE_LEVELS[mode] };
                apply(next);
                saveLiveSound(next);
              }}
              activeOpacity={0.85}
              className="flex-1"
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              {/* The fill sits inside the key: themes repaint a key's own. */}
              <View
                className="h-11 rounded-xl border items-center justify-center"
                style={selected ? MODE_ON : MODE_OFF}
              >
                <Text className="text-sm font-semibold" style={{ color: selected ? "hsl(240,6%,7%)" : "hsl(0,0%,100%)" }} numberOfLines={1}>
                  {t(`studioDeck.sound.${mode}`)}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text className="text-white/70 text-xs mt-2 mb-4">{t(`studioDeck.sound.${sound.mode ?? "title"}Hint`)}</Text>
      <Channel
        name={music ? t("studioDeck.sound.music") : t("studioDeck.sound.tab")}
        value={sound.app}
        level={peaks.app}
        note={appCeiling(sound) === MUSIC_CEILING ? t("studioDeck.sound.keptInGreen") : undefined}
        onChange={(app) => apply({ ...sound, app })}
        onDone={(app) => saveLiveSound({ ...sound, app })}
      />
      <Channel
        name={t("studioDeck.sound.mic")}
        value={sound.mic}
        level={peaks.mic}
        onChange={(mic) => apply({ ...sound, mic })}
        onDone={(mic) => saveLiveSound({ ...sound, mic })}
      />
      {shareId ? null : <Text className="text-white/70 text-xs">{t("studioDeck.sound.whileSharing")}</Text>}
    </View>
  );
}
