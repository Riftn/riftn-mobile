/** The small pieces every Careers screen shares. */
import React from "react";
import { Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import { useKitColors } from "../page/PageKit";
import { ShowArtwork } from "../page/Showroom";
import { PagePanel } from "../page/TileCard";
import { getAvatarUrl } from "../../libs/misc";
import { KeepDarkScope } from "../../libs/jsx/tone";
import type { Company } from "../../services/careers.service";

/** Riftn sits first in the list, with its own page. */
export const RIFTN_SLUG = "riftn";

export function PersonPicture({ name, avatar, size = 48 }: { name: string; avatar: string | null; size?: number }) {
  const c = useKitColors();
  const frame = { width: size, height: size, borderRadius: c.isMinimal ? 0 : 10 };
  return avatar ? (
    <Image source={{ uri: getAvatarUrl(avatar, size) }} style={frame} contentFit="cover" cachePolicy="disk" />
  ) : (
    <View style={[frame, styles.letterBox, { backgroundColor: c.chipBg, borderColor: c.hairline }]}>
      <Text style={styles.letter}>{name.charAt(0).toUpperCase()}</Text>
    </View>
  );
}

export function CompanyLogo({ company }: { company: Pick<Company, "name" | "avatarImageUrl"> | "riftn" }) {
  const c = useKitColors();
  if (company !== "riftn") return <PersonPicture name={company.name} avatar={company.avatarImageUrl} />;
  return (
    <KeepDarkScope>
      <View style={[styles.riftn, c.isMinimal && { borderRadius: 0 }]}>
        <Image source={require("../../assets/web-icons/dehub-mark.png")} style={{ width: 28, height: 28 }} contentFit="contain" />
      </View>
    </KeepDarkScope>
  );
}

const COVER_ART = ["16", "14", "42", "11", "04", "20", "26"] as const;
const COVER_TINTS = ["#4a35c9", "#9a4a17", "#0e6b57", "#1f5fa8", "#8a2f5f", "#3d4a63", "#8f2230"] as const;

/** Artwork behind a company, always the same one for the same company. */
export function CompanyCover({ slug }: { slug: string }) {
  if (slug === RIFTN_SLUG) return <ShowArtwork art="16" />;
  const seed = [...slug].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7);
  return <ShowArtwork art={COVER_ART[seed % COVER_ART.length]} tint={COVER_TINTS[Math.floor(seed / COVER_ART.length) % COVER_TINTS.length]} />;
}

export function VerifiedTick() {
  const { t } = useTranslation();
  return (
    <View accessible accessibilityLabel={t("careers.verified")}>
      <Icon name="CircleCheck" size={16} color="hsla(199, 89%, 48%, 1)" />
    </View>
  );
}

