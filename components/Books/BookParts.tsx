/**
 * Shared pieces for Riftn Books: copy, drawn covers, the sheet, progress bar,
 * chips, small avatars and time words. The same eight cover palettes are drawn
 * by the website (BookParts.tsx) and the server's share cards.
 *
 * Written dark like the rest of the app; System Light's tone pass flips the
 * greys. Covers and quote cards keep their own colours (KeepDarkScope).
 */
import React, { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import { ScenePane, useKitColors } from "../page/PageKit";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { BOOKS_COPY, type BooksCopyKey } from "../../libs/books-copy";
import { storedAvatarSources } from "../../libs/misc";
import type { Book, BookPerson } from "../../libs/books-api";
import { cdnImage } from "../../libs/cdnImage";
import SmartImage from "../common/SmartImage";

export function useBooksCopy() {
  const { t } = useTranslation();
  return React.useCallback(
    (key: BooksCopyKey, opts?: Record<string, unknown>) =>
      t(`books.${key}`, { defaultValue: BOOKS_COPY[key], defaultValue_one: (BOOKS_COPY as Record<string, string>)[`${key}_one`], ...opts }) as string,
    [t],
  );
}
export type BooksTx = ReturnType<typeof useBooksCopy>;

export const COVER_PALETTES: readonly { top: string; bottom: string; ink: string; accent: string }[] = [
  { top: "#123f3c", bottom: "#0b2a28", ink: "#e9c46a", accent: "#f4d58d" },
  { top: "#5b2a86", bottom: "#d14d9b", ink: "#ffffff", accent: "#ffd6f0" },
  { top: "#f2a93b", bottom: "#c46b1a", ink: "#3b1f05", accent: "#5a300a" },
  { top: "#1ec8d6", bottom: "#0a3d62", ink: "#f2fbff", accent: "#bdf4ff" },
  { top: "#5a1010", bottom: "#240606", ink: "#f1e3d3", accent: "#d9a38c" },
  { top: "#2e4a2a", bottom: "#14240f", ink: "#e8e2c8", accent: "#c7d59f" },
  { top: "#1b1f3b", bottom: "#0a0c1c", ink: "#e6e8ff", accent: "#9fa8ff" },
  { top: "#efe3cf", bottom: "#d9c4a3", ink: "#3a2a1a", accent: "#7a4e2a" },
];

export function paletteOf(style: number | null | undefined) {
  return COVER_PALETTES[Math.abs(style || 0) % COVER_PALETTES.length];
}

/** The reading serif. Literata on the web; the platform's book face here. */
export const SERIF = Platform.select({ ios: "Georgia", android: "serif", default: "serif" }) as string;
export const SANS = Platform.select({ ios: "System", android: "sans-serif", default: "System" }) as string;
/** Rounder, wider face for easier reading. */
export const EASY = Platform.select({ ios: "Avenir Next", android: "sans-serif-medium", default: "System" }) as string;

export const BOOK_INK = "#FFFFFF";
export const BOOK_MUTED = "#A1A1AA";
export const BOOK_FAINT = "#71717A";
export const BOOK_DANGER = "hsla(0, 84%, 64%, 1)";

export function authorName(p: BookPerson | null | undefined, fallback = ""): string {
  if (!p) return fallback;
  return p.displayName || (p.username ? `@${p.username}` : fallback);
}

export function bookByline(book: Pick<Book, "byline"> & { author?: BookPerson }): string {
  return book.byline || authorName(book.author || null);
}

/** Hairline, chip fill and the active key colour for the current theme. */
export function useBookColors() {
  const c = useKitColors();
  return {
    hairline: c.hairline,
    chipBg: c.chipBg,
    activeBg: c.activeBg,
    activeInk: c.activeInk,
    flat: c.flat,
    /** Ink on a primary KitButton (matches its label). */
    primaryInk: c.primaryMaterial ? c.primaryInk : "#0B0B0C",
  };
}

/** One part of a book's page: the theme's pane, or hairlines on the open page.
    It sits in a list with 12 at the sides. */
export function BookPanel({ children }: React.PropsWithChildren) {
  const { hairline } = useBookColors();
  return (
    <ScenePane gutter={12} openStyle={{ marginTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: hairline, paddingVertical: 14 }}>
      {children}
    </ScenePane>
  );
}

type CoverBook = Pick<Book, "title" | "coverStyle" | "coverUrl" | "byline"> & { author?: BookPerson };

/**
 * A drawn cover (title set in the serif on one of eight palettes), or the
 * writer's own image. Pass a width; the 2:3 shape follows.
 */
export function BookCover({ book, width, rounded = 8, style }: { book: CoverBook; width: number; rounded?: number; style?: StyleProp<ViewStyle> }) {
  const p = paletteOf(book.coverStyle);
  const height = Math.round(width * 1.5);
  const { main, sub, size: titleSize, subSize } = coverTitleLayout(book.title, width);
  const byline = bookByline(book).toUpperCase();
  return (
    <KeepDarkScope>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[{ width, height, borderRadius: rounded, overflow: "hidden" }, style as object]}
      >
        {/* Under a picture too: the page's paper shone through until it had loaded. */}
        <LinearGradient colors={[p.top, p.bottom]} style={StyleSheet.absoluteFill} />
        {book.coverUrl ? (
          <SmartImage source={{ uri: cdnImage(book.coverUrl, { width }) }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
        ) : (
          <>
            <LinearGradient
              colors={["rgba(0,0,0,0.35)", "rgba(0,0,0,0)"]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: Math.max(3, width * 0.06) }}
            />
            <View style={{ position: "absolute", left: width * 0.12, right: width * 0.1, top: height * 0.1 }}>
              <Text
                numberOfLines={5}
                style={{ fontFamily: SERIF, fontWeight: "700", color: p.ink, fontSize: titleSize, lineHeight: Math.round(titleSize * 1.08) }}
              >
                {main}
              </Text>
              {sub && subSize ? (
                <Text numberOfLines={3} style={{ fontFamily: SERIF, color: p.accent, fontSize: subSize, lineHeight: Math.round(subSize * 1.15), marginTop: Math.round(titleSize * 0.4) }}>
                  {sub}
                </Text>
              ) : null}
            </View>
            {width >= 56 && byline ? (
              <Text
                numberOfLines={1}
                style={{
                  position: "absolute", left: width * 0.12, right: width * 0.1, bottom: height * 0.08,
                  color: p.accent, fontWeight: "600", fontSize: Math.max(6, Math.round(width * 0.055)), letterSpacing: 0.6,
                }}
              >
                {byline}
              </Text>
            ) : null}
          </>
        )}
      </View>
    </KeepDarkScope>
  );
}

