import ReplyTarget, { type Target } from "../Chat/ReplyTarget";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, TouchableOpacity, Modal, Platform, Pressable, ScrollView, useWindowDimensions, StyleSheet, BackHandler, Keyboard } from "react-native";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  Easing,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";
import MessageSurface from "../DM/MessageSurface";
import MessageActionLayer from "../Chat/MessageActionLayer";
import Icon, { type IconName } from "./Icon";
import { PrimeTile } from "./PrimeTile";

// Loaded with the first held picture: comments and chat never need it.
const HeldShapeDim = (props: React.ComponentProps<typeof import("./HeldShapeDim").default>) => {
  const Dim = (require("./HeldShapeDim") as typeof import("./HeldShapeDim")).default;
  return <Dim {...props} />;
};

export interface HoldLayout {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Corner radius of a held picture: only its own shape stays bright, not the whole row. */
  radius?: number;
}

export interface HoldTile {
  key: string;
  icon: IconName;
  label: string;
  onPress: () => void;
  /** The one filled tile (Reply). */
  prime?: boolean;
  destructive?: boolean;
  /** A wide pill on the row under the tiles (Pin, Ban, Delete), not a tile. */
  secondary?: boolean;
}

export interface HoldReactionChip {
  key: string;
  emoji: string;
  selected?: boolean;
}

interface HoldSheetProps {
  preview?: Target;
  visible: boolean;
  layout: HoldLayout | null;
  onClose: () => void;
  onDismiss?: () => void;
  /** Reaction row; null hides it (own comment, signed out). */
  reactions: HoldReactionChip[] | null;
  onReaction?: (key: string) => void;
  /** The "+" at the end of the row, for a full picker. Omit to hide it. */
  onMore?: () => void;
  tiles: HoldTile[];
  /** Show the complete grid on first hold, including Reply. */
  showAllActions?: boolean;
  /** Show the main action tiles in a single horizontally scrollable row. */
  scrollActions?: boolean;
  /** Who reacted: a row between the emoji and the tiles ("👍🔥 3 reactions  >"). */
  summary?: { emojis: string[]; label: string; onPress: () => void } | null;
  meta?: string;
  /** How far the host should slide its list up so the row clears the sheet (0 to settle back). */
  onLift?: (px: number) => void;
  /** Window y the lifted row must stay below (top of a half-height sheet). Defaults to under the top bar. */
  liftTop?: number;
  /** Draw the held row in a glowing card (live chat). Comments keep it bare. */
  frame?: boolean;
  /**
   * Draw over the host screen instead of in an Android dialog window, as web
   * does. The dialog opened a frame late, dropped the keyboard and resized the
   * screen under the lift. The host renders the sheet as its last child.
   */
  inline?: boolean;
  /** Android chat can anchor the actions beside the row without moving the list. */
  keyboardInset?: number | "auto";
  bottomInset?: number;
}

const GAP = 12;
/**
 * One timing for the list slide and the dim/frame over it, so the frame never
 * snaps to the lifted row while the list is still sliding underneath.
 */
export const HOLD_LIFT_TIMING = { duration: 260, easing: Easing.out(Easing.cubic) };
export const HOLD_SETTLE_TIMING = { duration: 200, easing: Easing.out(Easing.cubic) };
const SIDE = 8;
/** The glow card sits this far in from the screen edge: half the row's own 16pt side padding, so the avatar has room inside it. */
export const FRAME_INSET = 6;
const rgba = (c: readonly number[], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

/**
 * For a host list: wrap it in an Animated.View with `style` and `ref`, call
 * `measure()` when a row is held, and pass `onLift` and `top` (as liftTop) to
 * the sheet.
 *
 * The host must also turn the list's scrolling off while a row is held
 * (`scrollEnabled={!held}`). The finger is still down when the list slides up
 * under it, and Android reads that slide as a drag: the list scrolled back by
 * nearly the whole lift, so a held line near the bottom ended up under the
 * sheet and the glow sat on an older line.
 */
export function useHoldLift() {
  const lift = useSharedValue(0);
  const ref = useRef<View>(null);
  const [top, setTop] = useState<number | undefined>(undefined);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -lift.value }] }));
  const onLift = useCallback((px: number) => {
    lift.value = withTiming(px, px ? HOLD_LIFT_TIMING : HOLD_SETTLE_TIMING);
  }, [lift]);
  const measure = useCallback(() => {
    ref.current?.measureInWindow((_x, y) => setTop(y));
  }, []);
  return { style, onLift, ref, top, measure };
}