/** The same note behind a small info button, for the large picture on Careers. */
export function InterviewInfo({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);
  return (
    <>
      {open ? (
        <Animated.View entering={FadeIn.duration(180)} accessibilityLiveRegion="polite" style={{ gap: 2 }}>
          <Text style={styles.infoTitle}>{t("careers.interviewTitle")}</Text>
          <Text style={styles.infoBody}>{t("careers.interviewBody")}</Text>
        </Animated.View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        {children}
        <Pressable
          onPress={() => setOpen((was) => !was)}
          accessibilityRole="button"
          accessibilityLabel={t("careers.interviewTitle")}
          accessibilityState={{ expanded: open }}
          style={styles.infoButton}
        >
          <Icon name="Info" size={20} color="#FFFFFF" />
        </Pressable>
      </View>
    </>
  );
}

/** Said on every Careers screen, because job scams start with a fee or another app. */
export function InterviewNote({ anywhere = false }: { anywhere?: boolean }) {
  const { t } = useTranslation();
  return (
    <PagePanel>
      <View style={styles.note}>
        <Icon name={anywhere ? "ShieldCheck" : "Video"} size={20} color="#FFFFFF" />
        <View style={{ flex: 1 }}>
          <Text style={styles.noteTitle}>{anywhere ? t("careers.interviewAnywhere") : t("careers.interviewTitle")}</Text>
          <Text style={careersStyles.muted}>{t("careers.interviewBody")}</Text>
        </View>
      </View>
    </PagePanel>
  );
}

export function Field({ label, hint, style, ...input }: { label: string; hint?: string } & TextInputProps) {
  const c = useKitColors();
  return (
    <View style={{ gap: 6 }}>
      <Text style={careersStyles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#8B8D90"
        {...input}
        style={[
          styles.input,
          { backgroundColor: c.chipBg, borderColor: c.hairline, borderRadius: c.isMinimal ? 0 : 10 },
          input.multiline && styles.multiline,
          style,
        ]}
      />
      {hint ? <Text style={careersStyles.muted}>{hint}</Text> : null}
    </View>
  );
}

/** One of a few choices, all in view. */
export function Choices<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  const c = useKitColors();
  return (
    <View style={{ gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={careersStyles.label}>{label}</Text>
      <View style={styles.choices}>
        {options.map((option) => {
          const on = option.id === value;
          return (
            <Pressable key={option.id} onPress={() => onChange(option.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} hitSlop={{ top: 4, bottom: 4 }} style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
              <View style={[styles.choice, { borderRadius: c.isMinimal ? 0 : 8, borderColor: on ? "transparent" : c.hairline, backgroundColor: on ? c.activeBg : c.chipBg }]}>
                <Text style={[styles.choiceLabel, { color: on ? c.activeInk : "#FFFFFF" }]}>{option.label}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function CareersSheet({ visible, onClose, onDismiss, title, subtitle, children }: {
  visible: boolean;
  onClose: () => void;
  onDismiss?: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <GlassModal visible={visible} onClose={onClose} onDismiss={onDismiss} presentation="bottom" maxHeight="88%">
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheet}>
        <Text accessibilityRole="header" style={styles.sheetTitle}>{title}</Text>
        {subtitle ? <Text style={[careersStyles.muted, { marginTop: 4 }]}>{subtitle}</Text> : null}
        <View style={{ marginTop: 16 }}>{children}</View>
      </SheetScrollView>
    </GlassModal>
  );
}

/** Rows split by a hairline. Boxed themes inset them; flat themes line them up with the page. */
export function Rows({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useKitColors();
  return (
    <View style={style}>
      {React.Children.toArray(children).map((row, index) => (
        <View key={index} style={index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.hairline }}>{row}</View>
      ))}
    </View>
  );
}

export const careersStyles = StyleSheet.create({
  root: { flex: 1 },
  content: { width: "100%", maxWidth: 672, alignSelf: "center", paddingTop: 8 },
  islandBtn: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.07)" },
  muted: { color: "#D4D4D8", fontSize: 13, lineHeight: 18 },
  link: { color: "#D4D4D8", fontSize: 13, lineHeight: 18, textDecorationLine: "underline" },
  label: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  title: { color: "#FFFFFF", fontSize: 15, lineHeight: 20, fontWeight: "600" },
  body: { color: "#F4F4F5", fontSize: 14, lineHeight: 21 },
  form: { gap: 16 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  grow: { flexGrow: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
});

const styles = StyleSheet.create({
  letterBox: { alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth },
  letter: { color: "#FFFFFF", fontSize: 17, fontWeight: "700" },
  riftn: { width: 48, height: 48, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "#000000" },
  note: { flexDirection: "row", alignItems: "center", gap: 12 },
  infoButton: { width: 44, height: 44, marginTop: 6, alignItems: "center", justifyContent: "center" },
  infoTitle: { color: "hsla(0, 0%, 100%, 1)", fontSize: 14, fontWeight: "600" },
  infoBody: { color: "hsla(0, 0%, 100%, 0.9)", fontSize: 13, lineHeight: 18 },
  noteTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  input: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, color: "#FFFFFF", fontSize: 16 },
  multiline: { minHeight: 130, textAlignVertical: "top" },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { minHeight: 36, justifyContent: "center", paddingHorizontal: 12, borderWidth: 1 },
  choiceLabel: { fontSize: 13, fontWeight: "600" },
  sheet: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 28 },
  sheetTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "600" },
});
