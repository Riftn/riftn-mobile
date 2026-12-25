/**
 * Shared pieces of My Files: the bottom sheet, file badges, sheet rows and the
 * date and error wording. Mirrors the website's components/app/files/MyFilesParts.
 *
 * Dark values only: System Light's tone pass flips the neutrals.
 */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Image } from "expo-image";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { cachedThumb, canThumb, thumbFor } from "../../libs/driveThumbs";
import { useKitColors } from "../page/PageKit";
import { driveErrorCode, fileBadge, type DriveKind } from "../../services/drive.service";

export function errorText(t: TFunction, err: unknown): string {
  switch (driveErrorCode(err)) {
    case "storage_full": return t("myFiles.errFull");
    case "file_not_found": case "folder_not_found": return t("myFiles.errNotFound");
    case "program_file_no_link": return t("myFiles.programNoShare");
    case "unsafe_file": return t("myFiles.errUnsafe");
    case "password_needs_badge": return t("myFiles.errPasswordBadge");
    case "no_people": return t("myFiles.errNoPeople");
    default: return t("myFiles.errGeneric");
  }
}

/** Today, Yesterday, a weekday this week, otherwise a short date. */
export function useWhen() {
  const { t, i18n } = useTranslation();
  return React.useCallback((iso: string | null | undefined) => {
    if (!iso) return "";
    const d = new Date(iso);
    const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
    if (new Date().toDateString() === d.toDateString()) return t("myFiles.today");
    if (days <= 1) return t("myFiles.yesterday");
    if (days < 7) return d.toLocaleDateString(i18n.language, { weekday: "short" });
    return d.toLocaleDateString(i18n.language, { month: "short", day: "numeric" });
  }, [t, i18n.language]);
}

export function relativeChecked(iso: string | null | undefined, t: TFunction): string {
  if (!iso) return t("myFiles.checkedNever");
  const hours = Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000);
  if (hours < 24) return t("myFiles.checkedToday");
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** A bottom drawer on the liquid glass (GlassModal draws SheetGlass). */
export function FilesSheet({ visible, onClose, onShow, title, subtitle, children }: {
  visible: boolean;
  onClose: () => void;
  onShow?: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <GlassModal visible={visible} onClose={onClose} onShow={onShow} presentation="bottom" scrollable>
      <View style={styles.sheet}>
        <Text style={styles.sheetTitle} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={styles.sheetSubtitle}>{subtitle}</Text> : null}
        <View style={{ marginTop: 12 }}>{children}</View>
      </View>
    </GlassModal>
  );
}

const BADGE_TONE: Record<string, string> = {
  image: "#6EE7B7", video: "#C4B5FD", audio: "#FCD34D", pdf: "#FDA4AF",
  text: "#7DD3FC", archive: "#D4D4D8", program: "#D4D4D8", other: "#D4D4D8",
};

/**
 * The file's type badge. With `thumb`, photos and videos show a small preview
 * instead (falls back to the badge while loading or if it fails).
 */
export function FileBadge({ name, kind, size = 40, thumb, id, bytes, trashedAt }: {
  name: string;
  kind: DriveKind | string;
  size?: number;
  thumb?: boolean;
  id?: string;
  bytes?: number;
  trashedAt?: string | null;
}) {
  const c = useKitColors();
  const able = !!thumb && canThumb({ id, kind, size: bytes, trashedAt });
  const [uri, setUri] = React.useState<string | null>(() => (able && id ? cachedThumb(id) ?? null : null));
  const [broken, setBroken] = React.useState(false);
  React.useEffect(() => {
    setBroken(false);
    if (!able || !id) { setUri(null); return; }
    let live = true;
    void thumbFor(id, kind).then((u) => { if (live) setUri(u); });
    return () => { live = false; };
  }, [able, id, kind]);
  const show = able && !!uri && !broken;
  return (
    <View style={[styles.badge, { width: size, height: size, backgroundColor: c.chipBg, borderColor: c.hairline }]}>
      {show ? (
        <>
          <Image
            source={{ uri: uri!, cacheKey: `drive-thumb-${id}` }}
            recyclingKey={id}
            cachePolicy="memory-disk"
            contentFit="cover"
            onError={() => setBroken(true)}
            style={StyleSheet.absoluteFill}
            accessibilityIgnoresInvertColors
          />
          {kind === "video" ? (
            <View style={styles.badgePlay} pointerEvents="none">
              <Icon name="Play" size={Math.round(size * 0.36)} color="#FFFFFF" fill="#FFFFFF" />
            </View>
          ) : null}
        </>
      ) : (
        <Text style={[styles.badgeText, { color: BADGE_TONE[kind] || BADGE_TONE.other }]} numberOfLines={1}>{fileBadge(name)}</Text>
      )}
    </View>
  );
}

/** One tappable row in a sheet: icon tile, label and an optional hint. */
export function SheetRow({ icon, label, hint, onPress, danger, last, right, disabled }: {
  icon: React.ReactNode;
  label: string;
  hint?: string;
  onPress: () => void;
  danger?: boolean;
  last?: boolean;
  right?: React.ReactNode;
  disabled?: boolean;
}) {
  const c = useKitColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: c.hairline, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 },
      ]}
    >
      <View style={[styles.rowIcon, { backgroundColor: c.chipBg }]}>{icon}</View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.rowLabel, danger && { color: "#FDA4AF" }]} numberOfLines={1}>{label}</Text>
        {hint ? <Text style={styles.rowHint} numberOfLines={2}>{hint}</Text> : null}
      </View>
      {right ?? null}
    </Pressable>
  );
}

export const FILES_INK = { text: "#FFFFFF", dim: "#A1A1AA", faint: "#71717A", danger: "#FDA4AF", ok: "#6EE7B7", warn: "#FCD34D" } as const;

const styles = StyleSheet.create({
  sheet: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 24 },
  sheetTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "600" },
  sheetSubtitle: { color: "#A1A1AA", fontSize: 13, lineHeight: 18, marginTop: 4 },
  badge: { borderRadius: 8, borderWidth: 1, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  badgePlay: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.18)" },
  badgeText: { fontSize: 10, fontWeight: "700", letterSpacing: 0.4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 8 },
  rowIcon: { width: 40, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  rowLabel: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  rowHint: { color: "#A1A1AA", fontSize: 13, marginTop: 1 },
});