const ink = [244, 244, 245];

export default function HoldSheet(props: HoldSheetProps) {
  if (Platform.OS === "android" && props.inline && props.keyboardInset !== undefined) {
    if (!props.visible) return null;
    return (
      <MessageActionLayer replyDrawer={!!props.preview} dimBackdrop={props.showAllActions} row={props.layout} keyboardInset={props.keyboardInset}
        bottomInset={props.bottomInset} onClose={props.onClose} radius={20}>
        <HoldActions shown={props} anchored />
      </MessageActionLayer>
    );
  }
  return <SlidingHoldSheet {...props} />;
}

function SlidingHoldSheet(props: HoldSheetProps) {
  const { visible, onClose, onDismiss, onLift, liftTop, frame, inline } = props;
  // While the sheet plays its way out, hosts have usually cleared the row,
  // the reactions and the tiles already. Draw the last open state until the
  // exit finishes, so closing slides down instead of vanishing in one frame.
  const snap = useRef(props);
  if (visible) snap.current = props;
  const shown = visible ? props : snap.current;
  let layout = shown.preview ? null : shown.layout;
  // A row that could not be measured comes in as an empty box: treat it as unknown.
  if (layout && !(layout.height > 0)) layout = null;
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = useWindowDimensions();
  const [sheetH, setSheetH] = useState(0);
  // Where the sheet really sits, from its own layout: the window height can
  // leave out the gesture bar on edge-to-edge Android, which put the sheet's
  // top lower than the maths thought and let it cover the held line.
  const [sheetY, setSheetY] = useState(0);
  // Inline: where this layer starts in the window, so window-measured rows line up.
  const rootRef = useRef<View>(null);
  const [originY, setOriginY] = useState<number | null>(inline ? null : 0);
  const measureOrigin = useCallback(() => {
    rootRef.current?.measureInWindow((_x, y) => setOriginY(Number.isFinite(y) ? y : 0));
  }, []);
  useEffect(() => {
    if (!inline || !visible) return;
    // The sheet sits at the foot of the screen, where an open keyboard would cover it.
    Keyboard.dismiss();
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { onClose(); return true; });
    return () => sub.remove();
  }, [inline, visible, onClose]);

  // How far the list slides up so the held row clears the sheet, never past the top bar.
  const lift = useMemo(() => {
    if (!visible || !layout || !sheetH || !onLift || originY === null) return 0;
    const sheetTop = sheetY > 0 ? originY + sheetY : SCREEN_HEIGHT - insets.bottom - SIDE - sheetH;
    const overlap = layout.y + layout.height - (sheetTop - GAP);
    if (overlap <= 0) return 0;
    const headroom = layout.y - Math.max(insets.top + 56, (liftTop ?? 0) + GAP);
    return Math.max(0, Math.min(overlap, headroom));
  }, [visible, layout, sheetH, sheetY, originY, onLift, liftTop, SCREEN_HEIGHT, insets.bottom, insets.top]);

  // The dim and the frame ride the same slide as the host's list.
  const overlayLift = useSharedValue(0);
  const overlayStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -overlayLift.value }] }));
  useEffect(() => {
    const px = visible ? lift : 0;
    onLift?.(px);
    overlayLift.value = withTiming(px, px ? HOLD_LIFT_TIMING : HOLD_SETTLE_TIMING);
  }, [visible, lift, onLift, overlayLift]);
  // A host that unmounts the sheet instead of hiding it still settles back.
  const liftRef = useRef(onLift);
  liftRef.current = onLift;
  useEffect(() => () => liftRef.current?.(0), []);
  // One progress value drives the dim, the frame and the sheet, open and
  // close, on the same curve as the list's lift. It only starts once the layer
  // knows where it sits and how tall the sheet is, so nothing moves while the
  // layer is still invisible and then pops in half way through.
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);
  const ready = originY !== null && sheetH > 0;
  useEffect(() => {
    if (visible) {
      setMounted(true);
      return;
    }
    if (!mounted) return;
    progress.value = withTiming(0, HOLD_SETTLE_TIMING, (finished) => {
      if (finished) runOnJS(setMounted)(false);
    });
  }, [visible, mounted, progress]);
  useEffect(() => {
    if (visible && ready) progress.value = withTiming(1, HOLD_LIFT_TIMING);
  }, [visible, ready, progress]);
  useEffect(() => {
    if (!mounted) { setSheetH(0); setSheetY(0); }
  }, [mounted]);
  const fullyClosed = !visible && !mounted;
  useEffect(() => {
    if (fullyClosed && (inline || Platform.OS !== "ios")) onDismiss?.();
  }, [fullyClosed, inline, onDismiss]);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * (sheetH > 0 ? sheetH + insets.bottom + SIDE + 24 : SCREEN_HEIGHT) }],
  }));

  if (fullyClosed && (!onDismiss || inline)) return null;

  const dim = "rgba(0,0,0,0.55)";
  // Drawn at the row's resting place; overlayStyle slides it with the list.
  const rowTop = layout ? layout.y - (originY ?? 0) : 0;
  const rowH = layout?.height ?? 0;
  // Past the bottom edge, for windows that leave out the navigation bar.
  const dimH = SCREEN_HEIGHT + 200;

  return (
    <Layer inline={!!inline} closing={!visible} visible={!fullyClosed} rootRef={rootRef} onRootLayout={measureOrigin} onClose={onClose} onDismiss={onDismiss}>
      {/* Dim everything but the held row: one wash above it, one below. */}
      <Pressable style={{ flex: 1 }} onPress={visible ? onClose : undefined} accessibilityRole="button" accessibilityLabel={t("common.close")}>
        {shown.preview && !shown.showAllActions ? null : layout && layout.radius != null ? (
          <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: 0, width: SCREEN_WIDTH, height: dimH }, fadeStyle]}>
            <HeldShapeDim width={SCREEN_WIDTH} height={dimH} color={dim} box={{ ...layout, y: rowTop, radius: layout.radius }} />
          </Animated.View>
        ) : layout ? (
          <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }, overlayStyle]}>
            {/* The washes run past the screen edges so the slide never opens a gap. */}
            <Animated.View
              style={[{ position: "absolute", left: 0, right: 0, top: -SCREEN_HEIGHT, height: Math.max(0, rowTop) + SCREEN_HEIGHT, backgroundColor: dim }, fadeStyle]} />
            <Animated.View
              style={[{ position: "absolute", left: 0, right: 0, top: rowTop + rowH, height: SCREEN_HEIGHT * 2, backgroundColor: dim }, fadeStyle]} />
            {/* The held line glows in place: a soft card around the real row. */}
            {frame ? (
              <Animated.View
                style={[{
                  position: "absolute", left: FRAME_INSET, right: FRAME_INSET, top: rowTop, height: rowH,
                  borderRadius: 18, borderWidth: 1, borderColor: rgba(ink, 0.16),
                  backgroundColor: rgba(ink, 0.06),
                  boxShadow: "0px 0px 14px rgba(255,255,255,0.18)",
                }, fadeStyle]}
              />
            ) : null}
          </Animated.View>
        ) : (
          <Animated.View style={[{ flex: 1, backgroundColor: dim }, fadeStyle]} />
        )}
      </Pressable>

      <Animated.View
        onLayout={(e) => { setSheetH(e.nativeEvent.layout.height); setSheetY(e.nativeEvent.layout.y); }}
        pointerEvents={visible ? "auto" : "none"}
        style={[{ position: "absolute", left: SIDE, right: SIDE, bottom: insets.bottom + SIDE }, sheetStyle]}
      >
        {shown.showAllActions ? (
          <ScrollView
            keyboardShouldPersistTaps="always"
            style={{ borderRadius: 20, maxHeight: Math.max(1, SCREEN_HEIGHT - insets.top - insets.bottom - 2 * SIDE) }}
          >
            <HoldActions shown={shown} />
          </ScrollView>
        ) : (
          <Pressable accessible={false} focusable={false}>
            <HoldActions shown={shown} />
          </Pressable>
        )}
      </Animated.View>
    </Layer>
  );
}