/**
 * Title, subtitle and type sizes for a drawn cover (same rules as riftn.com).
 * A long title keeps its main part big and moves what follows a colon or
 * dash into a small line under it; the size steps down until the main title
 * fits in five lines, so a cover never ends in "...".
 */
export function coverTitleLayout(title: string, width: number): { main: string; sub: string; size: number; subSize: number } {
  const clean = title.trim();
  const cut = clean.search(/\s*(?::|\s[-–—]\s)\s*/);
  const main = cut > 2 ? clean.slice(0, cut).trim() : clean;
  const sub = cut > 2 ? clean.slice(cut).replace(/^\s*(?::|[-–—])\s*/, "").trim() : "";
  const column = width * 0.78;
  const longest = main.split(/\s+/).reduce((a, b) => (b.length > a.length ? b : a), "");
  const floor = width < 56 ? 5 : 8;
  let size = Math.min(Math.round(width * 0.15), Math.floor(column / (Math.max(1, longest.length) * 0.6)));
  const lines = (s: number) => {
    const perLine = Math.max(1, Math.floor(column / (s * 0.55)));
    let n = 1;
    let used = 0;
    for (const word of main.split(/\s+/)) {
      const len = word.length + (used ? 1 : 0);
      if (used + len > perLine && used) { n += 1; used = word.length; } else used += len;
    }
    return n;
  };
  while (size > floor && lines(size) > (sub ? 4 : 5)) size -= 1;
  size = Math.max(floor, size);
  const subSize = width >= 80 && sub ? Math.max(7, Math.round(size * 0.5)) : 0;
  return { main, sub, size, subSize };
}

