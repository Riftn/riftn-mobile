/**
 * The ask bar that takes the shelf's place while nobody has a Moment up.
 *
 * "What's on today?" starts a post, the camera and live buttons go straight
 * to a Moment or a livestream, and + opens a sheet with every way to
 * create: Moment, Post, Create NFT, Live, Stage and Status. Each opens its
 * real flow. Create NFT is left out where the store build sells nothing.
 * Same as web's StoryCreatePill.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, TouchableOpacity, View, type ViewStyle } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { getPostQuota } from "../../services/post-quota.service";
import { formatCount } from "../../libs/format-count";
import Icon, { type IconName } from "../ui/Icon";
import { useAuthActions, useUser } from "../../context/AuthContext";
import { GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { TodayBarArtwork, TodayBarPicker, useTodayGestures } from "./TodayBar";
import { useTodayBackground, useTodayBarHidden } from "../../libs/today-bar";
import { useAppTheme } from "../../context/ThemeContext";
import { useAppPrefs } from "../../hooks/useAppPrefs";
import { useFeedViewMode } from "../../libs/feedViewMode";
import { useStages } from "../../context/StageContext";
import { ScreenNames } from "../../navigation/ScreenNames";
import { openStoryCreator } from "../../store/stories.store";
import { SHEET_GLASS_FILL } from "../../theme/sheetGlass";
import { SheetGlassFill } from "../ui/SheetGlass";
import DraggableSheet from "../ui/DraggableSheet";
import SheetBackdrop, { useSheetBackdrop } from "../ui/SheetBackdrop";
import { useSheetClosed } from "../../hooks/useSheetClosed";
import WhenOpened from "../ui/WhenOpened";
import NotesSheet from "../DM/NotesSheet";
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";

type Kind = "moment" | "post" | "nft" | "live" | "stage" | "status";

const ALL_OPTIONS: ReadonlyArray<{ kind: Kind; icon: IconName; label: string; labelKey?: string }> = [
  { kind: "moment", icon: "Camera", label: "Story" },
  { kind: "post", icon: "PenLine", label: "Post" },
  { kind: "nft", icon: "Gem", label: "Create NFT", labelKey: "nftCreate.kindTitle" },
  { kind: "live", icon: "Radio", label: "Live" },
  { kind: "stage", icon: "Mic", label: "Stage" },
  { kind: "status", icon: "MessagesSquare", label: "Status" },
];
const OPTIONS = ALL_OPTIONS.filter((o) => o.kind !== "nft" || DIGITAL_PURCHASES_ENABLED);

const HIDE = 520;

/** Light colours are written as their final hsla values, so the System Light pass leaves them. */
function usePalette() {
  const { isLight, skin } = useAppTheme();
  return useMemo(() => isLight
    ? { ink: "hsla(240,8%,4%,1)", sub: "hsla(240,8%,4%,0.66)", line: "hsla(240,8%,4%,0.12)", fill: "transparent", grab: "hsla(240,8%,4%,0.16)" }
    : { ink: "hsla(0,0%,100%,1)", sub: "rgba(255,255,255,0.62)", line: skin ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.14)", fill: skin ? "rgba(255,255,255,0.07)" : "transparent", grab: "rgba(255,255,255,0.2)" },
  [isLight, skin]);
}

