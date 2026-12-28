/**
 * Settings, Appearance: every icon of the bottom bar with its name, five per
 * row, so one row is one swipe (Requests c0e02780). Hold and drag to
 * rearrange, the same drag and the same saved order as on the bar itself.
 * Create keeps its place, and on Scroller and Immersive so do the first five.
 * Twin of riftn-web components/app/settings/NavIconsSheet.tsx.
 */
import React, { useCallback, useMemo } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { ReorderItem, useReorder } from "../common/Reorder";
import { useAppTheme } from "../../context/ThemeContext";
import { useAuthState, useUser } from "../../context/AuthContext";
import { useKidsMode } from "../../hooks/useKidsMode";
import { applyNavOrder, resetNavOrder, saveNavOrder, useNavOrder } from "../../libs/navOrder";
import { CREATE_ID, DEFAULT_BAR_IDS, allowedBarEntries, barEntryLook, barOrderWithCreate } from "../../navigation/FloatingBottomTabBar";

const COLUMNS = 5;
const SIDE = 12;
const CELL_H = 76;

/** One long word has to fit a fifth of a small phone. */
const nameSize = (name: string) => {
  const longest = Math.max(...name.split(/\s+/).map((word) => word.length));
  return longest > 13 ? 9 : longest > 9 ? 10 : 11;
};

function Cell({ id, locked, lifted }: { id: string; locked: boolean; lifted?: boolean }) {
  const { t } = useTranslation();
  const look = barEntryLook(id);
  if (!look) return null;
  const name = t(look.labelKey);
  return (
    <View style={styles.cell} className={lifted ? "bg-zinc-800" : undefined} accessible accessibilityLabel={name}>
      <Icon name={look.icon} size={22} color="#FFFFFF" />
      <Text className="text-white text-center" style={[styles.name, { fontSize: nameSize(name) }]} numberOfLines={2}>{name}</Text>
      {locked ? <View style={styles.lock}><Icon name="Lock" size={11} color="#FFFFFF" /></View> : null}
    </View>
  );
}

export default function NavIconsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <GlassModal surface="theme" visible={visible} onClose={onClose} presentation="bottom" maxHeight="88%" opaque>
      <NavIconsGrid title={t("settings.navIcons", "Bottom bar icons")} />
    </GlassModal>
  );
}

function NavIconsGrid({ title }: { title: string }) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const { theme } = useAppTheme();
  const { isKidsMode: kids } = useKidsMode();
  const { isSignedIn, needsUsername } = useAuthState();
  const authed = isSignedIn && !needsUsername;
  const user = useUser() as any;
  const wallet = authed ? ((user?.walletAddress || user?.address || "") as string).toLowerCase() || null : null;
  const fixedFirst = !kids && (theme === "scroller" || theme === "immersive") ? theme : null;
  const saved = useNavOrder("bar");
  const all = useMemo(
    () => barOrderWithCreate(applyNavOrder(allowedBarEntries(kids, authed), saved, (e) => e.id).map((e) => e.id), { kids, fixedFirst }),
    [kids, authed, saved, fixedFirst],
  );
  const locked = useMemo(() => new Set(fixedFirst ? all.slice(0, COLUMNS) : [CREATE_ID]), [all, fixedFirst]);
  const ids = useMemo(() => all.filter((id) => !locked.has(id)), [all, locked]);
  const commit = useCallback((next: string[]) => saveNavOrder("bar", next, DEFAULT_BAR_IDS, wallet), [wallet]);
  const reorder = useReorder({ ids, onCommit: commit, liftScale: 1.08 });
  const shown = fixedFirst ? [...all.slice(0, COLUMNS), ...reorder.order] : barOrderWithCreate(reorder.order, { kids, fixedFirst });
  const cell = { width: (Math.min(width, 520) - SIDE * 2) / COLUMNS, height: CELL_H };

  return (
    <View style={styles.sheet}>
      <View style={styles.head}>
        <Text className="text-white text-lg font-semibold">{title}</Text>
        {saved.length ? (
          <Pressable
            onPress={() => reorder.animateChange(() => resetNavOrder("bar", wallet))}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("nav.reorderReset", "Reset")}
            style={({ pressed }) => [styles.reset, pressed && { opacity: 0.6 }]}
            testID="nav-icons-reset"
          >
            <Icon name="RotateCcw" size={18} color="#FFFFFF" />
          </Pressable>
        ) : null}
      </View>
      <Animated.ScrollView
        ref={reorder.scrollRef}
        onLayout={reorder.onViewportLayout}
        scrollEnabled={!reorder.draggingId}
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View style={styles.grid}>
          {/* The first five: what the bar shows before a swipe. */}
          <View className="bg-white/10" style={styles.first} pointerEvents="none" />
          {shown.map((id) =>
            locked.has(id) ? (
              <View key={id} style={cell}><Cell id={id} locked /></View>
            ) : (
              <ReorderItem key={id} id={id} ctx={reorder.ctx} style={cell}>
                <Cell id={id} locked={false} lifted={reorder.draggingId === id} />
              </ReorderItem>
            ),
          )}
        </View>
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { maxHeight: "100%", paddingHorizontal: SIDE, paddingBottom: 12 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44, paddingStart: 4 },
  reset: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  scroll: { flexGrow: 0 },
  grid: { flexDirection: "row", flexWrap: "wrap", alignSelf: "center", width: "100%", maxWidth: 520 - SIDE * 2, paddingBottom: 12 },
  first: { position: "absolute", top: 0, left: 0, right: 0, height: CELL_H, borderRadius: 12 },
  cell: { flex: 1, alignItems: "center", gap: 8, paddingTop: 16, paddingHorizontal: 2, borderRadius: 12 },
  name: { lineHeight: 14 },
  lock: { position: "absolute", top: 10, right: "50%", marginRight: -24, opacity: 0.7 },
});