export function ProgressBar({ value, width, style }: { value: number; width?: number; style?: StyleProp<ViewStyle> }) {
  const { hairline } = useBookColors();
  const pct = Math.max(0, Math.min(1, value || 0));
  return (
    <View style={[{ height: 3, borderRadius: 2, overflow: "hidden", backgroundColor: hairline }, width ? { width } : { alignSelf: "stretch" }, style as object]}>
      <View style={{ height: 3, borderRadius: 2, width: `${pct * 100}%`, backgroundColor: BOOK_INK }} />
    </View>
  );
}

export function PersonDot({ person, size = 18, ring }: { person: BookPerson; size?: number; ring?: boolean }) {
  const letter = (person.displayName || person.username || "?").replace(/^@/, "").charAt(0).toUpperCase();
  const hue = parseInt(person.address.slice(2, 8) || "0", 16) % 360;
  const frame: ViewStyle = { width: size, height: size, borderRadius: size / 2, overflow: "hidden", ...(ring ? { borderWidth: 2, borderColor: "#000000" } : null) };
  // The API answers a stored path ("avatars/0x….jpg"), not a link. A picture
  // that will not load ends on the letter, never on an empty gap.
  const [failed, setFailed] = useState<string[]>([]);
  const stored = person.avatar ? storedAvatarSources(person.avatar, person.address, size) : null;
  const uri = [stored?.uri, stored?.fallbackUri].find((url) => !!url && !failed.includes(url));
  if (uri) {
    return <Image source={{ uri }} onError={() => setFailed((list) => [...list, uri])} style={frame as object} contentFit="cover" cachePolicy="disk" />;
  }
  return (
    <View style={[frame, { alignItems: "center", justifyContent: "center", backgroundColor: `hsla(${hue}, 62%, 48%, 1)` }]}>
      <Text style={{ color: "hsla(0, 0%, 100%, 1)", fontWeight: "700", fontSize: Math.round(size * 0.5) }}>{letter}</Text>
    </View>
  );
}

export function PeopleStack({ people, size = 18 }: { people: BookPerson[]; size?: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {people.slice(0, 4).map((p, i) => (
        <View key={p.address} style={i ? { marginLeft: -6 } : undefined}>
          <PersonDot person={p} size={size} ring />
        </View>
      ))}
    </View>
  );
}

/** "5 min ago", "2 h ago", "3 d ago". */
export function useAgo() {
  const tx = useBooksCopy();
  return (iso: string | null | undefined) => {
    if (!iso) return "";
    const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
    if (mins < 1) return tx("justNow");
    if (mins < 60) return tx("minAgo", { n: mins });
    if (mins < 48 * 60) return tx("hoursAgo", { n: Math.round(mins / 60) });
    return tx("daysAgo", { n: Math.round(mins / 1440) });
  };
}

/** "today", "tomorrow", "in 3 days" for a time ahead. */
export function useAhead() {
  const tx = useBooksCopy();
  return (iso: string | null | undefined) => {
    if (!iso) return "";
    const d = new Date(iso);
    const now = new Date();
    const days = Math.round((new Date(d.toDateString()).getTime() - new Date(now.toDateString()).getTime()) / 86_400_000);
    if (days <= 0) return tx("today");
    if (days === 1) return tx("tomorrow");
    return tx("inDays", { n: days });
  };
}

export function leftText(tx: BooksTx, minutes: number): string {
  if (minutes < 60) return tx("minLeft", { n: Math.max(1, minutes) });
  return tx("hoursLeft", { h: Math.floor(minutes / 60), m: minutes % 60 });
}

export function genreLabel(tx: BooksTx, g: string): string {
  const key = `genre_${g}` as BooksCopyKey;
  return key in BOOKS_COPY ? tx(key) : g;
}

/** Bottom sheet in the app's glass drawer, with a title and optional line under it. */
export function BooksSheet({ visible, onClose, title, subtitle, children }: {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" maxHeight="86%">
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody}>
        <Text numberOfLines={2} style={styles.sheetTitle}>{title}</Text>
        {subtitle ? <Text style={styles.sheetSubtitle}>{subtitle}</Text> : null}
        <View style={{ marginTop: 12 }}>{children}</View>
      </SheetScrollView>
    </GlassModal>
  );
}

