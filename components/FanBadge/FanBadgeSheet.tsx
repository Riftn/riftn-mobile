/**
 * Pick a fan badge (Requests c82c50aa), twin of web's
 * components/app/fan-badge/FanBadgeSheet: club colours, jersey pattern and the
 * flag for the chest. Anyone can try the look; only RIFT stakers can save it
 * (the server checks too).
 */
import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import Icon from "../ui/Icon";
import { KitButton } from "../page/PageKit";
import { useAppTheme, useThemeRootStyle } from "../../context/ThemeContext";
import { saveFanBadge, useMyFanBadge, type FanBadgeDemo } from "../../hooks/useFanBadge";
import {
  DEFAULT_FAN_BADGE, FAN_COLOUR_KEYS, FAN_COLOURS, FAN_COUNTRY_KEYS, FAN_PATTERNS, fanCountryName, hx,
  type FanBadge, type FanColour,
} from "../../libs/fanBadge";
import { FanBadgeArt, FlagArt } from "./FanBadgeArt";

const LIGHT_SWATCHES = new Set<FanColour>(["white", "yellow", "gold", "sky"]);

export function FanBadgeSheet({ onClose, onStake, demo }: { onClose: () => void; onStake: () => void; demo?: FanBadgeDemo }) {
  const { t, i18n } = useTranslation();
  const rootStyle = useThemeRootStyle();
  const { isLight } = useAppTheme();
  const { address, state } = useMyFanBadge(demo);
  const [draft, setDraft] = useState<FanBadge>(state?.badge ?? DEFAULT_FAN_BADGE);
  const [saving, setSaving] = useState<"save" | "remove" | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (state?.badge) setDraft(state.badge);
  }, [state?.badge]);

  const line = isLight ? "hsla(240, 8%, 5%, 0.1)" : "hsla(0, 0%, 100%, 0.1)";
  const wash = isLight ? "hsla(240, 8%, 5%, 0.04)" : "hsla(0, 0%, 100%, 0.04)";
  const washOn = isLight ? "hsla(240, 8%, 5%, 0.1)" : "hsla(0, 0%, 100%, 0.12)";
  const lineOn = isLight ? "hsla(240, 8%, 5%, 0.55)" : "hsla(0, 0%, 100%, 0.6)";
  const ink = isLight ? "hsla(240, 8%, 5%, 1)" : "hsla(0, 0%, 100%, 1)";

  const staker = !!state?.staker;
  const saved = state?.badge ?? null;
  const unchanged = !!saved && JSON.stringify(saved) === JSON.stringify(draft);
  const pick = (patch: Partial<FanBadge>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDone(false);
  };

  const run = async (kind: "save" | "remove") => {
    if (!address || saving) return;
    setSaving(kind);
    setError(false);
    try {
      if (!demo) await saveFanBadge(address, kind === "save" ? draft : null);
      setDone(kind === "save");
      if (kind === "remove") setDraft(DEFAULT_FAN_BADGE);
    } catch {
      setError(true);
    } finally {
      setSaving(null);
    }
  };

  const swatches = (field: "primary" | "secondary", label: string) => (
    <View style={{ gap: 8 }}>
      <Text className="text-white" style={{ fontSize: 13, fontWeight: "600" }}>{label}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }} accessibilityRole="radiogroup">
        {FAN_COLOUR_KEYS.map((key) => {
          const on = draft[field] === key;
          return (
            <Pressable
              key={key}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={t(`fanBadge.colour.${key}`)}
              testID={`fan-swatch-${field}-${key}`}
              onPress={() => pick({ [field]: key } as Partial<FanBadge>)}
              style={({ pressed }) => ({ width: `${100 / 7}%`, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}
            >
              <View
                style={{
                  width: on ? 34 : 30,
                  height: on ? 34 : 30,
                  borderRadius: 17,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: hx(FAN_COLOURS[key]),
                  borderWidth: on ? 2 : 1,
                  borderColor: on ? lineOn : line,
                }}
              >
                {on ? <Icon name="Check" size={16} strokeWidth={3} color={LIGHT_SWATCHES.has(key) ? "hsla(240, 8%, 7%, 1)" : "hsla(0, 0%, 100%, 1)"} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  return (
    <GlassModal visible onClose={onClose} presentation="bottom" dragFromContent maxHeight="92%">
      <View style={[{ paddingHorizontal: 16, paddingBottom: 20, gap: 12, flexShrink: 1 }, rootStyle]}>
        <View style={{ alignItems: "center", paddingTop: 12 }}>
          <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: isLight ? "hsla(0, 0%, 0%, 0.15)" : "hsla(0, 0%, 100%, 0.2)" }} />
        </View>
        <View style={{ gap: 2 }}>
          <Text className="text-white text-lg font-semibold">{t("fanBadge.title")}</Text>
          <Text className="text-white/60 text-xs">{t("fanBadge.about")}</Text>
        </View>
        <SheetScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 18, paddingBottom: 8 }}>
          <View style={{ alignItems: "center", paddingVertical: 12 }}>
            <FanBadgeArt badge={draft} size={112} />
          </View>
          {swatches("primary", t("fanBadge.mainColour"))}
          {swatches("secondary", t("fanBadge.secondColour"))}
          <View style={{ gap: 8 }}>
            <Text className="text-white" style={{ fontSize: 13, fontWeight: "600" }}>{t("fanBadge.pattern")}</Text>
            <View style={{ flexDirection: "row", gap: 8 }} accessibilityRole="radiogroup">
              {FAN_PATTERNS.map((pattern) => {
                const on = draft.pattern === pattern;
                return (
                  <Pressable
                    key={pattern}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    testID={`fan-pattern-${pattern}`}
                    onPress={() => pick({ pattern })}
                    style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.85 : 1 })}
                  >
                    <View style={{ alignItems: "center", gap: 6, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: on ? lineOn : line, backgroundColor: on ? washOn : wash }}>
                      <FanBadgeArt badge={{ ...draft, pattern }} size={40} glow={false} />
                      <Text className="text-white" numberOfLines={1} style={{ fontSize: 11, fontWeight: "600" }}>{t(`fanBadge.patterns.${pattern}`)}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View style={{ gap: 8 }}>
            <Text className="text-white" style={{ fontSize: 13, fontWeight: "600" }}>{t("fanBadge.country")}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }} accessibilityRole="radiogroup">
              {FAN_COUNTRY_KEYS.map((country) => {
                const on = draft.country === country;
                return (
                  <Pressable
                    key={country}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    testID={`fan-country-${country}`}
                    onPress={() => pick({ country })}
                    style={({ pressed }) => ({ width: "48.9%", opacity: pressed ? 0.85 : 1 })}
                  >
                    <View style={{ height: 44, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: on ? lineOn : line, backgroundColor: on ? washOn : wash }}>
                      <FlagArt country={country} width={24} />
                      <Text className="text-white" numberOfLines={1} style={{ flex: 1, fontSize: 13, fontWeight: "500" }}>
                        {fanCountryName(country, i18n.language)}
                      </Text>
                      {on ? <Icon name="Check" size={16} strokeWidth={2.5} color={ink} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </SheetScrollView>
        <View style={{ gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: line }}>
          {error ? <Text style={{ textAlign: "center", fontSize: 12, color: isLight ? "hsla(0, 70%, 38%, 1)" : "hsla(0, 90%, 75%, 1)" }}>{t("fanBadge.error")}</Text> : null}
          {!state ? (
            <KitButton variant="quiet" disabled label={t("fanBadge.checking")} />
          ) : staker ? (
            <View style={{ flexDirection: "row", gap: 8 }}>
              {saved ? (
                <KitButton
                  variant="quiet"
                  disabled={!!saving}
                  onPress={() => void run("remove")}
                  label={saving === "remove" ? t("fanBadge.removing") : t("fanBadge.remove")}
                  style={{ flex: 1 }}
                />
              ) : null}
              <KitButton
                disabled={!!saving || unchanged}
                onPress={() => void run("save")}
                label={saving === "save" ? t("fanBadge.saving") : done || unchanged ? t("fanBadge.saved") : t("fanBadge.save")}
                style={{ flex: 2 }}
              />
            </View>
          ) : (
            <>
              <Text className="text-white/60" style={{ fontSize: 12, textAlign: "center" }}>{t("fanBadge.stakersOnly")}</Text>
              <KitButton onPress={onStake} label={t("fanBadge.stakeToUnlock")} />
            </>
          )}
        </View>
      </View>
    </GlassModal>
  );
}
