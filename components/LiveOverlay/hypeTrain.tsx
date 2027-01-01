/**
 * The Hype Train widget on a phone, in the goal bar's look and filled by the
 * room. The twin of HypeTrainWidget in dehubweb's overlay/hype-train.tsx.
 */
import React, { createContext, useContext, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import type { HypeTrain } from "../../services/live-hype.service";
import { setting } from "../../libs/live-overlay/registry";
import { Eyebrow, Glass, withAlpha } from "./premium";
import { clockOf } from "./subathon";

export const HypeContext = createContext<HypeTrain | null>(null);

const HEX = /^#[0-9a-f]{6}$/i;

export function HypeTrainWidget({ settings, box }: { settings: Record<string, unknown>; box: { width: number; height: number } }) {
  const { t } = useTranslation();
  const train = useContext(HypeContext);
  const [now, setNow] = useState(() => Date.now());
  const running = !!train && !train.ended;
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);
  if (!train) return null;

  const tint = setting(settings, "accent", "#f97316");
  const color = HEX.test(tint) ? tint : "#f97316";
  const left = Math.max(0, Math.ceil((Date.parse(train.expiresAt) - now) / 1000)) || 0;
  const title = train.ended
    ? train.completed > 0
      ? t("liveHype.train.endedLevel", { level: train.completed })
      : t("liveHype.train.ended")
    : t("liveHype.train.level", { level: train.level });
  const detail = train.ended ? t("liveHype.train.thanks", { count: train.contributors }) : clockOf(left).replace(/^0:0?/, "");
  const progress = train.ended ? 1 : Math.min(1, train.into / Math.max(1, train.need));
  const h = box.height;
  return (
    <Glass radius={h * 0.26} shadow={false} style={{ flex: 1, justifyContent: "center", paddingHorizontal: h * 0.24 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", gap: 8 }}>
        <Eyebrow size={h * 0.17} style={{ flexShrink: 1, minWidth: 0 }}>{title}</Eyebrow>
        <Text numberOfLines={1} style={{ color: "#fff", fontWeight: "800", flexShrink: 0, fontSize: h * 0.22, fontVariant: ["tabular-nums"] }}>
          {detail}
        </Text>
      </View>
      <View style={{ marginTop: h * 0.11, height: h * 0.18, borderRadius: h * 0.09, backgroundColor: "rgba(255,255,255,0.07)", overflow: "hidden" }}>
        <LinearGradient colors={[withAlpha(color, 0.45), color]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ height: "100%", width: `${progress * 100}%`, borderRadius: h * 0.09 }} />
      </View>
    </Glass>
  );
}