/** What each option opens, plus the status sheet it may need. */
function useCreateFlows() {
  const navigation = useNavigation<any>();
  const { openModal } = useStages();
  const { requireAuth } = useAuthActions();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const pendingPick = useRef<Kind | null>(null);
  const pick = useCallback((kind: Kind) => {
    if (kind === "moment") requireAuth(() => openStoryCreator());
    else if (kind === "post") navigation.navigate(ScreenNames.Upload);
    else if (kind === "nft") requireAuth(() => navigation.push(ScreenNames.Fractions, { tab: "nfts", view: "create", make: "pick" }));
    else if (kind === "live") navigation.navigate(ScreenNames.Upload, { live: true });
    else if (kind === "stage") openModal("create");
    else if (kind === "status") setNotesOpen(true);
  }, [navigation, openModal, requireAuth]);
  const finishPick = useCallback(() => {
    const kind = pendingPick.current;
    pendingPick.current = null;
    if (kind) pick(kind);
  }, [pick]);
  const elements = (
    <>
      {/* Home draws this tile first: the sheet is built on the first tap, not at launch. */}
      <WhenOpened open={menuOpen}>
        {() => (
          <CreateSheet
            visible={menuOpen}
            onClose={() => setMenuOpen(false)}
            onDismiss={finishPick}
            onPick={(kind) => {
              if (pendingPick.current) return;
              pendingPick.current = kind;
              setMenuOpen(false);
            }}
          />
        )}
      </WhenOpened>
      {notesOpen ? (
        <NotesSheet
          visible={notesOpen}
          onClose={() => setNotesOpen(false)}
          onMessage={() => { setNotesOpen(false); navigation.navigate(ScreenNames.DM); }}
        />
      ) : null}
    </>
  );
  return { pick, openMenu: () => setMenuOpen(true), elements, busy: menuOpen || notesOpen };
}

export default function StoryCreateBar() {
  const hidden = useTodayBarHidden();
  return hidden ? null : <VisibleTodayBar />;
}

export function useStoryFeedLineMode() {
  const { isMinimal, theme } = useAppTheme();
  const { feedSeparator } = useAppPrefs();
  const viewMode = useFeedViewMode("home");
  return feedSeparator === "line" && viewMode === "posts" && !isMinimal && theme !== "immersive";
}

function VisibleTodayBar() {
  const { t } = useTranslation();
  const user = useUser() as { displayName?: string; username?: string } | null;
  const { pick, openMenu, elements, busy } = useCreateFlows();
  const [picking, setPicking] = useState(false);
  const showPicker = useCallback(() => setPicking(true), []);
  const gestures = useTodayGestures(showPicker);
  const index = useTodayBackground();
  const palette = usePalette();
  const thinLine = useStoryFeedLineMode();
  const hasArtwork = index >= 0;
  const ink = hasArtwork ? "hsla(0,0%,100%,1)" : palette.ink;
  const optionsLabel = hasArtwork ? t("stories.ask.appearance", "Bar background") : t("stories.ask.hide", "Hide What’s on today?");
  const firstName = (user?.displayName || user?.username || "").trim().split(/\s+/)[0] || "";

  return (
    <View style={[styles.wrap, thinLine && styles.thinLineGap]}>
      <GestureDetector gesture={gestures}>
        <View style={[styles.bar, !hasArtwork && { backgroundColor: palette.fill, borderColor: palette.line }]} collapsable={false}>
          {hasArtwork && <TodayBarArtwork index={index} paused={picking || busy} />}
          <TouchableOpacity style={styles.prompt} activeOpacity={0.85} onPress={() => pick("post")} accessibilityRole="button"
            accessibilityActions={[{ name: "longpress", label: optionsLabel }]}
            onAccessibilityAction={e => { if (e.nativeEvent.actionName === "longpress") showPicker(); }}>
            <Text style={[styles.promptText, !hasArtwork && { color: palette.sub }]} numberOfLines={1}>
              {firstName
                ? t("stories.ask.promptNamed", { name: firstName, defaultValue: "What's on today, {{name}}?" })
                : t("stories.ask.prompt", { defaultValue: "What's on today?" })}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconBtn} activeOpacity={0.85} onPress={() => pick("moment")}
            accessibilityRole="button" accessibilityLabel={t("stories.ask.moment", { defaultValue: "Story" })}>
            <Icon name="Camera" size={20} color={ink} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconBtn} activeOpacity={0.85} onPress={() => pick("live")}
            accessibilityRole="button" accessibilityLabel={t("stories.ask.live", { defaultValue: "Live" })}>
            <Icon name="Radio" size={20} color={ink} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconBtn} activeOpacity={0.85} onPress={openMenu}
            accessibilityRole="button" accessibilityLabel={t("stories.ask.create", { defaultValue: "Create" })}>
            <Icon name="Plus" size={20} color={ink} />
          </TouchableOpacity>
        </View>
      </GestureDetector>
      {picking && <TodayBarPicker index={index} onClose={() => setPicking(false)} />}
      {elements}
    </View>
  );
}