/** A filter chip. Selected = solid key colour (white on System, the accent on canvas themes). */
export function BookChip({ active, label, onPress, style, fontFamily }: { active?: boolean; label: string; onPress?: () => void; style?: StyleProp<ViewStyle>; fontFamily?: string }) {
  const c = useBookColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={({ pressed }) => [{ opacity: pressed ? 0.8 : 1 }, style as object]}
    >
      <View style={[styles.chip, active ? { backgroundColor: c.activeBg } : { backgroundColor: c.chipBg, borderWidth: StyleSheet.hairlineWidth, borderColor: c.hairline }]}>
        <Text numberOfLines={1} style={[styles.chipLabel, { color: active ? c.activeInk : BOOK_INK }, fontFamily ? { fontFamily } : null]}>{label}</Text>
      </View>
    </Pressable>
  );
}

/** Small row button used on book rows ("Sample", unlock price). */
export function RowButton({ label, icon, onPress, solid }: { label: string; icon?: React.ReactNode; onPress?: () => void; solid?: boolean }) {
  const c = useBookColors();
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
      <View style={[styles.rowButton, solid ? { backgroundColor: c.activeBg } : { backgroundColor: c.chipBg, borderWidth: StyleSheet.hairlineWidth, borderColor: c.hairline }]}>
        {icon ?? null}
        <Text numberOfLines={1} style={[styles.rowButtonLabel, { color: solid ? c.activeInk : BOOK_INK }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

/** A small read-only tag (genre, age rating, draft). */
export function BookTag({ label, strong }: { label: string; strong?: boolean }) {
  const c = useBookColors();
  return (
    <View style={[styles.tag, { borderColor: c.hairline }, strong && { backgroundColor: c.chipBg }]}>
      <Text numberOfLines={1} style={[styles.tagLabel, { color: strong ? BOOK_INK : "#D4D4D8" }]}>{label}</Text>
    </View>
  );
}

/** A plain text input styled for the books forms. */
export const bookInputStyle = (hairline: string, chipBg: string): ViewStyle => ({
  minHeight: 44, borderRadius: 10, paddingHorizontal: 12, backgroundColor: chipBg, borderWidth: StyleSheet.hairlineWidth, borderColor: hairline,
});

export const booksStyles = StyleSheet.create({
  label: { color: BOOK_MUTED, fontSize: 13, fontWeight: "600" },
  input: { color: BOOK_INK, fontSize: 16, paddingVertical: 10 },
  danger: { height: 42, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "hsla(0, 84%, 60%, 0.15)" },
  dangerLabel: { color: BOOK_DANGER, fontSize: 14, fontWeight: "600" },
});

const styles = StyleSheet.create({
  sheetBody: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 28 },
  sheetTitle: { color: BOOK_INK, fontSize: 17, fontWeight: "600" },
  sheetSubtitle: { color: BOOK_MUTED, fontSize: 13, lineHeight: 18, marginTop: 4 },
  chip: { height: 32, borderRadius: 8, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", flexDirection: "row" },
  chipLabel: { fontSize: 13, fontWeight: "600" },
  rowButton: { height: 32, borderRadius: 8, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 6 },
  rowButtonLabel: { fontSize: 13, fontWeight: "600" },
  tag: { borderRadius: 6, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8, paddingVertical: 2 },
  tagLabel: { fontSize: 12, fontWeight: "600" },
});

/** An icon button for the page header island. */
export function HeaderButton({ icon, label, onPress, active, disabled }: { icon: React.ReactNode; label: string; onPress: () => void; active?: boolean; disabled?: boolean }) {
  const c = useBookColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!active, disabled: !!disabled }}
      style={({ pressed }) => ({ opacity: disabled ? 0.4 : pressed ? 0.75 : 1 })}
    >
      <View style={{ width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: active ? c.chipBg : "transparent" }}>
        {icon}
      </View>
    </Pressable>
  );
}