function HoldActions({ shown, anchored = false }: { shown: HoldSheetProps; anchored?: boolean }) {
  const { t } = useTranslation();
  const { onReaction, onMore, tiles, reactions, summary, meta, scrollActions, showAllActions } = shown;
  // Colours are written for dark, like the rest of the app: under System
  // Light the JSX tone pass turns them into their daylight versions.
  const { skin, accent, theme } = useAppTheme();
  const inkColor = rgba(ink, 1);
  const chipFill = rgba(ink, 0.1);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => { if (!shown.visible) setExpanded(false); }, [shown.visible]);
  const reply = shown.preview && tiles.find(tile => tile.key === "reply");
  const compact = !!reply && !showAllActions && !expanded;
  const mainTiles = tiles.filter(tile => !tile.secondary && (!compact || tile === reply));
  const sideTiles = tiles.filter((tile) => tile.secondary);
  const columns = showAllActions ? (mainTiles.length === 4 ? 2 : 3) : 4;
  const cols = Math.min(Math.max(mainTiles.length, 1), columns);
  const scroll = scrollActions && !compact;
  const ActionRow = scroll ? ScrollView : View;
  // More than fit the width (someone's recent ones come first): the row side-scrolls, the + stays put.
  const manyReactions = (reactions?.length ?? 0) > 7;
  const ReactionRow: React.ElementType = manyReactions ? ScrollView : View;
  const actionRowPadding = summary ? 6 : reactions && onReaction ? 10 : 0;
  return (
    <View style={{ borderRadius: 20, overflow: "hidden", borderWidth: 1, borderColor: rgba(ink, 0.12), paddingHorizontal: 14, paddingTop: 10, paddingBottom: 16 }}>
      {/* Always the full sheet material: the flush-bar tint a preview used
          was see-through on frosted themes (Winter), so the card and the
          tab bar behind read through the tiles. */}
      {!anchored && <MessageSurface radius={20} />}
      {(!anchored || showAllActions) && <View style={{ alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: rgba(ink, 0.3), marginBottom: 12 }} />}

      {shown.preview && <ReplyTarget {...shown.preview} close={shown.onClose} />}
      {reactions && onReaction && (
        <View style={{ flexDirection: "row", justifyContent: "space-between", paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: rgba(ink, 0.1) }}>
          <ReactionRow
            {...(manyReactions
              ? { horizontal: true, showsHorizontalScrollIndicator: false, keyboardShouldPersistTaps: "handled", style: { flex: 1, marginRight: 8 }, contentContainerStyle: { gap: 8 } }
              : { style: { flex: 1, flexDirection: "row", justifyContent: "space-between", marginRight: onMore ? 8 : 0 } })}
          >
            {reactions.map((r) => (
              <TouchableOpacity
                key={r.key}
                onPress={() => onReaction(r.key)}
                activeOpacity={0.6}
                accessibilityRole="button"
                accessibilityState={{ selected: !!r.selected }}
                style={{
                  width: 44, flexShrink: manyReactions ? 0 : 1, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center",
                  backgroundColor: r.selected ? (skin || theme === "scroller" ? rgba(accent, 0.24) : rgba(ink, 0.26)) : chipFill,
                  borderWidth: r.selected ? 1.5 : 0, borderColor: skin || theme === "scroller" ? rgba(accent, 0.6) : rgba(ink, 0.6),
                }}
              >
                <Text style={{ fontSize: 24 }}>{r.emoji}</Text>
              </TouchableOpacity>
            ))}
          </ReactionRow>
          {onMore && (
            <TouchableOpacity
              onPress={onMore}
              activeOpacity={0.6}
              accessibilityRole="button"
              accessibilityLabel={t("emojiPicker.moreReactions")}
              style={{ width: 44, flexShrink: 1, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: chipFill }}
            >
              <Icon name="Plus" size={20} color={inkColor} />
            </TouchableOpacity>
          )}
        </View>
      )}

      {summary && (
        <TouchableOpacity
          onPress={summary.onPress}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={summary.label}
          style={{
            flexDirection: "row", alignItems: "center", gap: 10, marginTop: reactions && onReaction ? 12 : 0,
            borderRadius: 16, paddingHorizontal: 14, paddingVertical: 11, backgroundColor: chipFill,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
            {summary.emojis.slice(0, 3).map((e) => <Text key={e} style={{ fontSize: 17 }}>{e}</Text>)}
          </View>
          <Text numberOfLines={1} style={{ flex: 1, color: inkColor, fontSize: 14, fontWeight: "600" }}>{summary.label}</Text>
          <View style={{ opacity: 0.55 }}><Icon name="ChevronRight" size={16} color={inkColor} /></View>
        </TouchableOpacity>
      )}

      {meta ? <Text numberOfLines={anchored ? 1 : undefined} style={{ color: rgba(ink, 0.7), fontSize: 12, paddingHorizontal: 8, paddingTop: 8 }}>{meta}</Text> : null}
      {mainTiles.length > 0 && (
        <ActionRow
          style={scroll
            ? { marginHorizontal: -4 }
            : { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4, paddingTop: actionRowPadding }}
          {...(scroll ? { horizontal: true, keyboardShouldPersistTaps: "always" as const, contentContainerStyle: { paddingTop: actionRowPadding } } : {})}
        >
          {mainTiles.map((tile) => {
            const fg = tile.destructive ? "#f87171" : inkColor;
            const face = {
              borderRadius: 16, paddingTop: 12, paddingBottom: 10, paddingHorizontal: scroll ? 8 : 4,
              alignItems: "center" as const, gap: 6,
            };
            const label = (
              <>
                <Icon name={tile.icon} size={20} color={fg} />
                <Text numberOfLines={showAllActions ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: fg, fontSize: 12, fontWeight: "700", textAlign: "center" }}>{tile.label}</Text>
              </>
            );
            return (
              <View key={tile.key} style={scroll
                ? { minWidth: 76, padding: 4 }
                : { width: `${100 / cols}%`, flexGrow: showAllActions ? 1 : 0, padding: 4 }}>
                {tile.prime ? (
                  <PrimeTile icon={tile.icon} label={tile.label} onPress={tile.onPress} side={scroll ? 8 : 4} />
                ) : (
                  <TouchableOpacity
                    onPress={tile.onPress}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={tile.label}
                    style={{ ...face, backgroundColor: chipFill }}
                  >
                    {label}
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
        </ActionRow>
      )}

      {/* Pin, Ban, Delete: wide pills under the tiles, as in the picked design. */}
      {compact && tiles.length > 1 && (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("communities.pinnedMore")}
          onPress={() => setExpanded(true)} style={{ height: 44, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: inkColor }}>{t("communities.pinnedMore")}</Text>
        </TouchableOpacity>
      )}
      {!compact && sideTiles.length > 0 && (
        <View style={{ flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4, paddingTop: 4 }}>
          {sideTiles.map((tile) => {
            const fg = tile.destructive ? "#f87171" : inkColor;
            return (
              // Two to a row; a long label takes the row for itself.
              <View key={tile.key} style={{ flexGrow: 1, minWidth: "50%", maxWidth: "100%", padding: 4 }}>
                <TouchableOpacity
                  onPress={tile.onPress}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={tile.label}
                  style={{ height: 44, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 12, backgroundColor: chipFill }}
                >
                  <Icon name={tile.icon} size={17} color={fg} />
                  <Text numberOfLines={1} style={{ flexShrink: 1, color: fg, fontSize: 13, fontWeight: "600" }}>{tile.label}</Text>
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

function Layer({ inline, closing, visible, rootRef, onRootLayout, onClose, onDismiss, children }: {
  inline: boolean;
  closing: boolean;
  visible: boolean;
  rootRef: React.RefObject<View | null>;
  onRootLayout: () => void;
  onClose: () => void;
  onDismiss?: () => void;
  children: React.ReactNode;
}) {
  if (!inline) {
    return (
      <Modal visible={visible} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose} onDismiss={onDismiss}>
        {children}
      </Modal>
    );
  }
  return (
    <View
      ref={rootRef}
      collapsable={false}
      onLayout={onRootLayout}
      // While it plays out, taps already go to the chat underneath.
      pointerEvents={closing ? "none" : "auto"}
      style={[StyleSheet.absoluteFill, { zIndex: 1000, elevation: 1000 }]}
    >
      {children}
    </View>
  );
}