/** First tile of the row while Moments or lives are up: a centred + that opens the same sheet. */
export function StoryCreateTile({ height, children, index, keyStyle, paused }: {
  height: number;
  children: React.ReactNode;
  index: number;
  keyStyle: ViewStyle;
  paused: boolean;
}) {
  const { t } = useTranslation();
  const { openMenu, elements, busy } = useCreateFlows();
  const [picking, setPicking] = useState(false);
  const label = t("stories.ask.create", { defaultValue: "Create" });
  const appearance = t("stories.backdrop", "Background");
  return (
    <>
      <TouchableOpacity
        style={[styles.tile, { height }]}
        activeOpacity={0.85}
        onPress={openMenu}
        delayLongPress={480}
        onLongPress={() => setPicking(true)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityActions={[{ name: "longpress", label: appearance }]}
        onAccessibilityAction={e => { if (e.nativeEvent.actionName === "longpress") setPicking(true); }}
        testID="story-create-tile"
      >
        {index >= 0 && (
          <View pointerEvents="none" style={[keyStyle, styles.tileBackground]}>
            <TodayBarArtwork icon index={index} paused={paused || picking || busy} />
          </View>
        )}
        {children}
      </TouchableOpacity>
      {picking && <TodayBarPicker icon index={index} onClose={() => setPicking(false)} />}
      {elements}
    </>
  );
}

/** Faces only: the + on your own circle. Over your story it creates and the picture plays;
    with nothing of yours up (`children`) the whole circle opens the sheet. */
export function StoryCreatePlus({ children }: React.PropsWithChildren) {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const { openMenu, elements } = useCreateFlows();
  return (
    <>
      <TouchableOpacity
        style={children ? styles.ownFace : styles.ownPlus}
        activeOpacity={0.85}
        onPress={openMenu}
        accessibilityRole="button"
        accessibilityLabel={t("stories.ask.create", { defaultValue: "Create" })}
        testID="story-create-plus"
      >
        {children}
        <View style={[styles.plus, children ? styles.plusLow : styles.plusHigh, { backgroundColor: isLight ? "hsla(240,8%,7%,1)" : "hsla(0,0%,100%,1)" }]} pointerEvents="none">
          <Icon name="Plus" size={12} color={isLight ? "hsla(0,0%,100%,1)" : "hsla(240,8%,4%,1)"} strokeWidth={2.5} />
        </View>
      </TouchableOpacity>
      {elements}
    </>
  );
}

function CreateSheet({ visible, onClose, onDismiss, onPick }: {
  visible: boolean;
  onClose: () => void;
  onDismiss: () => void;
  onPick: (kind: Kind) => void;
}) {
  const { t } = useTranslation();
  // How many of today's posts still reach the home feed, shown under Post.
  // Nothing shows until it is read, never a made-up zero.
  const me = useUser();
  const myAddress = (me?.walletAddress || me?.address || "").toLowerCase();
  const { data: quota } = useQuery({
    queryKey: ["post-quota", "create-menu", myAddress],
    queryFn: getPostQuota,
    enabled: visible && !!myAddress,
    staleTime: 15_000,
  });
  const postHint = (() => {
    const total = myAddress ? quota?.textPostsPerDay : undefined;
    if (typeof total !== "number" || total <= 0) return null;
    const left = Math.max(0, Math.min(total, total - (quota?.textPostsUsed ?? 0)));
    return left > 0
      ? t("mintChain.homePostsLeft", { defaultValue: "{{left}} of {{total}} home feed posts left today", left: formatCount(left), total: formatCount(total) })
      : t("mintChain.homePostsNone", { defaultValue: "No home feed posts left today. New posts go to your profile" });
  })();
  const insets = useSafeAreaInsets();
  const c = usePalette();
  const backdrop = useSheetBackdrop(visible);
  const [isFullyClosed, setIsFullyClosed] = useSheetClosed(visible);
  const y = useSharedValue(HIDE);
  const fade = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setIsFullyClosed(false);
      y.value = withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic) });
      fade.value = withTiming(1, { duration: 240 });
    } else {
      y.value = withTiming(Math.max(y.value, HIDE), { duration: 200, easing: Easing.in(Easing.cubic) }, (finished) => {
        if (finished) runOnJS(setIsFullyClosed)(true);
      });
      fade.value = withTiming(0, { duration: 180 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: Math.min(fade.value, Math.max(0, 1 - y.value / HIDE)),
  }));

  useEffect(() => {
    if (Platform.OS !== "ios" && isFullyClosed) onDismiss();
  }, [isFullyClosed, onDismiss]);

  return (
    <Modal visible={visible || !isFullyClosed} transparent animationType="none" hardwareAccelerated statusBarTranslucent navigationBarTranslucent onRequestClose={onClose} onDismiss={onDismiss}>
      <GestureHandlerRootView style={styles.modalRoot}>
        <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
          <SheetBackdrop backdrop={backdrop} />
          <Pressable style={{ flex: 1 }} onPress={onClose} />
        </Animated.View>
        <DraggableSheet
          offset={y}
          enabled={visible}
          onPullClose={onClose}
          style={[styles.sheet, { paddingBottom: insets.bottom + 12, borderColor: c.line }]}
          testID="story-create-sheet"
        >
          <SheetGlassFill allThemes backdropBlurred={backdrop.blurred} style={[StyleSheet.absoluteFill, { backgroundColor: SHEET_GLASS_FILL }]} />
          <View style={styles.grabWrap}><View style={[styles.grab, { backgroundColor: c.grab }]} /></View>
          <Text style={[styles.title, { color: c.ink }]}>{t("stories.ask.create", { defaultValue: "Create" })}</Text>
          {OPTIONS.map(({ kind, icon, label, labelKey }) => (
            <TouchableOpacity key={kind} style={styles.row} activeOpacity={0.85} onPress={() => onPick(kind)}
              accessibilityRole="menuitem" testID={`story-create-${kind}`}>
              <View style={[styles.rowIcon, { borderColor: c.line }]}>
                <Icon name={icon} size={20} color={c.ink} />
              </View>
              <View style={styles.rowText}>
                <Text style={[styles.rowLabel, { color: c.ink }]}>{t(labelKey ?? `stories.ask.${kind}`, { defaultValue: label })}</Text>
                {kind === "post" && postHint ? <Text style={[styles.rowHint, { color: c.sub }]} numberOfLines={2}>{postHint}</Text> : null}
              </View>
            </TouchableOpacity>
          ))}
        </DraggableSheet>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 6, marginBottom: 10 },
  // The first thin-line post supplies the gap with its own top padding.
  thinLineGap: { marginBottom: 0 },
  bar: {
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingLeft: 4,
    paddingRight: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
    backgroundColor: "#101c38",
    overflow: "hidden",
  },
  prompt: { flex: 1, minWidth: 0, height: 40, justifyContent: "center", paddingLeft: 12, paddingRight: 10 },
  promptText: { color: "hsla(0,0%,100%,1)", fontSize: 15, fontWeight: "500" },
  iconBtn: { width: 40, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  tileBackground: { position: "absolute", overflow: "hidden", backgroundColor: "#101c38", borderWidth: 0 },
  ownFace: { width: 52, height: 52, alignItems: "center", justifyContent: "center" },
  // The tap area reaches past the +, inside the circle's own box.
  ownPlus: { position: "absolute", right: 0, top: 0, width: 30, height: 28 },
  plus: { position: "absolute", right: 0, width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  plusHigh: { top: 0 },
  plusLow: { bottom: 0 },
  tile: { minWidth: 44, alignItems: "center", justifyContent: "center" },
  modalRoot: { flex: 1 },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 8,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: 1,
    overflow: "hidden",
  },
  grabWrap: { alignItems: "center", paddingBottom: 8 },
  grab: { width: 36, height: 4, borderRadius: 2 },
  title: { fontSize: 18, fontWeight: "700", paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  rowIcon: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowLabel: { fontSize: 15, fontWeight: "700", lineHeight: 20 },
  rowHint: { fontSize: 13, fontWeight: "500", lineHeight: 17 },
});
