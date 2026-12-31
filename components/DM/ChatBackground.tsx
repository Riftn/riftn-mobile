/**
 * Chat background
 * ===============
 * Each person can put a ready-made picture or their own photo behind any DM or group chat. Only they
 * see it, and every chat keeps its own (saved in chat settings on the server,
 * so it follows them to the website). "Reset to theme" takes it away.
 *
 * The photo covers the chat at zoom 1; `x`/`y` move it in percent of the chat's
 * size and never far enough to show an edge. Drawn the same way as the web
 * (riftn-web src/components/app/chat/ChatBackground.tsx).
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import Slider from "@react-native-community/slider";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { KitButton } from "../page/PageKit";
import { useAppTheme } from "../../context/ThemeContext";
import { toastError } from "../../libs/toast";
import { runWithPermissions } from "../../libs/permissions.util";
import { uploadLiveChatImage } from "../../services/livechat.service";
import type { ChatBackground } from "../../services/dm/dm.api";
import { clampBackground, MAX_BACKGROUND_SCALE } from "../../libs/chat-background";
import { BACKGROUND_GROUPS, isPreset, presetThumb, presetUrl } from "../../libs/chat-background-presets";

const MAX_BYTES = 10 * 1024 * 1024;

/** A soft shade so bubbles stay easy to read on any photo. */
const SHADE = "hsla(0, 0%, 0%, 0.25)";

/** scale then translate, as on the web: a move of x% is x% of the chat, inside the zoom. */
function photoTransform(bg: Pick<ChatBackground, "scale" | "x" | "y">, size: { w: number; h: number }) {
  return [
    { scale: bg.scale },
    { translateX: (bg.x / 100) * size.w },
    { translateY: (bg.y / 100) * size.h },
  ];
}

function Photo({ uri, bg }: { uri: string; bg: Pick<ChatBackground, "scale" | "x" | "y"> }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((s) => (s.w === width && s.h === height ? s : { w: width, h: height }));
  };
  return (
    <View style={StyleSheet.absoluteFill} onLayout={onLayout} pointerEvents="none">
      {size.w > 0 && (
        <Image
          source={{ uri }}
          contentFit="cover"
          transition={150}
          cachePolicy="memory-disk"
          style={[StyleSheet.absoluteFill, { transform: photoTransform(bg, size) }]}
        />
      )}
      {isPreset(uri) ? null : <View style={[StyleSheet.absoluteFill, { backgroundColor: SHADE }]} />}
    </View>
  );
}

/**
 * The photo behind a chat's messages. Put it first inside the view that holds
 * the message list, so the list draws over it.
 */
// Memoised: it sits inside the chat screens, which render again on every
// keystroke and incoming line, and the photo only changes when it is saved.
export const ChatBackgroundLayer = memo(function ChatBackgroundLayer({ background }: { background: ChatBackground | null | undefined }) {
  if (!background?.url) return null;
  return (
    <View testID="chat-background" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]} pointerEvents="none">
      <Photo uri={background.url} bg={background} />
    </View>
  );
});

type Picked = { uri: string; mimeType: string; fileName: string };

interface EditorProps {
  visible: boolean;
  onClose: () => void;
  current: ChatBackground | null | undefined;
  /** Your wallet, for the photo upload. */
  walletAddress: string | null | undefined;
  onSave: (background: ChatBackground | null) => Promise<void> | void;
}

/**
 * Chat menu > Background: pick a ready-made one, or a photo to pinch or drag
 * into place, then Save.
 * "Reset to theme" goes back to no photo.
 */
