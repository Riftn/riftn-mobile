/**
 * The settings for whichever widget is selected in Live Studio, on a phone.
 * The twin of dehubweb's WidgetSettings: the same fields under the same names,
 * which are what the widgets read and the stream API stores.
 */
import React from "react";
import { Text, TextInput, TouchableOpacity, View } from "react-native";
import CustomSwitch from "../ui/CustomSwitch";
import SwitchLine from "../ui/SwitchLine";
import { useTranslation } from "react-i18next";
import { tipGoalSizes } from "../../libs/live-overlay/layout";
import { setting, type OverlayKind } from "../../libs/live-overlay/registry";
import type { OverlayRect, OverlayWidget } from "../../libs/live-overlay/types";
import { clampRect } from "./StudioStage";
import { NumberInput } from "./NumberInput";

interface Props {
  widget: OverlayWidget;
  portrait: boolean;
  onSettings: (settings: Record<string, unknown>) => void;
  onRect: (rect: OverlayRect) => void;
}

export const FIELD = "rounded-xl border border-white/10 bg-white/5 px-3 h-10 text-white text-sm";

const ACCENTS = ["#ffffff", "#f43f5e", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7"];

export function Label({ children }: { children: string }) {
  return <Text className="text-white text-sm font-medium mb-1.5">{children}</Text>;
}

export function Chips<T extends string>({ value, options, onChange }: { value: string; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {options.map((o) => (
        <TouchableOpacity
          key={o.value}
          onPress={() => onChange(o.value)}
          accessibilityRole="radio"
          accessibilityState={{ checked: value === o.value }}
          className={`px-3 py-2 rounded-lg border ${value === o.value ? "border-white bg-theme-neutrals-700" : "border-theme-neutrals-700"}`}
        >
          <Text className="text-white text-xs font-semibold">{o.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <SwitchLine className="flex-row items-center justify-between gap-4">
      <View className="flex-1">
        <Text className="text-white text-sm font-medium">{label}</Text>
        {hint ? <Text className="text-theme-neutrals-500 text-xs mt-1">{hint}</Text> : null}
      </View>
      <CustomSwitch accessibilityLabel={label} value={value} onValueChange={onChange} />
    </SwitchLine>
  );
}

/**
 * A phone has no colour input, so a creator picks from swatches here; any
 * colour set on the web keeps showing until one of these replaces it.
 */
export function AccentRow({ value, onChange }: { value: string; onChange: (colour: string) => void }) {
  const { t } = useTranslation();
  return (
    <View>
      <Label>{t("liveStudio.fields.accent")}</Label>
      <View className="flex-row gap-2">
        {ACCENTS.map((c) => (
          <TouchableOpacity
            key={c}
            onPress={() => onChange(c)}
            accessibilityRole="radio"
            accessibilityState={{ checked: value.toLowerCase() === c }}
            hitSlop={6}
            style={{
              width: 32,
              height: 32,
              borderRadius: 16,
              backgroundColor: c,
              borderWidth: 2,
              borderColor: value.toLowerCase() === c ? "#fff" : "rgba(255,255,255,0.15)",
            }}
          />
        ))}
      </View>
    </View>
  );
}

export function WidgetSettingsForm({ widget, portrait, onSettings, onRect }: Props) {
  const { t } = useTranslation();
  const s = widget.settings || {};
  const set = (key: string, value: unknown) => onSettings({ ...s, [key]: value });
  const text = (key: string, maxLength: number, placeholder?: string) => (
    <TextInput
      className={FIELD}
      value={setting(s, key, "")}
      maxLength={maxLength}
      placeholder={placeholder}
      placeholderTextColor="#71717a"
      onChangeText={(v) => set(key, v)}
    />
  );
  const number = (key: string, fallback: number, min: number, max: number) => (
    <NumberInput
      className={FIELD}
      min={min}
      max={max}
      value={setting(s, key, fallback)}
      onValue={(v) => set(key, v)}
    />
  );

  // Grow or shrink around the widget's centre, inside the frame.
  const rect = portrait ? widget.portrait : widget.landscape;
  const resize = (factor: number) => {
    const w = rect.w * factor;
    const h = rect.h * factor;
    onRect(clampRect({ w, h, x: rect.x + (rect.w - w) / 2, y: rect.y + (rect.h - h) / 2 }));
  };
  const sizes = tipGoalSizes(widget, portrait);
  const sizeRow = (
    <View>
      <Label>{t("liveStudio.fields.size")}</Label>
      {sizes.length > 0 && (
        <View className="mb-2">
          <Chips
            value={sizes.find((size) => size.selected)?.label ?? ""}
            options={sizes.map(({ label }) => ({ value: label, label }))}
            onChange={(label) => {
              const size = sizes.find((option) => option.label === label);
              if (size) onRect(size.rect);
            }}
          />
        </View>
      )}
      <View className="flex-row gap-2">
        <TouchableOpacity onPress={() => resize(0.9)} className="px-4 py-2 rounded-[10px] bg-theme-neutrals-700/60">
          <Text className="text-white text-sm font-medium">{t("liveStudio.fields.smaller")}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => resize(1.1)} className="px-4 py-2 rounded-[10px] bg-theme-neutrals-700/60">
          <Text className="text-white text-sm font-medium">{t("liveStudio.fields.larger")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const accentRow = <AccentRow value={setting(s, "accent", "#ffffff")} onChange={(c) => set("accent", c)} />;

  let body: React.ReactNode = null;
  switch (widget.kind as OverlayKind) {
    case "tip_alert":
      body = (
        <>
          <View>
            <Label>{t("liveStudio.fields.style")}</Label>
            <Chips
              value={setting(s, "style", "celebration")}
              options={[
                { value: "celebration", label: t("liveStudio.fields.celebration") },
                { value: "banner", label: t("liveStudio.fields.banner") },
              ]}
              onChange={(v) => set("style", v)}
            />
            {setting(s, "style", "celebration") === "banner" ? null : (
              <Text className="text-theme-neutrals-500 text-xs mt-1.5">{t("liveStudio.fields.styleHint")}</Text>
            )}
          </View>
          <View>
            <Label>{t("liveStudio.fields.minAmount")}</Label>
            {number("minAmount", 0, 0, 1_000_000_000)}
          </View>
          <Toggle label={t("liveStudio.fields.showMessage")} value={setting(s, "showMessage", true)} onChange={(v) => set("showMessage", v)} />
          <Toggle
            label={t("liveStudio.fields.confirmedOnly")}
            hint={t("liveStudio.fields.confirmedOnlyHint")}
            value={setting(s, "confirmedOnly", false)}
            onChange={(v) => set("confirmedOnly", v)}
          />
        </>
      );
      break;
    case "follow_alert":
    case "subscribe_alert":
    case "share_alert":
    case "join_alert":
      body = (
        <View>
          <Label>{t("liveStudio.fields.duration")}</Label>
          <NumberInput
            className={FIELD}
            min={2}
            max={20}
            value={Math.round(setting(s, "durationMs", 5000) / 1000)}
            onValue={(v) => set("durationMs", v * 1000)}
          />
        </View>
      );
      break;
    case "goal_bar":
      body = (
        <>
          <View>
            <Label>{t("liveStudio.fields.metric")}</Label>
            <Chips
              value={setting(s, "metric", "tips")}
              options={[
                { value: "tips", label: t("liveStudio.fields.metricTips") },
                { value: "followers", label: t("liveStudio.fields.metricFollowers") },
              ]}
              onChange={(v) => set("metric", v)}
            />
          </View>
          <View>
            <Label>{t("liveStudio.fields.target")}</Label>
            {number("target", 1_000_000, 1, 1_000_000_000_000)}
          </View>
          <View>
            <Label>{t("liveStudio.fields.title")}</Label>
            {text("title", 60)}
          </View>
          {accentRow}
        </>
      );
      break;
    case "top_supporters":
      body = (
        <>
          <View>
            <Label>{t("liveStudio.fields.count")}</Label>
            {number("count", 3, 1, 10)}
          </View>
          <View>
            <Label>{t("liveStudio.fields.title")}</Label>
            {text("title", 40, t("liveOverlay.topSupporters"))}
          </View>
        </>
      );
      break;
    case "text":
      body = (
        <>
          <View>
            <Label>{t("liveStudio.fields.style")}</Label>
            <Chips
              value={setting(s, "style", "lower_third")}
              options={[
                { value: "lower_third", label: t("liveStudio.fields.lowerThird") },
                { value: "plain", label: t("liveStudio.fields.plain") },
              ]}
              onChange={(v) => set("style", v)}
            />
          </View>
          <View>
            <Label>{t("liveStudio.fields.text")}</Label>
            {text("text", 80)}
          </View>
          <View>
            <Label>{t("liveStudio.fields.subtext")}</Label>
            {text("subtext", 120)}
          </View>
          {accentRow}
        </>
      );
      break;
    case "frame":
      body = (
        <>
          <View>
            <Label>{t("liveStudio.fields.style")}</Label>
            <Chips
              value={setting(s, "style", "solid")}
              options={[
                { value: "solid", label: t("liveStudio.fields.solid") },
                { value: "glow", label: t("liveStudio.fields.glow") },
              ]}
              onChange={(v) => set("style", v)}
            />
          </View>
          <View>
            <Label>{t("liveStudio.fields.thickness")}</Label>
            {number("thickness", 6, 1, 80)}
          </View>
          {accentRow}
        </>
      );
      break;
    case "stream_timer":
      body = (
        <>
          <View>
            <Label>{t("liveStudio.fields.label")}</Label>
            {text("label", 30)}
          </View>
          {accentRow}
        </>
      );
      break;
    case "reaction_counter":
      body = accentRow;
      break;
    case "subathon_timer":
      body = (
        <>
          
          <View>
            <Label>{t("liveStudio.fields.label")}</Label>
            {text("label", 30, t("liveOverlay.subathon"))}
          </View>
          {accentRow}
        </>
      );
      break;
    case "streamer_level":
      body = (
        <>
          <Toggle label={t("liveStudio.fields.showStreak")} value={setting(s, "showStreak", true)} onChange={(v) => set("showStreak", v)} />
          {accentRow}
        </>
      );
      break;
    case "tip_jar":
      body = (
        <>
          <View>
            <Label>{t("liveStudio.fields.target")}</Label>
            {number("target", 100000, 1, 1000000000000)}
          </View>
          <View>
            <Label>{t("liveStudio.fields.title")}</Label>
            {text("title", 40, t("liveOverlay.tipJar"))}
          </View>
          {accentRow}
        </>
      );
      break;
    case "points_board":
      body = (
        <>
          <View>
            <Label>{t("liveStudio.fields.count")}</Label>
            {number("count", 5, 1, 10)}
          </View>
          <View>
            <Label>{t("liveStudio.fields.title")}</Label>
            {text("title", 40, t("liveOverlay.pointsTitle"))}
          </View>
        </>
      );
      break;
    case "event_feed":
      body = (
        <>
          <View>
            <Label>{t("liveStudio.fields.lines")}</Label>
            {number("count", 4, 1, 8)}
          </View>
          <View>
            <Label>{t("liveStudio.fields.title")}</Label>
            {text("title", 40)}
          </View>
        </>
      );
      break;
    case "chat_box":
      body = (
        <>
          <View>
            <Label>{t("liveStudio.fields.lines")}</Label>
            {number("count", 6, 1, 12)}
          </View>
          <Toggle label={t("liveStudio.fields.showAvatars")} value={setting(s, "showAvatars", true)} onChange={(v) => set("showAvatars", v)} />
        </>
      );
      break;
    case "ticker":
      body = (
        <>
          <View>
            <Label>{t("liveStudio.fields.text")}</Label>
            {text("text", 200)}
          </View>
          <View>
            <Label>{t("liveStudio.fields.speed")}</Label>
            <Chips
              value={setting(s, "speed", "normal")}
              options={[
                { value: "slow", label: t("liveStudio.fields.slow") },
                { value: "normal", label: t("liveStudio.fields.normal") },
                { value: "fast", label: t("liveStudio.fields.fast") },
              ]}
              onChange={(v) => set("speed", v)}
            />
          </View>
          {accentRow}
        </>
      );
      break;
    case "poll":
      body = (
        <>
          
          {accentRow}
        </>
      );
      break;
    default:
      body = null;
  }

  return (
    <View className="gap-4">
      {body ?? <Text className="text-theme-neutrals-500 text-sm">{t("liveStudio.noSettings")}</Text>}
      {widget.kind !== "frame" ? sizeRow : null}
    </View>
  );
}
