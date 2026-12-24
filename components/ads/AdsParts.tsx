/** The small pieces every Ads Manager view shares. */
import React from "react";
import { Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import GlassModal from "../ui/GlassModal";
import CustomSwitch from "../ui/CustomSwitch";
import { SheetScrollView } from "../ui/DraggableSheet";
import { useAppTheme } from "../../context/ThemeContext";
import { TokenAmount } from "../common/TokenAmount";
import { KitButton, PageEmpty, PageSection, useKitColors } from "../page/PageKit";
import { TOKENS_PER_USD } from "../../libs/adsManager";
import { useAdPayWith } from "../../libs/adsPrefs";
import { formatCount } from "../../libs/format-count";
import type { AdCreative } from "../../hooks/useAds";

export const usd = (value: number | null | undefined) =>
  `$${Number(value ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** An ad amount in Tokens or $, whichever the person picked. */
export function AdMoney({ value, size = 13, bold }: { value: number | null | undefined; size?: number; bold?: boolean }) {
  const [payWith] = useAdPayWith();
  const style = { color: "#FFFFFF", fontSize: size, fontWeight: bold ? "700" as const : "500" as const };
  if (payWith === "usd") return <Text numberOfLines={1} style={style}>{usd(value)}</Text>;
  return <TokenAmount amount={formatCount(Math.round(Number(value ?? 0) * TOKENS_PER_USD))} size={size} style={style} />;
}

export function AdPicture({ creative, wide, fill }: { creative?: Pick<AdCreative, "kind" | "media_url" | "thumbnail_url"> | null; wide?: boolean; fill?: boolean }) {
  const c = useKitColors();
  const uri = creative?.kind === "video" ? creative.thumbnail_url : creative?.media_url;
  const frame: ViewStyle = { borderRadius: c.isMinimal || fill || (wide && !c.scroller) ? 0 : 8, overflow: "hidden", backgroundColor: c.chipBg, alignItems: "center", justifyContent: "center", ...(fill ? StyleSheet.absoluteFillObject : wide ? { width: "100%", aspectRatio: 1.4 } : { width: 48, height: 48 }) };
  return (
    <View style={frame}>
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="disk" />
        : <Icon name={creative?.kind === "video" ? "Video" : "Type"} size={18} color="#D4D4D8" />}
    </View>
  );
}

interface Option<T> { id: T; label: string }

/** Pick one. `segment` sits in a tray, otherwise the choices are outlined and share the row. */
export function AdChoice<T extends string | number>({ value, onChange, options, segment, grow, disabled, label }: {
  value: T;
  onChange: (value: T) => void;
  options: readonly Option<T>[];
  segment?: boolean;
  grow?: boolean;
  disabled?: boolean;
  label: string;
}) {
  const c = useKitColors();
  const radius = c.isMinimal ? 0 : 8;
  return (
    <View accessibilityLabel={label} style={segment ? [styles.segment, { backgroundColor: c.chipBg, borderRadius: radius && 12 }] : styles.chips}>
      {options.map((option) => {
        const on = option.id === value;
        return (
          <Pressable key={option.id} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: on, disabled }} onPress={() => onChange(option.id)}
            style={[{ opacity: disabled ? 0.45 : 1 }, (grow || !segment) && { flexGrow: 1 }]}>
            <View style={[styles.choice, { borderRadius: radius }, !segment && { minHeight: 40, borderWidth: 1, borderColor: on ? "transparent" : c.hairline }, on && { backgroundColor: c.activeBg }]}>
              <Text style={[styles.choiceLabel, { color: on ? c.activeInk : "#FFFFFF" }]}>{option.label}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Why something is stopping you. */
export function AdError({ text }: { text?: string | false }) {
  const { isLight } = useAppTheme();
  return text ? <Text accessibilityRole="alert" style={{ fontSize: 13, lineHeight: 18, color: isLight ? "#991B1B" : "#FCA5A5" }}>{text}</Text> : null;
}

export function AdField({ label, error, ...input }: TextInputProps & { label: string; /** Why this field is stopping you. */ error?: string | false }) {
  const c = useKitColors();
  return (
    <View style={{ gap: 6, flexGrow: 1, flexShrink: 1 }}>
      <Text style={adStyles.label}>{label}</Text>
      <TextInput placeholderTextColor="#A1A1AA" accessibilityLabel={label} {...input}
        style={[styles.input, { borderRadius: c.isMinimal ? 0 : 10, backgroundColor: c.chipBg, borderColor: error ? "#F87171" : c.hairline }]} />
      <AdError text={error} />
    </View>
  );
}

export function AdSwitchRow({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return (
    <View style={adStyles.between}>
      <Text style={[adStyles.strong, { flexShrink: 1 }]}>{label}</Text>
      <CustomSwitch value={value} onValueChange={onChange} disabled={disabled} accessibilityLabel={label} />
    </View>
  );
}

export function AdSheet({ visible, onClose, onDismiss, locked, title, subtitle, children }: {
  visible: boolean;
  onClose: () => void;
  onDismiss?: () => void;
  /** Money is moving: stay until it is done. */
  locked?: boolean;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <GlassModal visible={visible} onClose={onClose} onDismiss={onDismiss} dismissible={!locked} presentation="bottom" maxHeight="90%">
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheet}>
        <Text accessibilityRole="header" style={styles.sheetTitle}>{title}</Text>
        {subtitle ? <Text style={[adStyles.muted, { marginTop: 4 }]}>{subtitle}</Text> : null}
        <View style={{ marginTop: 16 }}>{children}</View>
      </SheetScrollView>
    </GlassModal>
  );
}

/** Never say "no ads yet" when they only failed to load. */
export function AdsFailed({ retry }: { retry: () => void }) {
  const { t } = useTranslation();
  return <PageSection><PageEmpty icon="ads" title={t("ads.loadFailed")} action={<KitButton label={t("common.retry")} onPress={retry} />} /></PageSection>;
}

export function AdBar({ part, style }: { part: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.bar, style]}>
      <View style={[styles.barFill, { width: `${Math.min(100, Math.max(0, part * 100))}%` }]} />
    </View>
  );
}

export const adStyles = StyleSheet.create({
  muted: { color: "#D4D4D8", fontSize: 13, lineHeight: 18 },
  strong: { color: "#FFFFFF", fontSize: 14, lineHeight: 19, fontWeight: "600" },
  label: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  form: { gap: 14 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  inline: { flexDirection: "row", alignItems: "center", gap: 5 },
  pair: { flexDirection: "row", gap: 12 },
  half: { flex: 1, minWidth: 0 },
});

const styles = StyleSheet.create({
  segment: { flexDirection: "row", gap: 4, padding: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { minHeight: 36, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  choiceLabel: { fontSize: 13, fontWeight: "600" },
  input: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, color: "#FFFFFF", fontSize: 16 },
  sheet: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 28 },
  sheetTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "600" },
  bar: { height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.18)" },
  barFill: { height: "100%", borderRadius: 3, backgroundColor: "#FFFFFF" },
});