export function ChatBackgroundEditor({ visible, onClose, current, walletAddress, onSave }: EditorProps) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [draft, setDraft] = useState<ChatBackground | null>(current ?? null);
  const [saving, setSaving] = useState(false);
  const [frame, setFrame] = useState({ w: 0, h: 0 });

  useEffect(() => {
    if (!visible) return;
    setPicked(null);
    setDraft(current ?? null);
  }, [visible, current]);

  const shownUrl = picked?.uri ?? draft?.url ?? null;
  const preset = !picked && isPreset(draft?.url);
  const move = useCallback((next: Partial<ChatBackground>) => setDraft((d) => (d ? clampBackground({ ...d, ...next }) : d)), []);

  const pick = () => runWithPermissions(["photos"], async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
      // iPhone photos come back as JPEG rather than HEIC.
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    });
    const asset = result.canceled ? null : result.assets?.[0];
    if (!asset) return;
    const mimeType = asset.mimeType || "image/jpeg";
    if (!/^image\/(jpeg|png|webp|gif)$/.test(mimeType)) {
      toastError(t("chatBackground.wrongType", { defaultValue: "Pick a JPG, PNG, WebP or GIF photo" }));
      return;
    }
    if (asset.fileSize && asset.fileSize > MAX_BYTES) {
      toastError(t("chatBackground.tooBig", { defaultValue: "That photo is over 10 MB" }));
      return;
    }
    setPicked({ uri: asset.uri, mimeType, fileName: asset.fileName || `background.${mimeType.split("/")[1]}` });
    setDraft((d) => ({ url: d?.url ?? "", scale: 1, x: 0, y: 0 }));
  });

  // One finger drags, two pinch. The start values are kept for the whole gesture.
  const start = useRef<ChatBackground | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const fixedRef = useRef(preset);
  fixedRef.current = preset;
  const frameRef = useRef(frame);
  frameRef.current = frame;
  // Built once and read through refs. Every move of the finger saves a new
  // draft and renders this sheet, and a new gesture each time had the
  // detector swap its handlers mid-drag, once per frame.
  const gestures = useMemo(() => {
    const pan = Gesture.Pan()
      .runOnJS(true)
      .maxPointers(1)
      .onStart(() => { start.current = draftRef.current; })
      .onUpdate((e) => {
        const s = start.current;
        const box = frameRef.current;
        if (!s || !box.w || fixedRef.current) return;
        // translate runs inside the zoom, so a finger move of d px is d / scale.
        move({ x: s.x + (e.translationX / box.w) * 100 / s.scale, y: s.y + (e.translationY / box.h) * 100 / s.scale });
      });
    const pinch = Gesture.Pinch()
      .runOnJS(true)
      .onStart(() => { start.current = draftRef.current; })
      .onUpdate((e) => {
        const s = start.current;
        if (s && !fixedRef.current) move({ scale: s.scale * e.scale });
      });
    return Gesture.Simultaneous(pan, pinch);
  }, [move]);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      let url = draft.url;
      if (picked) {
        if (!walletAddress) throw new Error("not signed in");
        url = (await uploadLiveChatImage(picked.uri, picked.mimeType, picked.fileName, walletAddress)).url;
      }
      if (!url) throw new Error("no url");
      await onSave(clampBackground({ ...draft, url }));
      onClose();
    } catch {
      toastError(t("chatBackground.saveFailed", { defaultValue: "Couldn't save the background, try again" }));
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    setSaving(true);
    try {
      await onSave(null);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const changed = !!picked || (draft && current
    ? draft.url !== current.url || draft.scale !== current.scale || draft.x !== current.x || draft.y !== current.y
    : preset);

  return (
    <GlassModal visible={visible} onClose={() => { if (!saving) onClose(); }} presentation="bottom" scrollable maxHeight="90%" dismissible={!saving}>
      <View testID="chat-background-editor" style={{ paddingHorizontal: 16, paddingBottom: 24, paddingTop: 4 }}>
        <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: "600" }}>
          {t("chatBackground.title", { defaultValue: "Chat background" })}
        </Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 14, marginTop: 2, marginBottom: 12 }}>
          {t("chatBackground.onlyYou", { defaultValue: "Only you see it. Each chat keeps its own." })}
        </Text>

        <View style={{ alignSelf: "center", width: "48%", maxWidth: 190 }}>
          <GestureDetector gesture={gestures}>
            <View
              onLayout={(e) => setFrame({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
              style={{ aspectRatio: 9 / 16, width: "100%", borderRadius: 16, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: "hsla(0, 0%, 50%, 0.08)" }}
            >
              {shownUrl && draft ? (
                <>
                  <Photo uri={shownUrl} bg={draft} />
                  {/* A pair of bubbles, so you can judge how the chat reads on it. */}
                  <View pointerEvents="none" style={{ position: "absolute", left: 10, right: 10, bottom: 14, gap: 8 }}>
                    <View style={{ alignSelf: "flex-start", maxWidth: "75%", backgroundColor: "#27272A", borderRadius: 16, borderBottomLeftRadius: 6, paddingHorizontal: 12, paddingVertical: 8 }}>
                      <Text style={{ color: "#FFFFFF", fontSize: 13 }}>{t("chatBackground.sampleThem", { defaultValue: "Looks good!" })}</Text>
                    </View>
                    <View style={{ alignSelf: "flex-end", maxWidth: "75%", backgroundColor: "#FFFFFF", borderRadius: 16, borderBottomRightRadius: 6, paddingHorizontal: 12, paddingVertical: 8 }}>
                      <Text style={{ color: "#0B0B0C", fontSize: 13 }}>{t("chatBackground.sampleYou", { defaultValue: "Thanks 🙌" })}</Text>
                    </View>
                  </View>
                </>
              ) : (
                <Pressable
                  onPress={() => { void pick(); }}
                  accessibilityRole="button"
                  style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8 }}
                >
                  <Icon name="Images" size={32} color={colors.mutedForeground} />
                  <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{t("chatBackground.pick", { defaultValue: "Choose a photo" })}</Text>
                </Pressable>
              )}
            </View>
          </GestureDetector>

          {shownUrl && draft && !preset && (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 10 }}>
                <Pressable
                  onPress={() => move({ scale: draft.scale / 1.2 })}
                  accessibilityRole="button"
                  accessibilityLabel={t("chatBackground.zoomOut", { defaultValue: "Zoom out" })}
                  hitSlop={6}
                  style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
                >
                  <Icon name="Minus" size={16} color={colors.foreground} />
                </Pressable>
                <Slider
                  style={{ flex: 1, height: 32 }}
                  minimumValue={1}
                  maximumValue={MAX_BACKGROUND_SCALE}
                  value={draft.scale}
                  onValueChange={(v) => move({ scale: v })}
                  minimumTrackTintColor={colors.foreground}
                  maximumTrackTintColor={colors.border}
                  thumbTintColor={colors.foreground}
                  accessibilityLabel={t("chatBackground.zoom", { defaultValue: "Zoom" })}
                />
                <Pressable
                  onPress={() => move({ scale: draft.scale * 1.2 })}
                  accessibilityRole="button"
                  accessibilityLabel={t("chatBackground.zoomIn", { defaultValue: "Zoom in" })}
                  hitSlop={6}
                  style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
                >
                  <Icon name="Plus" size={16} color={colors.foreground} />
                </Pressable>
              </View>
            </>
          )}
        </View>

        {BACKGROUND_GROUPS.map(({ key, names }) => {
          const title = key === "lines"
            ? t("chatBackground.lines", { defaultValue: "Fine lines" })
            : t("chatBackground.landscapes", { defaultValue: "Landscapes" });
          return (
            <View key={key} style={{ marginTop: 14, gap: 8 }}>
              <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{title}</Text>
              <View style={{ flexDirection: "row", gap: 6 }}>
                {names.map((name, i) => {
                  const on = preset && draft?.url === presetUrl(name);
                  return (
                    <Pressable
                      key={name}
                      onPress={() => { setPicked(null); setDraft({ url: presetUrl(name), scale: 1, x: 0, y: 0 }); }}
                      disabled={saving}
                      accessibilityRole="button"
                      accessibilityLabel={`${title} ${i + 1}`}
                      accessibilityState={{ selected: on }}
                      style={{ flex: 1 }}
                    >
                      <View style={{ aspectRatio: 1, borderRadius: 12, borderWidth: 2, padding: 2, borderColor: on ? colors.foreground : "transparent" }}>
                        <Image source={{ uri: presetThumb(name) }} contentFit="cover" cachePolicy="memory-disk" style={{ flex: 1, borderRadius: 8 }} />
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          );
        })}

        <View style={{ flexDirection: "row", gap: 8, marginTop: 16 }}>
          <KitButton
            variant="quiet"
            style={{ flex: 1 }}
            disabled={saving}
            onPress={() => { void pick(); }}
            label={shownUrl && !preset
              ? t("chatBackground.change", { defaultValue: "Change photo" })
              : t("chatBackground.pick", { defaultValue: "Choose a photo" })}
          />
          <KitButton
            style={{ flex: 1 }}
            disabled={saving || !shownUrl || !changed}
            onPress={() => { void save(); }}
            icon={saving ? <ActivityIndicator size="small" color="#0B0B0C" /> : undefined}
            label={saving ? "" : t("chatBackground.save", { defaultValue: "Save" })}
          />
        </View>
        {!!current?.url && (
          <Pressable
            onPress={() => { void reset(); }}
            disabled={saving}
            accessibilityRole="button"
            style={{ alignSelf: "center", height: 44, justifyContent: "center", paddingHorizontal: 12, marginTop: 8 }}
          >
            <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{t("chatBackground.reset", { defaultValue: "Reset to theme" })}</Text>
          </Pressable>
        )}
      </View>
    </GlassModal>
  );
}
