import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import Icon from "../ui/Icon";
import { useAppTheme } from "../../context/ThemeContext";
import { isLightToneOn } from "../../libs/jsx/tone";

export interface PollDurationOption {
  label: string;
  hours: number;
}

/** Longest custom poll, in hours. The poll API takes any end time; this keeps it sensible. */
export const POLL_MAX_CUSTOM_HOURS = 30 * 24;

interface Props {
  options: PollDurationOption[];
  value: number;
  onChange: (hours: number) => void;
  /** Adds a Custom chip with a days + hours picker (1 hour to 30 days). */
  custom?: { label: string; daysLabel: string; hoursLabel: string };
}

/**
 * Poll length chips for the composer and DM polls. Idle chips take the theme's
 * control material; the picked one is filled with the theme's accent and
 * labelled in its paired foreground, with a tick.
 *
 * Both colours come from class names on purpose: every theme's root variables
 * swap the accent and its foreground as a pair (System Light, Scroller Light
 * on iOS, the canvas skins), and none of the JSX colour passes touch them.
 * Inline greys here were turned around one at a time, which left a white label
 * on a pale chip on light themes.
 */
function PollDurationChips({ options, value, onChange, custom }: Props) {
  const { isLight: themeIsLight } = useAppTheme();
  const isLight = themeIsLight && !isLightToneOn();
  const idleFill = isLight ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.06)";
  const idleEdge = isLight ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.12)";
  const idleInk = isLight ? "rgba(0,0,0,0.6)" : "rgba(255,255,255,0.6)";
  const isPreset = options.some((d) => d.hours === value);
  const [customOpen, setCustomOpen] = useState(!!custom && !isPreset);
  const customPicked = !!custom && (customOpen || !isPreset);

  const chip = (key: string, label: string, selected: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      hitSlop={4}
      className={selected ? "bg-theme-accent border-theme-accent" : undefined}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 8,
        borderWidth: 1,
        ...(selected ? null : { borderColor: idleEdge, backgroundColor: idleFill }),
      }}
    >
      {selected && <Text className="text-theme-accent-foreground" style={{ fontSize: 12, fontWeight: "700" }}>{"✓"}</Text>}
      <Text
        className={selected ? "text-theme-accent-foreground" : undefined}
        style={{ fontSize: 12, fontWeight: "600", ...(selected ? null : { color: idleInk }) }}
      >
        {label}
      </Text>
    </Pressable>
  );

  const days = Math.floor(value / 24);
  const hours = value % 24;
  const set = (d: number, h: number) => onChange(Math.min(POLL_MAX_CUSTOM_HOURS, Math.max(1, d * 24 + h)));
  const stepper = (label: string, amount: number, onStep: (delta: number) => void, canDown: boolean, canUp: boolean) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Text style={{ fontSize: 12, color: idleInk }}>{label}</Text>
      <Pressable
        onPress={() => onStep(-1)}
        disabled={!canDown}
        accessibilityRole="button"
        accessibilityLabel={`${label} -`}
        hitSlop={6}
        style={{ width: 28, height: 28, borderRadius: 8, borderWidth: 1, borderColor: idleEdge, backgroundColor: idleFill, alignItems: "center", justifyContent: "center", opacity: canDown ? 1 : 0.4 }}
      >
        <Icon name="Minus" size={14} color={isLight ? "#111114" : "#FFFFFF"} />
      </Pressable>
      <Text style={{ minWidth: 22, textAlign: "center", fontSize: 14, fontWeight: "700", color: isLight ? "#111114" : "#FFFFFF" }}>{amount}</Text>
      <Pressable
        onPress={() => onStep(1)}
        disabled={!canUp}
        accessibilityRole="button"
        accessibilityLabel={`${label} +`}
        hitSlop={6}
        style={{ width: 28, height: 28, borderRadius: 8, borderWidth: 1, borderColor: idleEdge, backgroundColor: idleFill, alignItems: "center", justifyContent: "center", opacity: canUp ? 1 : 0.4 }}
      >
        <Icon name="Plus" size={14} color={isLight ? "#111114" : "#FFFFFF"} />
      </Pressable>
    </View>
  );

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {options.map((d) => chip(String(d.hours), d.label, !customPicked && value === d.hours, () => {
          setCustomOpen(false);
          onChange(d.hours);
        }))}
        {custom ? chip("custom", custom.label, customPicked, () => setCustomOpen(true)) : null}
      </View>
      {custom && customPicked ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 16 }}>
          {stepper(custom.daysLabel, days, (delta) => set(days + delta, hours), days > 0 && value - 24 >= 1, value + 24 <= POLL_MAX_CUSTOM_HOURS)}
          {stepper(custom.hoursLabel, hours, (delta) => set(days, hours + delta), value - 1 >= 1 && hours > 0, hours < 23 && value + 1 <= POLL_MAX_CUSTOM_HOURS)}
        </View>
      ) : null}
    </View>
  );
}

export default React.memo(PollDurationChips);
