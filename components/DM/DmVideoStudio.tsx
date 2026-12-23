/**
 * The DM edit screen, open as soon as a photo or video is picked: a big
 * preview with Cover, Trim, Mirror, Rotate, Hide and Timer (photos get Hide
 * and Timer), a strip of everything picked with + to add more, and Confirm
 * to go back to the chat box. The video can be played and scrubbed here.
 * Nothing is re-encoded; the choices travel with the message and every player
 * applies them. Same flow as dehubweb `DmVideoStudio.tsx`.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import Slider from "@react-native-community/slider";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  TextInput,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useVideoPlayer, VideoView } from "expo-video";
import { mixWhileSilent } from "../../libs/videoAudioMixing";
import { VIDEO_SPEEDS } from "../../libs/post-video-edits";
import { setPlayerProp } from "../../libs/playerProps";
import { MediaControlIcon } from "../common/MediaControlGlyph";
import * as VideoThumbnails from "expo-video-thumbnails";
import { useTranslation as _useCopy } from "react-i18next";
import SmartImage from "../common/SmartImage";
import Icon, { type IconName } from "../ui/Icon";
import { formatAttachmentSize } from "../../libs/attachments";
import {
  fitVideoBox,
  formatClock,
  keptDuration,
  nextQuarterTurn,
  videoTransform,
  type DmVideoOptions,
} from "../../libs/dm-video-options";
import { DESTRUCT_CHOICES, OPEN_CHOICES, destructLabel, isOpenChoice, type DmDestructChoice } from "../../libs/dm-destruct";
import { LOCK_QUICK_PRICES } from "./LockPriceRow";
import { LOCK_DEFAULT_USD, formatLockUsd } from "../../libs/dmLocked";
import { ADJUST_RANGES, DEFAULT_ADJUST, STUDIO_LOOKS, studioColorMatrix, type StudioAdjust, type StudioAdjustKey } from "../../libs/imageFilters";
import { POST_DESTRUCT_CHOICES, postDestructLabel } from "../../libs/post-video-edits";
import { SOUND_MIX_PRESETS, type SoundMix } from "../../libs/soundWindow";
import { useAppTheme } from "../../context/ThemeContext";
import { optionalSkia } from "../../libs/skia";
import VideoTextLayer from "./VideoTextLayer";
import { VIDEO_TEXT_COLORS, VIDEO_TEXT_STYLES, MAX_VIDEO_TEXTS, clampTextSize, newVideoText, type VideoTextItem } from "../../libs/video-text";
import { isDropped, keptPieces, keptSeconds, nextKeptTime, pieceIndexAt, splitAt, toggleDropped, videoPieces, type VideoPiece } from "../../libs/video-pieces";
import { VIDEO_CROP_RATIOS, cropRatioValue, dragCropRect, fitCropRect, isFullCrop, type CropHandle, type CropRatioId, type VideoCropRect } from "../../libs/video-crop";

// The player cannot be colour filtered, so Looks and Adjust paint a still with Skia.
const VideoLookFrame = optionalSkia(() => require("./VideoLookFrame").default as typeof import("./VideoLookFrame").default);

export type Tab = "cover" | "trim" | "text" | "crop" | "speed" | "mirror" | "rotate" | "looks" | "adjust" | "hide" | "timer" | "expire" | "alt" | "sound";
const ADJUST_ORDER: StudioAdjustKey[] = ["light", "contrast", "warmth", "tint", "colour", "fade", "vignette"];

/** Post videos: look, strength and adjust dials. */
export interface StudioColour {
  look?: string;
  strength?: number;
  adjust?: StudioAdjust;
}
const FRAMES = 10;
const MIN_KEEP = 1;
const HANDLE = 14;

// Literal colours: the sheet is dark on every theme.
const WHITE = "#fff";
const MUTED = "#A1A1AA";
const LINE = "rgba(255,255,255,0.15)";

/** One thumbnail in the strip under the preview. */
export interface StudioStripItem {
  key: string;
  uri: string;
  kind: "image" | "video";
  locked?: boolean;
}

interface Props {
  visible: boolean;
  /** Closes the screen and drops everything in it. */
  onClose: () => void;
  uri: string;
  kind?: "image" | "video";
  /** Everything going out together. */
  strip?: StudioStripItem[];
  active?: number;
  onSelect?: (i: number) => void;
  onAddMore?: () => void;
  /** Takes the current photo or video out. */
  onRemove?: () => void;
  /** Self-destruct only exists in DMs. */
  allowTimer?: boolean;
  /** Seconds. */
  duration?: number;
  width?: number;
  height?: number;
  size?: number;
  options: DmVideoOptions;
  onOptionsChange: (o: DmVideoOptions) => void;
  destruct: DmDestructChoice | null;
  onDestructChange: (c: DmDestructChoice | null) => void;
  /** On-open timers: they can open it once more after the countdown runs out. */
  destructReplay?: boolean;
  onDestructReplayChange?: (on: boolean) => void;
  /** A still of the chosen cover frame, for the card and the encrypted preview. */
  onCoverFrame?: (uri: string) => void;
  /** Confirm: keeps the choices and goes back. */
  onConfirm: () => void;
  confirmLabel?: string;
  /** Which tool a video opens on. */
  initialTab?: Tab;
  /** Only these tools (a post keeps Cover and Trim). */
  onlyTabs?: Tab[];
  /** Pay-to-unlock price in DHB; null = not locked. No handler = locking is not offered in this chat. */
  lockPrice?: number | null;
  onLockPriceChange?: (p: number | null) => void;
  /** Photos: opens the full photo editor (crop, looks, draw, text). */
  onEditPhoto?: () => void;
  /** Posts: look + adjust dials (the server bakes them in). */
  colour?: StudioColour;
  onColourChange?: (c: StudioColour) => void;
  /** Posts: how long the post stays up, seconds; null = always. */
  postTimer?: { value: number | null; onChange: (s: number | null) => void };
  /** Posts: alt text. */
  alt?: { value: string; onChange: (v: string) => void };
  /** Posts: pick a cover picture from the device. */
  onUploadCover?: () => void;
  /** The uploaded cover picture, shown on the button. */
  coverPictureUri?: string | null;
  /** Posts: the crop box (part of the turned, mirrored frame) and its shape. */
  crop?: VideoCrop;
  onCropChange?: (c: VideoCrop) => void;
  /** Posts: swap the video for another one from the device. */
  onReplace?: () => void;
  /** Posts: the song laid over the video. */
  sound?: {
    title?: string;
    creator?: string;
    onPick: () => void;
    onClear: () => void;
    /** How loud the song and the video's own sound play on the post. */
    mix?: SoundMix;
    onMixChange?: (mix: SoundMix) => void;
  };
  /** Posts: Split at the playhead and Delete pieces on the Trim strip. */
  pieces?: { splits?: number[]; dropped?: number[]; onChange: (p: { splits?: number[]; dropped?: number[] }) => void };
  /** Posts: words over the whole video (needs Skia to bake them). */
  texts?: { value: VideoTextItem[]; onChange: (t: VideoTextItem[]) => void };
  /** Sheets that open over this screen (an iPhone modal can only stack on the one it is inside). */
  children?: React.ReactNode;
}

export interface VideoCrop {
  rect?: VideoCropRect;
  ratio?: CropRatioId;
}

function useFilmstrip(uri: string, duration: number, enabled: boolean) {
  const [frames, setFrames] = useState<string[]>([]);
  const forUri = useRef(uri);
  useEffect(() => {
    // A different video in the strip needs its own frames.
    if (forUri.current !== uri) { forUri.current = uri; setFrames([]); }
  }, [uri]);
  useEffect(() => {
    if (!enabled || !duration || (frames.length && forUri.current === uri)) return;
    let alive = true;
    (async () => {
      const out: string[] = [];
      for (let i = 0; i < FRAMES && alive; i++) {
        const ms = Math.max(0, Math.floor(((duration * (i + 0.5)) / FRAMES) * 1000));
        try {
          const res = await VideoThumbnails.getThumbnailAsync(uri, { time: ms, quality: 0.4 });
          out.push(res.uri);
        } catch {
          out.push("");
        }
        if (alive) setFrames([...out]);
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri, duration, enabled]);
  return frames;
}

function DmVideoStudio({
  visible, onClose, uri, duration = 0, width, height, size, options, onOptionsChange,
  destruct, onDestructChange, destructReplay = false, onDestructReplayChange, onCoverFrame, onConfirm, confirmLabel, initialTab = "trim", onlyTabs,
  lockPrice = null, onLockPriceChange, onEditPhoto,
  kind = "video", strip, active = 0, onSelect, onAddMore, onRemove, allowTimer = true,
  colour, onColourChange, postTimer, alt, onUploadCover, coverPictureUri,
  crop, onCropChange, onReplace, sound, children, pieces: piecesProp, texts: textsProp,
}: Props) {
  const isVideo = kind === "video";
  const { t: _copy } = _useCopy();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const [pickedTab, setTab] = useState<Tab>(initialTab);
  const [playing, setPlaying] = useState(true);
  const [scrubW, setScrubW] = useState(0);
  const tab: Tab = isVideo ? pickedTab : (pickedTab === "timer" && allowTimer ? "timer" : "hide");
  const [stripW, setStripW] = useState(0);
  const [now, setNow] = useState(options.trimStart ?? 0);
  const frames = useFilmstrip(uri, duration, visible && isVideo && (tab === "trim" || tab === "cover" || tab === "looks"));
  const [adjustKey, setAdjustKey] = useState<StudioAdjustKey>("light");
  const adjust = colour?.adjust ?? DEFAULT_ADJUST;
  const strength = colour?.strength ?? 100;
  const colourMatrix = studioColorMatrix(colour?.look, strength, adjust);
  const setColour = (patch: Partial<StudioColour>) => onColourChange?.({ ...colour, ...patch });
  // Looks / Adjust: a still of the current frame with the colour painted on.
  const colourTab = tab === "looks" || tab === "adjust";
  const [still, setStill] = useState<string | null>(null);
  useEffect(() => {
    if (!visible || !isVideo || !colourTab || !VideoLookFrame) return;
    let alive = true;
    try { player.pause(); } catch { /* ignore */ }
    VideoThumbnails.getThumbnailAsync(uri, { time: Math.floor(Math.max(0, now) * 1000), quality: 0.8 })
      .then((r) => { if (alive) setStill(r.uri); })
      .catch(() => undefined);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, isVideo, colourTab, uri]);

  const start = options.trimStart ?? 0;
  const end = options.trimEnd ?? duration;
  const splits = piecesProp?.splits;
  const dropped = piecesProp?.dropped;
  const pieceList: VideoPiece[] = piecesProp ? videoPieces(start, end, splits) : [];
  const playPieces = piecesProp && dropped?.length ? keptPieces(start, end, splits, dropped) : null;
  const kept = piecesProp && duration ? keptSeconds(keptPieces(start, end, splits, dropped)) : keptDuration(options, duration);
  const [pickedPiece, setPickedPiece] = useState<number | null>(null);
  const piece = pickedPiece != null && pickedPiece < pieceList.length ? pickedPiece : null;
  const range = useRef<{ start: number; end: number; options: DmVideoOptions; play: VideoPiece[] | null }>({ start, end, options, play: playPieces });
  range.current = { start, end, options, play: playPieces };
  // Words over the video.
  const texts = textsProp?.value ?? [];
  const [textId, setTextId] = useState<string | null>(null);
  const pickedText = texts.find((x) => x.id === textId) ?? null;
  const patchText = (id: string, patch: Partial<VideoTextItem>) => textsProp?.onChange(texts.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const addText = () => {
    const x = newVideoText(texts);
    if (!x || !textsProp) return;
    textsProp.onChange([...texts, x]);
    setTextId(x.id);
  };
  const removeText = (id: string) => { textsProp?.onChange(texts.filter((x) => x.id !== id)); setTextId(null); };
  const set = (patch: Partial<DmVideoOptions>) => onOptionsChange({ ...range.current.options, ...patch });

  const held = useRef(false);
  const player = useVideoPlayer(visible && isVideo ? uri : null, (p) => {
    mixWhileSilent(p);
    p.loop = false;
    p.muted = true;
    p.timeUpdateEventInterval = 0.1;
  });
  // Hear the picked video while editing; the corner icon mutes it.
  const [soundOn, setSoundOn] = useState(true);
  useEffect(() => { setPlayerProp(player, "muted", !soundOn); }, [player, soundOn]);
  // Preview the picked speed (posts only; DMs never set it).
  useEffect(() => {
    try { if (player) player.playbackRate = options.speed ?? 1; } catch {}
  }, [player, options.speed]);
  useEffect(() => {
    if (!visible || !isVideo) return;
    const saved = range.current.options.coverAt;
    held.current = initialTab === "cover" && saved != null;
    const ready = () => {
      try {
        if (held.current) { player.pause(); player.currentTime = range.current.options.coverAt ?? range.current.start; }
        else { if (player.currentTime < range.current.start) player.currentTime = range.current.start; player.play(); }
      } catch { /* source is still loading */ }
    };
    ready();
    const subs = [
      player.addListener("statusChange", ({ status }: { status: string }) => {
        if (status === "readyToPlay") {
          ready();
        }
      }),
      // The preview loops the kept part only.
      player.addListener("timeUpdate", ({ currentTime }: { currentTime: number }) => {
        if (held.current) return;
        setNow(currentTime);
        if (currentTime >= range.current.end - 0.05 || currentTime < range.current.start - 0.2) {
          player.currentTime = range.current.play?.[0]?.[0] ?? range.current.start;
        } else if (range.current.play && player.playing) {
          // Taken-out pieces are skipped while the preview plays.
          const next = nextKeptTime(range.current.play, currentTime);
          if (next == null) player.currentTime = range.current.play[0][0];
          else if (next - currentTime > 0.05) player.currentTime = next;
        }
      }),
      player.addListener("playToEnd", () => { if (!held.current) { player.currentTime = range.current.start; player.play(); } }),
      player.addListener("playingChange", ({ isPlaying }: { isPlaying: boolean }) => setPlaying(isPlaying)),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [player, visible, isVideo]);

  const togglePlay = () => {
    try {
      held.current = false;
      if (player.playing) player.pause();
      else {
        if (player.currentTime >= range.current.end - 0.1) player.currentTime = range.current.start;
        player.play();
      }
    } catch { /* not loaded yet */ }
  };
  // Scrub bar: drag anywhere on it to move through the kept part.
  const scrubTo = (x: number) => {
    if (scrubW <= 0) return;
    const { start: s0, end: e0 } = range.current;
    const t = s0 + Math.min(1, Math.max(0, x / scrubW)) * Math.max(0, e0 - s0);
    if (tab === "cover") { pickCover(t); gesture.current = { x, at: t, ms: 0 }; } else seek(t);
  };
  const scrubPan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => scrubTo(e.nativeEvent.locationX),
    onPanResponderMove: (e) => scrubTo(e.nativeEvent.locationX),
    onPanResponderRelease: () => { if (tab === "cover") void finishCover(); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [scrubW, tab, uri, duration, onCoverFrame]);

  const seek = (sec: number) => { try { player.pause(); player.currentTime = sec; setNow(sec); } catch { /* ignore */ } };

  const toX = (sec: number) => (duration > 0 ? (sec / duration) * stripW : 0);
  const drag = useRef<{ which: "start" | "end"; from: number } | null>(null);
  const responder = (which: "start" | "end") =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        player.pause();
        drag.current = { which, from: which === "start" ? range.current.start : range.current.end };
      },
      onPanResponderMove: (_, g) => {
        if (!drag.current || stripW <= 0) return;
        const next = Math.round((drag.current.from + (g.dx / stripW) * duration) * 10) / 10;
        if (which === "start") {
          const v = Math.max(0, Math.min(range.current.end - MIN_KEEP, next));
          set({ trimStart: v });
          seek(v);
        } else {
          const v = Math.min(duration, Math.max(range.current.start + MIN_KEEP, next));
          set({ trimEnd: v });
          seek(Math.max(0, v - 0.05));
        }
      },
      onPanResponderRelease: () => {
        drag.current = null;
        held.current = false;
        try { player.currentTime = range.current.start; player.play(); } catch { /* ignore */ }
      },
    });
  // Rebuilt when the strip is measured so the move maths sees its width.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const startPan = useMemo(() => responder("start"), [stripW, duration]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const endPan = useMemo(() => responder("end"), [stripW, duration]);

  const splitHere = () => {
    if (!piecesProp) return;
    let at = now;
    try { at = player.currentTime; } catch { /* use the last time seen */ }
    const next = splitAt(start, end, splits, at);
    if (!next) return;
    piecesProp.onChange({ splits: next, dropped });
    setPickedPiece(pieceIndexAt(videoPieces(start, end, next), at));
  };
  const dropPiece = () => {
    if (!piecesProp || piece == null) return;
    piecesProp.onChange({ splits, dropped: toggleDropped(pieceList, dropped, piece) });
  };
  const pickPieceAt = (sec: number) => {
    const i = pieceIndexAt(pieceList, sec);
    setPickedPiece(i);
    const p = pieceList[i];
    if (p) seek(p[0] + 0.01);
  };

  const gesture = useRef<{ x: number; at: number; ms: number } | null>(null);
  const pickCover = (at: number) => {
    held.current = true;
    set({ coverAt: at });
    seek(at);
  };
  const finishCover = async () => {
    const at = gesture.current?.at;
    gesture.current = null;
    if (at == null || !onCoverFrame) return;
    try {
      const res = await VideoThumbnails.getThumbnailAsync(uri, { time: Math.floor(at * 1000), quality: 0.8 });
      onCoverFrame?.(res.uri);
    } catch { /* keep the cover there was */ }
  };

  const previewMaxH = Math.round(winH * 0.42);
  const full = fitVideoBox(width, height, isVideo ? options : {}, winW - 32, previewMaxH);
  // The shown frame's shape (after the turn), which the crop box works in.
  const frameAspect = full.boxW / Math.max(1, full.boxH);
  const cropRatio: CropRatioId = crop?.ratio ?? "original";
  const cropRect = crop?.rect;
  // Outside the Crop tab the preview shows only the kept part: the box takes
  // its shape and the whole frame sits behind it, shifted into place.
  let { boxW, boxH, innerW, innerH } = full;
  let vidLeft = (boxW - innerW) / 2;
  let vidTop = (boxH - innerH) / 2;
  if (isVideo && tab !== "crop" && cropRect && !isFullCrop(cropRect)) {
    const aspect = frameAspect * (cropRect.w / cropRect.h);
    boxW = Math.min(winW - 32, previewMaxH * aspect);
    boxH = boxW / aspect;
    const fw = boxW / cropRect.w;
    const fh = boxH / cropRect.h;
    const side = options.rotate === 90 || options.rotate === 270;
    innerW = side ? fh : fw;
    innerH = side ? fw : fh;
    vidLeft = -cropRect.x * fw + fw / 2 - innerW / 2;
    vidTop = -cropRect.y * fh + fh / 2 - innerH / 2;
  }
  const pickCropRatio = (id: CropRatioId) =>
    onCropChange?.({ ratio: id, rect: id === "free" ? cropRect : fitCropRect(cropRatioValue(id, frameAspect), frameAspect) });
  const rotateCrop = () => {
    const rotate = nextQuarterTurn(options.rotate) || undefined;
    set({ rotate });
    // The frame changes shape: the box starts again in the new one.
    const fa = 1 / frameAspect;
    onCropChange?.({ ratio: cropRatio, rect: cropRatio === "free" ? undefined : fitCropRect(cropRatioValue(cropRatio, fa), fa) });
  };
  const flipCrop = () => {
    set({ mirror: options.mirror ? undefined : true });
    // Keep the same part of the picture inside the box.
    if (cropRect) onCropChange?.({ ratio: cropRatio, rect: { ...cropRect, x: 1 - cropRect.x - cropRect.w } });
  };

  const allTabs: { key: Tab; label: string; icon: IconName }[] = [
    { key: "cover", label: _copy("dmVideo.cover", { defaultValue: "Cover" }), icon: "Image" },
    { key: "trim", label: _copy("dmVideo.trim", { defaultValue: "Trim" }), icon: "Scissors" },
    { key: "text", label: _copy("dmVideo.text", { defaultValue: "Text" }), icon: "Type" },
    { key: "speed", label: _copy("editor.video.speed", { defaultValue: "Speed" }), icon: "Gauge" },
    { key: "crop", label: _copy("upload.studio.crop", { defaultValue: "Crop" }), icon: "Crop" },
    { key: "mirror", label: _copy("dmVideo.mirror", { defaultValue: "Mirror" }), icon: "FlipHorizontal2" },
    { key: "rotate", label: _copy("dmVideo.rotate", { defaultValue: "Rotate" }), icon: "RotateCw" },
    { key: "looks", label: _copy("upload.studio.looks", { defaultValue: "Looks" }), icon: "Palette" },
    { key: "adjust", label: _copy("upload.studio.adjust", { defaultValue: "Adjust" }), icon: "SlidersHorizontal" },
    { key: "hide", label: _copy("dmVideo.hide", { defaultValue: "Hide" }), icon: "EyeOff" },
    { key: "timer", label: _copy("dmVideo.timer", { defaultValue: "Timer" }), icon: "Timer" },
    { key: "expire", label: _copy("dmVideo.timer", { defaultValue: "Timer" }), icon: "Timer" },
    { key: "alt", label: _copy("upload.altTab", { defaultValue: "Alt text" }), icon: "Captions" },
    { key: "sound", label: _copy("editor.video.sound", { defaultValue: "Sound" }), icon: "Music" },
  ];
  // Photos keep Hide (price) and Timer; the rest only means something for a video.
  const tabs = allTabs.filter((t) => (!onlyTabs || onlyTabs.includes(t.key)) &&
    (t.key !== "timer" || allowTimer) && (t.key !== "crop" || !!onCropChange)
    && ((t.key !== "looks" && t.key !== "adjust") || (!!onColourChange && !!VideoLookFrame))
    && (t.key !== "expire" || !!postTimer) && (t.key !== "text" || !!textsProp) && (t.key !== "alt" || !!alt) && (t.key !== "sound" || !!sound)
    && (isVideo || (t.key === "hide" && !!onLockPriceChange) || t.key === "timer"));

  const pill = (active: boolean) => ({
    borderWidth: 1,
    borderColor: active ? WHITE : LINE,
    backgroundColor: active ? WHITE : "transparent",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  });
  const pillText = (active: boolean) => ({ color: active ? "#000" : "#D4D4D8", fontSize: 12, fontWeight: "600" as const });
  const adjustLabel = (k: StudioAdjustKey) =>
    ({
      light: _copy("upload.studio.light", { defaultValue: "Light" }),
      contrast: _copy("upload.studio.contrast", { defaultValue: "Contrast" }),
      warmth: _copy("upload.studio.warmth", { defaultValue: "Warmth" }),
      tint: _copy("upload.studio.tint", { defaultValue: "Tint" }),
      colour: _copy("upload.studio.colour", { defaultValue: "Colour" }),
      fade: _copy("upload.studio.fade", { defaultValue: "Fade" }),
      vignette: _copy("upload.studio.vignette", { defaultValue: "Vignette" }),
    })[k];

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <View style={{ flex: 1, backgroundColor: "#09090B", paddingTop: insets.top, paddingBottom: insets.bottom + 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, paddingVertical: 10 }}>
            <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel={_copy("dmVideo.close", { defaultValue: "Close" })}
              style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: LINE, alignItems: "center", justifyContent: "center" }}>
              <Icon name="X" size={18} color={WHITE} />
            </Pressable>
            <View style={{ backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
              <Text style={{ color: WHITE, fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] }}>
                {isVideo ? (kept != null ? formatClock(kept) : "0:00") : ""}{isVideo && size ? " · " : ""}{size ? formatAttachmentSize(size) : (isVideo ? "" : _copy("dmVideo.photo", { defaultValue: "Photo" }))}
              </Text>
            </View>
<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {onReplace ? (
              <Pressable onPress={onReplace} hitSlop={6} accessibilityRole="button" accessibilityLabel={_copy("upload.changeVideo", { defaultValue: "Change video" })}
                testID="studio-replace"
                style={{ height: 36, borderRadius: 18, borderWidth: 1, borderColor: LINE, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Icon name="Upload" size={15} color={WHITE} />
                <Text style={{ color: WHITE, fontSize: 12, fontWeight: "600" }}>{_copy("editPost.replace")}</Text>
              </Pressable>
            ) : null}
{onRemove ? (
            <Pressable onPress={onRemove} hitSlop={8} accessibilityRole="button" accessibilityLabel={_copy("dmVideo.remove", { defaultValue: "Remove" })}
              testID="studio-remove"
              style={{ width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: LINE, alignItems: "center", justifyContent: "center" }}>
              <Icon name="Trash2" size={17} color={WHITE} />
            </Pressable>
            ) : <View style={{ width: 36 }} />}
            </View>
          </View>

          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <View style={{ width: boxW, height: boxH }}>
            <View style={{ position: "absolute", left: 0, top: 0, width: boxW, height: boxH, borderRadius: 12, overflow: "hidden", backgroundColor: "#000" }}>
              {!isVideo && (
                <SmartImage source={{ uri }} recyclingKey={uri} blurRadius={lockPrice != null ? 28 : undefined} contentFit="cover" style={{ position: "absolute", inset: 0 }} />
              )}
              {visible && isVideo && (
                <VideoView
                  player={player}
                  // A SurfaceView punched through the sound picker opened over
                  // this screen; a TextureView stays under it.
                  surfaceType="textureView"
                  nativeControls={false}
                  contentFit="cover"
                  style={{ position: "absolute", width: innerW, height: innerH, left: vidLeft, top: vidTop, transform: videoTransform(options) }}
                />
              )}
              {isVideo && colourTab && still && VideoLookFrame && (
                <View pointerEvents="none" style={{ position: "absolute", width: innerW, height: innerH, left: vidLeft, top: vidTop, transform: videoTransform(options) }}>
                  <VideoLookFrame uri={still} width={innerW} height={innerH} matrix={colourMatrix} vignette={adjust.vignette} />
                </View>
              )}
              {isVideo && !colourTab && tab !== "crop" && (
                <Pressable onPress={togglePlay} accessibilityRole="button"
                  accessibilityLabel={playing ? _copy("dmVideo.pause", { defaultValue: "Pause" }) : _copy("dmVideo.play", { defaultValue: "Play video" })}
                  style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center" }}>
                  {!playing && (
                    <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(0,0,0,0.45)", borderWidth: 1, borderColor: "rgba(255,255,255,0.35)", alignItems: "center", justifyContent: "center" }}>
                      <Icon name="Play" size={20} color={WHITE} fill={WHITE} />
                    </View>
                  )}
                </Pressable>
              )}
              {isVideo && !colourTab && tab !== "crop" && (
                <Pressable onPress={() => setSoundOn((on) => !on)} hitSlop={10} testID="studio-sound-toggle"
                  accessibilityRole="button" accessibilityLabel={soundOn ? _copy("common.mute") : _copy("common.unmute")}
                  style={{ position: "absolute", top: 8, right: 8, padding: 2 }}>
                  <MediaControlIcon name={soundOn ? "Volume2" : "VolumeX"} size={20} />
                </Pressable>
              )}
              {isVideo && textsProp && tab !== "crop" && (
                <VideoTextLayer
                  texts={texts}
                  width={boxW}
                  height={boxH}
                  editing={tab === "text"}
                  selectedId={textId}
                  onSelect={setTextId}
                  onChange={patchText}
                  placeholder={_copy("dmVideo.textPlaceholder", { defaultValue: "Type here" })}
                />
              )}
              {lockPrice != null && (
                <View pointerEvents="none" style={{ position: "absolute", inset: 0, backgroundColor: "rgba(0,0,0,0.35)", alignItems: "center", justifyContent: "flex-end", paddingBottom: 12 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.65)", paddingHorizontal: 10, paddingVertical: 5 }}>
                    <Icon name="Lock" size={14} color={WHITE} />
                    <Text style={{ color: WHITE, fontSize: 12, fontWeight: "700" }}>{_copy("dmVideo.lockedForUsd", { defaultValue: "Unlock for {{value1}}", value1: formatLockUsd(lockPrice) })}</Text>
                  </View>
                </View>
              )}
              {options.hidden === "reveal" && (
                <View pointerEvents="none" style={{ position: "absolute", inset: 0, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center" }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: 10, paddingVertical: 5 }}>
                    <Icon name="EyeOff" size={14} color={WHITE} />
                    <Text style={{ color: WHITE, fontSize: 12, fontWeight: "700" }}>{_copy("dmVideo.hiddenUntilTap", { defaultValue: "Hidden until they tap it" })}</Text>
                  </View>
                </View>
              )}
              {destruct && (
                <View pointerEvents="none" style={{ position: "absolute", left: 8, top: 8, flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: 7, paddingVertical: 3 }}>
                  <Icon name="Timer" size={12} color={WHITE} />
                  <Text style={{ color: WHITE, fontSize: 11, fontWeight: "600" }}>{isOpenChoice(destruct) ? destructLabel(destruct) : _copy(`dmVideo.destruct.${destruct}`, { defaultValue: destructLabel(destruct) })}</Text>
                  {destructReplay && isOpenChoice(destruct) ? <Icon name="RotateCcw" size={12} color={WHITE} /> : null}
                </View>
              )}
            </View>
              {/* Outside the rounded clip, so the handles that hang past the edge can still be grabbed. */}
              {isVideo && tab === "crop" && (
                <VideoCropOverlay
                  width={boxW}
                  height={boxH}
                  rect={cropRect ?? { x: 0, y: 0, w: 1, h: 1 }}
                  ratio={cropRatioValue(cropRatio, frameAspect)}
                  frameAspect={frameAspect}
                  onChange={(r) => onCropChange?.({ ratio: cropRatio, rect: isFullCrop(r) ? undefined : r })}
                />
              )}
            </View>
          </View>

          {isVideo && duration > 0 && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 10 }}>
              <Pressable onPress={togglePlay} hitSlop={8} accessibilityRole="button"
                accessibilityLabel={playing ? _copy("dmVideo.pause", { defaultValue: "Pause" }) : _copy("dmVideo.play", { defaultValue: "Play video" })}
                style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" }}>
                <Icon name={playing ? "Pause" : "Play"} size={15} color={WHITE} fill={WHITE} />
              </Pressable>
              <View {...scrubPan.panHandlers} onLayout={(e: LayoutChangeEvent) => setScrubW(e.nativeEvent.layout.width)}
                accessibilityRole="adjustable" accessibilityLabel={_copy("dmVideo.scrub", { defaultValue: "Scrub through the video" })}
                style={{ flex: 1, height: 28, justifyContent: "center" }}>
                <View pointerEvents="none" style={{ height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.18)" }}>
                  <View style={{ height: 4, borderRadius: 2, backgroundColor: WHITE, width: `${Math.min(100, Math.max(0, ((now - start) / Math.max(0.1, end - start)) * 100))}%` }} />
                </View>
                <View pointerEvents="none" style={{ position: "absolute", width: 14, height: 14, borderRadius: 7, backgroundColor: WHITE, left: Math.min(scrubW, Math.max(0, ((now - start) / Math.max(0.1, end - start)) * scrubW)) - 7 }} />
              </View>
              <Text style={{ color: MUTED, fontSize: 11, fontVariant: ["tabular-nums"], minWidth: 64, textAlign: "right" }}>
                {formatClock(Math.max(0, now - start))} / {formatClock(kept ?? 0)}
              </Text>
            </View>
          )}

          {/* Everything going out together; + adds more. */}
          {(strip?.length || onAddMore) ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingTop: 8 }}>
              {(strip ?? []).map((it, i) => (
                <Pressable key={it.key} onPress={() => onSelect?.(i)} accessibilityRole="button" accessibilityState={{ selected: i === active }}
                  accessibilityLabel={_copy("dmVideo.editItem", { defaultValue: "Edit item {{value1}}", value1: i + 1 })}
                  style={{ width: 48, height: 48, borderRadius: 8, overflow: "hidden", borderWidth: 2, borderColor: i === active ? WHITE : "transparent", backgroundColor: "#18181B" }}>
                  {it.uri ? <SmartImage source={{ uri: it.uri }} recyclingKey={it.uri} contentFit="cover" style={{ width: "100%", height: "100%" }} /> : null}
                  {it.kind === "video" && <View style={{ position: "absolute", left: 3, bottom: 3 }}><Icon name="Play" size={11} color={WHITE} fill={WHITE} /></View>}
                  {it.locked && <View style={{ position: "absolute", right: 3, top: 3 }}><Icon name="Lock" size={11} color={WHITE} /></View>}
                </Pressable>
              ))}
              {onAddMore && (
                <Pressable onPress={onAddMore} accessibilityRole="button" accessibilityLabel={_copy("dmVideo.addMore", { defaultValue: "Add photos or videos" })}
                  style={{ width: 48, height: 48, borderRadius: 8, borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.35)", alignItems: "center", justifyContent: "center" }}>
                  <Icon name="Plus" size={20} color={WHITE} />
                </Pressable>
              )}
            </ScrollView>
          ) : null}

          {tabs.length > 0 && <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.1)", marginTop: 8 }}
            contentContainerStyle={{ flexGrow: 1, justifyContent: "space-around", gap: tabs.length > 6 ? 4 : 0, paddingHorizontal: tabs.length > 6 ? 6 : 0 }}>
            {!isVideo && onEditPhoto && (
              <Pressable onPress={onEditPhoto} accessibilityRole="button" accessibilityLabel={_copy("upload.studio.title", { defaultValue: "Edit photo" })}
                testID="dm-photo-edit"
                style={{ alignItems: "center", gap: 3, paddingHorizontal: 6, paddingTop: 4, paddingBottom: 8, borderBottomWidth: 2, borderBottomColor: "transparent" }}>
                <Icon name="Pencil" size={18} color={MUTED} />
                <Text style={{ color: MUTED, fontSize: 11 }}>{_copy("common.edit", { defaultValue: "Edit" })}</Text>
              </Pressable>
            )}
            {tabs.map(({ key, label, icon }) => {
              const on = tab === key;
              return (
                <Pressable key={key} onPress={() => setTab(key)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label}
                  style={{ alignItems: "center", gap: 3, paddingHorizontal: 6, paddingTop: 4, paddingBottom: 8, borderBottomWidth: 2, borderBottomColor: on ? WHITE : "transparent" }}>
                  <Icon name={icon} size={18} color={on ? WHITE : MUTED} />
                  <Text style={{ color: on ? WHITE : MUTED, fontSize: 11 }}>{label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={{ paddingHorizontal: 12, paddingTop: 12, minHeight: 104 }}>
            {(tab === "trim" || tab === "cover") && (
              <View>
                <View onLayout={(e: LayoutChangeEvent) => setStripW(e.nativeEvent.layout.width)}
                  style={{ height: 46, borderRadius: 8, overflow: "hidden", flexDirection: "row", backgroundColor: "rgba(255,255,255,0.06)" }}>
                  {frames.length === 0 ? (
                    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><ActivityIndicator size="small" color="rgba(255,255,255,0.6)" /></View>
                  ) : (
                    Array.from({ length: FRAMES }).map((_, i) => (
                      <Pressable key={i} style={{ flex: 1, height: "100%" }} disabled={tab !== "cover" && !(tab === "trim" && pieceList.length > 1)}
                        onPress={(e) => {
                          if (tab === "cover") { const at = Math.min(duration - 0.001, duration * (i + 0.5) / FRAMES); gesture.current = { x: 0, at, ms: 0 }; pickCover(at); void finishCover(); return; }
                          const fw = stripW / FRAMES;
                          pickPieceAt(((i + Math.min(1, Math.max(0, e.nativeEvent.locationX / Math.max(1, fw)))) / FRAMES) * duration);
                        }}
                        accessibilityLabel={_copy("dmVideo.coverAria", { defaultValue: "Tap a frame to set the cover" })}>
                        {frames[i] ? <SmartImage source={{ uri: frames[i] }} recyclingKey={frames[i]} style={{ width: "100%", height: "100%" }} contentFit="cover" /> : null}
                      </Pressable>
                    ))
                  )}
                  {stripW > 0 && tab === "trim" && (
                    <>
                      <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: toX(start), backgroundColor: "rgba(0,0,0,0.7)" }} />
                      <View pointerEvents="none" style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: stripW - toX(end), backgroundColor: "rgba(0,0,0,0.7)" }} />
                      <View pointerEvents="none" style={{ position: "absolute", left: toX(start), width: toX(end) - toX(start), top: 0, bottom: 0, borderTopWidth: 2, borderBottomWidth: 2, borderColor: WHITE }} />
                      {piecesProp && pieceList.map((p, i) => (
                        <View key={`${p[0]}-${p[1]}`} pointerEvents="none" style={{ position: "absolute", left: toX(p[0]), width: toX(p[1]) - toX(p[0]), top: 0, bottom: 0 }}>
                          {isDropped(p, dropped) && <View style={{ position: "absolute", inset: 0, backgroundColor: "rgba(0,0,0,0.78)" }} />}
                          {i > 0 && <View style={{ position: "absolute", left: -1.5, width: 3, top: 0, bottom: 0, backgroundColor: WHITE }} />}
                          {piece === i && pieceList.length > 1 && <View style={{ position: "absolute", inset: 0, borderWidth: 2, borderColor: "#FFD60A", borderRadius: 3 }} />}
                        </View>
                      ))}
                      <View pointerEvents="none" style={{ position: "absolute", left: toX(now) - 1, width: 2, top: 0, bottom: 0, backgroundColor: piecesProp ? "#FFD60A" : "rgba(255,255,255,0.9)" }} />
                      {(["start", "end"] as const).map((which) => (
                        <View key={which} {...(which === "start" ? startPan : endPan).panHandlers}
                          hitSlop={{ left: 12, right: 12, top: 8, bottom: 8 }}
                          accessibilityRole="adjustable"
                          accessibilityLabel={which === "start" ? _copy("upload.trimStart", { defaultValue: "Start of clip" }) : _copy("upload.trimEnd", { defaultValue: "End of clip" })}
                          style={{ position: "absolute", left: toX(which === "start" ? start : end) - HANDLE / 2, width: HANDLE, top: 0, bottom: 0, backgroundColor: WHITE, borderRadius: 4, alignItems: "center", justifyContent: "center" }}>
                          <View style={{ width: 2, height: 16, borderRadius: 1, backgroundColor: "#000" }} />
                        </View>
                      ))}
                    </>
                  )}
                  {stripW > 0 && tab === "cover" && (
                    <View style={{ position: "absolute", inset: 0 }}
                      onStartShouldSetResponder={() => duration > 0}
                      onResponderTerminationRequest={() => false}
                      onResponderGrant={(e) => {
                        const at = Math.max(0, Math.min(duration - 0.001, e.nativeEvent.locationX / stripW * duration));
                        gesture.current = { x: e.nativeEvent.pageX, at, ms: e.timeStamp };
                        pickCover(at);
                      }}
                      onResponderMove={(e) => {
                        const g = gesture.current;
                        if (!g) return;
                        const x = e.nativeEvent.pageX, dx = x - g.x;
                        if (!dx) return;
                        const scale = duration / stripW;
                        const slow = Math.abs(dx) / Math.max(1, e.timeStamp - g.ms) < 0.22;
                        const at = Math.max(0, Math.min(duration - 0.001, g.at + dx * (slow ? Math.min(scale, 1 / 120) : scale)));
                        gesture.current = { x, at, ms: e.timeStamp };
                        pickCover(at);
                      }}
                      onResponderRelease={() => { void finishCover(); }}
                      onResponderTerminate={() => { void finishCover(); }}
                    />
                  )}
                  {stripW > 0 && tab === "cover" && options.coverAt != null && (
                    <View pointerEvents="none" style={{ position: "absolute", left: toX(options.coverAt) - 15, width: 30, top: 0, bottom: 0, borderWidth: 2, borderColor: WHITE, borderRadius: 6 }} />
                  )}
                </View>
                <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
                  {tab === "trim" ? (
                    <>
                      <Text style={{ color: MUTED, fontSize: 11, fontVariant: ["tabular-nums"] }}>{formatClock(start)}</Text>
                      <Text style={{ color: MUTED, fontSize: 11 }}>{_copy("dmVideo.trimHint", { defaultValue: "Drag the ends to trim" })}</Text>
                      <Text style={{ color: MUTED, fontSize: 11, fontVariant: ["tabular-nums"] }}>{formatClock(end)}</Text>
                    </>
                  ) : (
                    <Text style={{ color: MUTED, fontSize: 11 }}>
                      {options.coverAt != null
                        ? _copy("dmVideo.coverSet", { defaultValue: "Cover at {{value1}}", value1: formatClock(options.coverAt) })
                        : _copy("dmVideo.coverHint", { defaultValue: "Tap a frame to make it the cover" })}
                    </Text>
                  )}
                </View>
                {tab === "trim" && piecesProp && (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 }}>
                    <Pressable onPress={splitHere} accessibilityRole="button" testID="studio-split"
                      style={{ flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, borderWidth: 1, borderColor: LINE, paddingHorizontal: 12, paddingVertical: 7 }}>
                      <Icon name="Scissors" size={14} color={WHITE} />
                      <Text style={{ color: WHITE, fontSize: 12, fontWeight: "600" }}>{_copy("dmVideo.split", { defaultValue: "Split" })}</Text>
                    </Pressable>
                    {piece != null && pieceList.length > 1 && (
                      <Pressable onPress={dropPiece} accessibilityRole="button" testID="studio-piece-delete"
                        style={{ flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, borderWidth: 1, borderColor: LINE, paddingHorizontal: 12, paddingVertical: 7 }}>
                        <Icon name={isDropped(pieceList[piece], dropped) ? "Undo2" : "Trash2"} size={14} color={WHITE} />
                        <Text style={{ color: WHITE, fontSize: 12, fontWeight: "600" }}>
                          {isDropped(pieceList[piece], dropped)
                            ? _copy("dmVideo.pieceRestore", { defaultValue: "Put back" })
                            : _copy("dmVideo.pieceDelete", { defaultValue: "Delete" })}
                        </Text>
                      </Pressable>
                    )}
                    {pieceList.length > 1 ? (
                      <Pressable onPress={() => { piecesProp.onChange({}); setPickedPiece(null); }} accessibilityRole="button" hitSlop={6}
                        style={{ marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 4, paddingVertical: 7 }}>
                        <Icon name="RotateCcw" size={13} color={MUTED} />
                        <Text style={{ color: MUTED, fontSize: 12 }}>{_copy("dmVideo.splitReset", { defaultValue: "Join all" })}</Text>
                      </Pressable>
                    ) : (
                      <Text style={{ flex: 1, color: MUTED, fontSize: 11 }}>{_copy("dmVideo.splitHint", { defaultValue: "Split at the yellow line, then tap a piece to delete it" })}</Text>
                    )}
                  </View>
                )}
                {tab === "cover" && onUploadCover && (
                  <Pressable onPress={onUploadCover} accessibilityRole="button"
                    style={{ alignSelf: "flex-start", marginTop: 8, flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, borderWidth: 1, borderColor: LINE, paddingHorizontal: 12, paddingVertical: 7 }}>
                    {coverPictureUri
                      ? <SmartImage source={{ uri: coverPictureUri }} recyclingKey={coverPictureUri} contentFit="cover" style={{ width: 20, height: 20, borderRadius: 4 }} />
                      : <Icon name="Upload" size={14} color={WHITE} />}
                    <Text style={{ color: WHITE, fontSize: 12, fontWeight: "600" }}>{_copy("dmVideo.uploadCover", { defaultValue: "Upload a cover picture" })}</Text>
                  </Pressable>
                )}
              </View>
            )}
            {tab === "text" && textsProp && (
              <View style={{ gap: 8 }}>
                {pickedText ? (
                  <>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <TextInput
                        testID="studio-text-input"
                        value={pickedText.text}
                        onChangeText={(v) => patchText(pickedText.id, { text: v })}
                        placeholder={_copy("dmVideo.textPlaceholder", { defaultValue: "Type here" })}
                        placeholderTextColor="#71717A"
                        maxLength={140}
                        multiline
                        autoFocus={!pickedText.text}
                        style={{ flex: 1, minHeight: 38, maxHeight: 76, borderRadius: 12, borderWidth: 1, borderColor: LINE, backgroundColor: "rgba(255,255,255,0.05)", color: WHITE, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14 }}
                      />
                      <Pressable onPress={() => patchText(pickedText.id, { box: !pickedText.box })} accessibilityRole="button" accessibilityState={{ selected: !!pickedText.box }}
                        accessibilityLabel={_copy("dmVideo.textBox", { defaultValue: "Background" })}
                        style={{ width: 38, height: 38, borderRadius: 12, borderWidth: 1, borderColor: pickedText.box ? WHITE : LINE, backgroundColor: pickedText.box ? WHITE : "rgba(255,255,255,0.05)", alignItems: "center", justifyContent: "center" }}>
                        <Text style={{ color: pickedText.box ? "#000" : WHITE, fontSize: 15, fontWeight: "800" }}>A</Text>
                      </Pressable>
                      <Pressable onPress={() => removeText(pickedText.id)} accessibilityRole="button" accessibilityLabel={_copy("dmVideo.textRemove", { defaultValue: "Remove text" })}
                        style={{ width: 38, height: 38, borderRadius: 12, borderWidth: 1, borderColor: LINE, backgroundColor: "rgba(255,255,255,0.05)", alignItems: "center", justifyContent: "center" }}>
                        <Icon name="Trash2" size={16} color={WHITE} />
                      </Pressable>
                    </View>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} keyboardShouldPersistTaps="handled">
                      {VIDEO_TEXT_STYLES.map((st) => {
                        const on = pickedText.style === st;
                        return (
                          <Pressable key={st} onPress={() => patchText(pickedText.id, { style: st })} accessibilityRole="button" accessibilityState={{ selected: on }} style={pill(on)}>
                            <Text style={[pillText(on), st === "serif" ? { fontFamily: Platform.select({ ios: "Georgia", default: "serif" }), fontStyle: "italic" } : st === "mono" ? { fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }) } : st === "bold" ? { fontWeight: "800" } : null]}>
                              {{ clean: _copy("dmVideo.textClean", { defaultValue: "Clean" }), bold: _copy("dmVideo.textBold", { defaultValue: "Bold" }), serif: _copy("dmVideo.textSerif", { defaultValue: "Serif" }), mono: _copy("dmVideo.textMono", { defaultValue: "Mono" }) }[st]}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      {VIDEO_TEXT_COLORS.map((c) => (
                        <Pressable key={c} onPress={() => patchText(pickedText.id, { color: c })} accessibilityRole="button" accessibilityLabel={c} accessibilityState={{ selected: pickedText.color === c }}
                          hitSlop={3} style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: pickedText.color === c ? WHITE : "rgba(255,255,255,0.2)" }}>
                          <View style={{ flex: 1, borderRadius: 10, backgroundColor: c }} />
                        </Pressable>
                      ))}
                      <View style={{ flex: 1 }} />
                      {([-1, 1] as const).map((d) => (
                        <Pressable key={d} onPress={() => patchText(pickedText.id, { size: clampTextSize(pickedText.size * (d > 0 ? 1.15 : 0.87)) })} accessibilityRole="button"
                          accessibilityLabel={_copy("dmVideo.textSize", { defaultValue: "Text size" })}
                          style={{ width: 32, height: 32, borderRadius: 10, borderWidth: 1, borderColor: LINE, alignItems: "center", justifyContent: "center" }}>
                          <Icon name={d > 0 ? "Plus" : "Minus"} size={14} color={WHITE} />
                        </Pressable>
                      ))}
                    </View>
                  </>
                ) : (
                  <Text style={{ color: MUTED, fontSize: 11 }}>{_copy("dmVideo.textHint", { defaultValue: "Add words that stay on the whole video. Drag to move, pinch to size." })}</Text>
                )}
                <Pressable onPress={addText} disabled={texts.length >= MAX_VIDEO_TEXTS} accessibilityRole="button" testID="studio-text-add"
                  style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, borderWidth: 1, borderColor: LINE, paddingHorizontal: 12, paddingVertical: 7, opacity: texts.length >= MAX_VIDEO_TEXTS ? 0.4 : 1 }}>
                  <Icon name="Plus" size={14} color={WHITE} />
                  <Text style={{ color: WHITE, fontSize: 12, fontWeight: "600" }}>{_copy("dmVideo.textAdd", { defaultValue: "Add text" })}</Text>
                </Pressable>
              </View>
            )}
            {tab === "crop" && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 6 }} keyboardShouldPersistTaps="handled">
                  {VIDEO_CROP_RATIOS.map((r) => {
                    const on = cropRatio === r.id;
                    return (
                      <Pressable key={r.id} onPress={() => pickCropRatio(r.id)} accessibilityRole="button" accessibilityState={{ selected: on }} style={pill(on)}>
                        <Text style={pillText(on)}>
                          {r.id === "original" ? _copy("upload.studio.ratioOriginal", { defaultValue: "Original" }) : r.id === "free" ? _copy("upload.studio.ratioFree", { defaultValue: "Free" }) : r.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
                <Pressable onPress={rotateCrop} accessibilityRole="button" accessibilityLabel={_copy("upload.studio.rotate", { defaultValue: "Rotate" })}
                  style={{ width: 38, height: 38, borderRadius: 12, borderWidth: 1, borderColor: LINE, backgroundColor: "rgba(255,255,255,0.05)", alignItems: "center", justifyContent: "center" }}>
                  <Icon name="RotateCw" size={17} color={WHITE} />
                </Pressable>
                <Pressable onPress={flipCrop} accessibilityRole="button" accessibilityState={{ selected: !!options.mirror }} accessibilityLabel={_copy("upload.studio.flip", { defaultValue: "Flip" })}
                  style={{ width: 38, height: 38, borderRadius: 12, borderWidth: 1, borderColor: options.mirror ? "rgba(255,255,255,0.5)" : LINE, backgroundColor: options.mirror ? "rgba(255,255,255,0.2)" : "rgba(255,255,255,0.05)", alignItems: "center", justifyContent: "center" }}>
                  <Icon name="FlipHorizontal2" size={17} color={WHITE} />
                </Pressable>
              </View>
            )}
            {tab === "mirror" && (
              <View style={{ flexDirection: "row", borderRadius: 999, borderWidth: 1, borderColor: LINE, overflow: "hidden" }}>
                {[false, true].map((m) => {
                  const on = !!options.mirror === m;
                  return (
                    <Pressable key={String(m)} onPress={() => set({ mirror: m || undefined })} accessibilityRole="button" accessibilityState={{ selected: on }}
                      style={{ flex: 1, paddingVertical: 9, alignItems: "center", backgroundColor: on ? WHITE : "transparent" }}>
                      <Text style={{ color: on ? "#000" : MUTED, fontSize: 12, fontWeight: "600" }}>
                        {m ? _copy("dmVideo.mirrored", { defaultValue: "Mirrored" }) : _copy("dmVideo.original", { defaultValue: "Original" })}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            {tab === "speed" && (
              <View style={{ flexDirection: "row", borderRadius: 999, borderWidth: 1, borderColor: LINE, overflow: "hidden" }}>
                {VIDEO_SPEEDS.map((sp) => {
                  const on = (options.speed ?? 1) === sp;
                  return (
                    <Pressable key={sp} onPress={() => set({ speed: sp === 1 ? undefined : sp })} accessibilityRole="button" accessibilityState={{ selected: on }}
                      style={{ flex: 1, paddingVertical: 9, alignItems: "center", backgroundColor: on ? WHITE : "transparent" }}>
                      <Text style={{ color: on ? "#000" : MUTED, fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{sp}×</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            {tab === "rotate" && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Pressable onPress={() => set({ rotate: nextQuarterTurn(options.rotate) || undefined })} accessibilityRole="button"
                  style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 999, backgroundColor: WHITE, paddingVertical: 9 }}>
                  <Icon name="RotateCw" size={16} color="#000" />
                  <Text style={{ color: "#000", fontSize: 12, fontWeight: "700" }}>{_copy("dmVideo.rotate90", { defaultValue: "Rotate 90°" })}</Text>
                </Pressable>
                <Text style={{ width: 48, textAlign: "center", color: MUTED, fontSize: 12, fontVariant: ["tabular-nums"] }}>{options.rotate ?? 0}°</Text>
              </View>
            )}
            {tab === "looks" && (
              <View style={{ gap: 6 }}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
                  {STUDIO_LOOKS.map((l) => {
                    const on = (colour?.look ?? "normal") === l.id;
                    const f = frames[Math.floor(FRAMES / 2)];
                    return (
                      <Pressable key={l.id} onPress={() => setColour({ look: l.id, strength: on ? strength : 100 })} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={l.name}
                        style={{ alignItems: "center", gap: 3 }}>
                        <View style={{ width: 48, height: 58, borderRadius: 8, overflow: "hidden", borderWidth: 2, borderColor: on ? WHITE : "transparent", backgroundColor: "#18181B" }}>
                          {f && VideoLookFrame ? <VideoLookFrame uri={f} width={44} height={54} matrix={studioColorMatrix(l.id, 100, DEFAULT_ADJUST)} /> : null}
                        </View>
                        <Text style={{ color: on ? WHITE : MUTED, fontSize: 10, fontWeight: on ? "700" : "500" }}>{_copy(`upload.studio.look.${l.id}`, { defaultValue: l.name })}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
                {(colour?.look ?? "normal") !== "normal" && (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text style={{ color: MUTED, fontSize: 11, width: 56 }}>{_copy("upload.studio.strength", { defaultValue: "Strength" })}</Text>
                    <Slider style={{ flex: 1, height: 28 }} value={strength} minimumValue={0} maximumValue={100} step={1}
                      onValueChange={(v) => setColour({ strength: Math.round(v) })}
                      minimumTrackTintColor={WHITE} maximumTrackTintColor="rgba(255,255,255,0.25)" thumbTintColor={WHITE}
                      accessibilityLabel={_copy("upload.studio.strength", { defaultValue: "Strength" })} />
                    <Text style={{ color: WHITE, fontSize: 11, width: 30, textAlign: "right", fontVariant: ["tabular-nums"] }}>{strength}</Text>
                  </View>
                )}
              </View>
            )}
            {tab === "adjust" && (
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={{ color: WHITE, fontSize: 12, fontWeight: "600", width: 70 }}>{adjustLabel(adjustKey)}</Text>
                  <Slider key={adjustKey} style={{ flex: 1, height: 28 }} value={adjust[adjustKey]} minimumValue={ADJUST_RANGES[adjustKey][0]} maximumValue={ADJUST_RANGES[adjustKey][1]} step={1}
                    onValueChange={(v) => setColour({ adjust: { ...adjust, [adjustKey]: Math.round(v) } })}
                    minimumTrackTintColor={WHITE} maximumTrackTintColor="rgba(255,255,255,0.25)" thumbTintColor={WHITE}
                    accessibilityLabel={adjustLabel(adjustKey)} />
                  <Pressable onPress={() => setColour({ adjust: { ...adjust, [adjustKey]: 0 } })} hitSlop={8} style={{ width: 30, alignItems: "flex-end" }}>
                    <Text style={{ color: WHITE, fontSize: 11, fontVariant: ["tabular-nums"] }}>{adjust[adjustKey]}</Text>
                  </Pressable>
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} keyboardShouldPersistTaps="handled">
                  {ADJUST_ORDER.map((k) => {
                    const on = adjustKey === k;
                    return (
                      <Pressable key={k} onPress={() => setAdjustKey(k)} accessibilityRole="button" accessibilityState={{ selected: on }} style={pill(on)}>
                        <Text style={pillText(on)}>{adjustLabel(k)}{adjust[k] !== 0 ? " •" : ""}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            )}
            {tab === "expire" && postTimer && (
              <View style={{ gap: 8 }}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} keyboardShouldPersistTaps="handled">
                  {([null, ...POST_DESTRUCT_CHOICES] as (number | null)[]).map((c) => {
                    const on = postTimer.value === c;
                    return (
                      <Pressable key={String(c)} onPress={() => postTimer.onChange(c)} accessibilityRole="button" accessibilityState={{ selected: on }} style={pill(on)}>
                        <Text style={pillText(on)}>{c == null ? _copy("dmVideo.timerOff", { defaultValue: "Off" }) : _copy(`post.destruct.${c}`, { defaultValue: postDestructLabel(c) })}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
                <Text style={{ color: MUTED, fontSize: 11, lineHeight: 15 }}>
                  {postTimer.value == null
                    ? _copy("post.destruct.offBody", { defaultValue: "The post stays up." })
                    : _copy("post.destruct.onBody", { defaultValue: "The post deletes itself {{value1}} after it goes up.", value1: postDestructLabel(postTimer.value) })}
                </Text>
              </View>
            )}
            {tab === "sound" && sound && (
              <View style={{ gap: 8 }}>
                {sound.title ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 12, borderWidth: 1, borderColor: LINE, paddingHorizontal: 12, paddingVertical: 10 }}>
                    <Icon name="Music" size={16} color={WHITE} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: WHITE, fontSize: 13, fontWeight: "600" }} numberOfLines={1}>{sound.title}</Text>
                      {sound.creator ? <Text style={{ color: MUTED, fontSize: 11 }} numberOfLines={1}>{sound.creator}</Text> : null}
                    </View>
                    <Pressable onPress={sound.onPick} hitSlop={6} accessibilityRole="button" style={pill(false)}>
                      <Text style={pillText(false)}>{_copy("editPost.replace")}</Text>
                    </Pressable>
                    <Pressable onPress={sound.onClear} hitSlop={6} accessibilityRole="button" accessibilityLabel={_copy("upload.removeSound", { defaultValue: "Remove sound" })}
                      style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: LINE, alignItems: "center", justifyContent: "center" }}>
                      <Icon name="X" size={14} color={WHITE} />
                    </Pressable>
                  </View>
                ) : null}
                {sound.title && sound.mix && sound.onMixChange ? (
                  <SoundMixRows mix={sound.mix} onChange={sound.onMixChange} />
                ) : null}
                {sound.title ? null : (
                  <Pressable onPress={sound.onPick} accessibilityRole="button" testID="studio-add-sound"
                    style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, height: 44, borderRadius: 12, borderWidth: 1, borderColor: LINE }}>
                    <Icon name="Music" size={16} color={WHITE} />
                    <Text style={{ color: WHITE, fontSize: 13, fontWeight: "600" }}>{_copy("copy.d14064f80f52", { defaultValue: "Add sound" })}</Text>
                  </Pressable>
                )}
              </View>
            )}
            {tab === "alt" && alt && (
              <View style={{ gap: 6 }}>
                <TextInput value={alt.value} onChangeText={alt.onChange} maxLength={1000} multiline returnKeyType="done" submitBehavior="blurAndSubmit"
                  placeholder={_copy("upload.altPlaceholderVideo", { defaultValue: "Describe this video" })} placeholderTextColor="rgba(255,255,255,0.4)"
                  accessibilityLabel={_copy("upload.altTab", { defaultValue: "Alt text" })}
                  style={{ minHeight: 64, maxHeight: 110, borderRadius: 12, borderWidth: 1, borderColor: LINE, backgroundColor: "rgba(255,255,255,0.05)", color: WHITE, fontSize: 14, paddingHorizontal: 12, paddingVertical: 8, textAlignVertical: "top" }} />
                <Text style={{ color: MUTED, fontSize: 11 }}>{_copy("upload.altHint", { defaultValue: "Say what is in it for people who cannot see it." })}</Text>
              </View>
            )}
            {tab === "hide" && (
              <View style={{ flexDirection: "row", gap: 6 }}>
                {[
                  { on: options.hidden !== "reveal" && lockPrice == null, onPress: () => { set({ hidden: undefined }); onLockPriceChange?.(null); }, icon: "Eye" as IconName, title: _copy("dmVideo.showNormally", { defaultValue: "Show normally" }), body: _copy("dmVideo.showNormallyBody", { defaultValue: "They see it right away" }) },
                  ...(isVideo ? [{ on: options.hidden === "reveal" && lockPrice == null, onPress: () => { set({ hidden: "reveal" }); onLockPriceChange?.(null); }, icon: "EyeOff" as IconName, title: _copy("dmVideo.hideUntilTap", { defaultValue: "Hide until tapped" }), body: _copy("dmVideo.hideUntilTapBody", { defaultValue: "Blurred until they tap it" }) }] : []),
                  {
                    on: lockPrice != null,
                    disabled: !onLockPriceChange,
                    onPress: () => { set({ hidden: undefined }); if (lockPrice == null) onLockPriceChange?.(LOCK_DEFAULT_USD); },
                    icon: "Lock" as IconName,
                    title: _copy("dmVideo.hidePrice", { defaultValue: "Hide behind a price" }),
                    body: onLockPriceChange
                      ? _copy("dmVideo.hidePriceBody", { defaultValue: "Blurred until they pay you" })
                      : _copy("dmVideo.priceUnavailable", { defaultValue: "Not in this chat" }),
                  },
                ].map((o) => (
                  <Pressable key={o.title} onPress={o.onPress} disabled={o.disabled} accessibilityRole="button" accessibilityState={{ selected: o.on, disabled: !!o.disabled }}
                    style={{ flex: 1, gap: 2, borderRadius: 10, borderWidth: 1, borderColor: o.on ? WHITE : LINE, backgroundColor: o.on ? "rgba(255,255,255,0.1)" : "transparent", paddingHorizontal: 8, paddingVertical: 7, opacity: o.disabled ? 0.45 : 1 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <Icon name={o.icon} size={13} color={WHITE} />
                      <Text style={{ color: WHITE, fontSize: 11, fontWeight: "600", flexShrink: 1 }} numberOfLines={2}>{o.title}</Text>
                    </View>
                    <Text style={{ color: MUTED, fontSize: 10, lineHeight: 13 }}>{o.body}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            {tab === "hide" && lockPrice != null && onLockPriceChange && (
              <View style={{ marginTop: 10, gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={{ color: MUTED, fontSize: 11 }}>{_copy("dmVideo.priceLabelUsd", { defaultValue: "Price" })}</Text>
                  {LOCK_QUICK_PRICES.map((p) => (
                    <Pressable key={p} onPress={() => onLockPriceChange(p)} accessibilityRole="button" accessibilityState={{ selected: lockPrice === p }} style={pill(lockPrice === p)}>
                      <Text style={pillText(lockPrice === p)}>{formatLockUsd(p)}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={{ color: MUTED, fontSize: 11, lineHeight: 15 }}>
                  {_copy("dmVideo.priceHint", { defaultValue: "They see it blurred until they pay you. Locked items are not end-to-end encrypted." })}
                </Text>
              </View>
            )}
            {tab === "timer" && (
              <View style={{ gap: 8 }}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} keyboardShouldPersistTaps="handled">
                  {([null, ...DESTRUCT_CHOICES] as (DmDestructChoice | null)[]).map((c) => {
                    const on = destruct === c;
                    return (
                      <Pressable key={String(c)} onPress={() => onDestructChange(c)} accessibilityRole="button" accessibilityState={{ selected: on }} style={pill(on)}>
                        <Text style={pillText(on)}>
                          {c == null ? _copy("dmVideo.timerOff", { defaultValue: "Off" }) : _copy(`dmVideo.destruct.${c}`, { defaultValue: destructLabel(c) })}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
                {/* Countdown that starts when they first open it, so it can't
                    run out before they have seen it. */}
                <Text style={{ color: MUTED, fontSize: 11, fontWeight: "700", letterSpacing: 0.4, textTransform: "uppercase" }}>
                  {_copy("dmVideo.timerOnOpen", { defaultValue: "Once they open it" })}
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} keyboardShouldPersistTaps="handled">
                  {OPEN_CHOICES.map((c) => {
                    const on = destruct === c;
                    return (
                      <Pressable key={c} onPress={() => onDestructChange(c)} accessibilityRole="button" accessibilityState={{ selected: on }} style={pill(on)}>
                        <Text style={pillText(on)}>{destructLabel(c)}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
                {isOpenChoice(destruct) && onDestructReplayChange ? (
                  <Pressable
                    onPress={() => onDestructReplayChange(!destructReplay)}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: destructReplay }}
                    accessibilityLabel={_copy("dmVideo.timerReplay", { defaultValue: "Allow one replay" })}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: LINE, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9 }}>
                      <Icon name="RotateCcw" size={16} color="#D4D4D8" />
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: WHITE, fontSize: 13, fontWeight: "600" }}>{_copy("dmVideo.timerReplay", { defaultValue: "Allow one replay" })}</Text>
                        <Text style={{ color: MUTED, fontSize: 11, lineHeight: 15 }}>{_copy("dmVideo.timerReplayBody", { defaultValue: "They can open it one more time. The countdown starts again." })}</Text>
                      </View>
                      <View style={{ width: 38, height: 22, borderRadius: 11, padding: 2, justifyContent: "center", backgroundColor: destructReplay ? WHITE : "hsla(0,0%,100%,0.2)" }}>
                        <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: destructReplay ? "#000" : WHITE, transform: [{ translateX: destructReplay ? 16 : 0 }] }} />
                      </View>
                    </View>
                  </Pressable>
                ) : null}
                <Text style={{ color: MUTED, fontSize: 11, lineHeight: 15 }}>
                  {destruct == null
                    ? _copy("dmVideo.timerOffBody", { defaultValue: "It stays in the chat." })
                    : isOpenChoice(destruct)
                      ? _copy("dmVideo.timerOpenBody", { defaultValue: "Gone for both of you {{value1}} after they first open it.", value1: destructLabel(destruct) })
                    : destruct === "view"
                      ? _copy("dmVideo.timerViewBody", { defaultValue: "Gone for both of you once they have seen it." })
                      : _copy("dmVideo.timerTimeBody", { defaultValue: "Gone for both of you {{value1}} after you send it.", value1: destructLabel(destruct) })}
                </Text>
              </View>
            )}
          </View>
          </>}

          <Pressable onPress={onConfirm} accessibilityRole="button"
            style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginHorizontal: 12, marginTop: 10, height: 46, borderRadius: 14, backgroundColor: WHITE }}>
            <Icon name="Check" size={17} color="#000" />
            <Text style={{ color: "#000", fontSize: 15, fontWeight: "700" }}>{confirmLabel ?? _copy("dmVideo.confirm", { defaultValue: "Confirm" })}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
      {children}
    </Modal>
  );
}

// Memoised: the chat box keeps this screen mounted (closed) while picked
// photos sit above the field, and it redrew in full on every key typed there.
export default React.memo(DmVideoStudio);

/**
 * The photo editor's crop box over the playing video: shade outside, thirds,
 * corner dots, and edge bars in Free.
 *
 * The box follows the finger from its own state and only hands the result to
 * the studio when the finger lifts. Sending every move up re-drew the whole
 * studio (player, strips, tabs) dozens of times a second, so on the phone the
 * box lagged behind and jumped. Handles are 44 pt to grab on a small preview.
 */
function VideoCropOverlay({ width, height, rect, ratio, frameAspect, onChange }: {
  width: number;
  height: number;
  rect: VideoCropRect;
  ratio: number | null;
  frameAspect: number;
  onChange: (r: VideoCropRect) => void;
}) {
  const [draft, setDraft] = useState<VideoCropRect | null>(null);
  const shown = draft ?? rect;
  const live = useRef({ rect, ratio, frameAspect, width, height, onChange });
  live.current = { rect, ratio, frameAspect, width, height, onChange };
  const start = useRef<VideoCropRect>(rect);
  const latest = useRef<VideoCropRect | null>(null);
  const make = (handle: CropHandle) =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        start.current = { ...live.current.rect };
        latest.current = null;
      },
      onPanResponderMove: (_, g) => {
        const L = live.current;
        const next = dragCropRect(start.current, handle, g.dx / Math.max(1, L.width), g.dy / Math.max(1, L.height), L.ratio, L.frameAspect);
        if (next) { latest.current = next; setDraft(next); }
      },
      onPanResponderRelease: () => {
        if (latest.current) live.current.onChange(latest.current);
        latest.current = null;
        setDraft(null);
      },
      onPanResponderTerminate: () => {
        if (latest.current) live.current.onChange(latest.current);
        latest.current = null;
        setDraft(null);
      },
    });
  // Built once: the handlers read the latest box from `live`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pans = useMemo(() => ({
    move: make("move"), tl: make("tl"), tr: make("tr"), bl: make("bl"), br: make("br"),
    t: make("t"), b: make("b"), l: make("l"), r: make("r"),
  }), []);
  const x = shown.x * width;
  const y = shown.y * height;
  const w = shown.w * width;
  const h = shown.h * height;
  const shade = "rgba(0,0,0,0.6)";
  const HIT = 44;
  const corner = (c: "tl" | "tr" | "bl" | "br") => (
    <View key={c} {...pans[c].panHandlers}
      style={{ position: "absolute", width: HIT, height: HIT, alignItems: "center", justifyContent: "center", zIndex: 2,
        left: c === "tl" || c === "bl" ? -HIT / 2 : undefined, right: c === "tr" || c === "br" ? -HIT / 2 : undefined,
        top: c === "tl" || c === "tr" ? -HIT / 2 : undefined, bottom: c === "bl" || c === "br" ? -HIT / 2 : undefined }}>
      <View style={{ width: 14, height: 14, borderRadius: 3, backgroundColor: WHITE }} />
    </View>
  );
  // Edge bars sit between the corners so they never steal a corner grab.
  const edge = (e: "t" | "b" | "l" | "r") => {
    const across = e === "t" || e === "b";
    return (
      <View key={e} {...pans[e].panHandlers}
        style={{ position: "absolute", alignItems: "center", justifyContent: "center", zIndex: 1,
          ...(across
            ? { left: HIT / 2, right: HIT / 2, height: HIT, top: e === "t" ? -HIT / 2 : undefined, bottom: e === "b" ? -HIT / 2 : undefined }
            : { top: HIT / 2, bottom: HIT / 2, width: HIT, left: e === "l" ? -HIT / 2 : undefined, right: e === "r" ? -HIT / 2 : undefined }) }}>
        <View style={{ width: across ? 22 : 4, height: across ? 4 : 22, borderRadius: 2, backgroundColor: WHITE }} />
      </View>
    );
  };
  return (
    <View style={{ position: "absolute", left: 0, top: 0, width, height }}>
      <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, height: y, backgroundColor: shade }} />
      <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: y + h, bottom: 0, backgroundColor: shade }} />
      <View pointerEvents="none" style={{ position: "absolute", left: 0, top: y, height: h, width: x, backgroundColor: shade }} />
      <View pointerEvents="none" style={{ position: "absolute", left: x + w, right: 0, top: y, height: h, backgroundColor: shade }} />
      <View {...pans.move.panHandlers} style={{ position: "absolute", left: x, top: y, width: w, height: h, borderWidth: 2, borderColor: WHITE }}>
        <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: "33.33%", width: 1, backgroundColor: "rgba(255,255,255,0.35)" }} />
        <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: "66.66%", width: 1, backgroundColor: "rgba(255,255,255,0.35)" }} />
        <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: "33.33%", height: 1, backgroundColor: "rgba(255,255,255,0.35)" }} />
        <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: "66.66%", height: 1, backgroundColor: "rgba(255,255,255,0.35)" }} />
        {ratio == null && (["t", "b", "l", "r"] as const).map(edge)}
        {(["tl", "tr", "bl", "br"] as const).map(corner)}
      </View>
    </View>
  );
}

// Not plain greys: the control material repaints a grey or white fill with
// the theme's glass (and its label colour), which hid which pick is on and
// left pale words on a pale chip on the phone. The odd last channel opts out.
const CHIP_ON = ["rgb(255,255,254)", "rgb(17,17,21)"] as const;
const CHIP_OFF = ["rgba(255,255,254,0.1)", "rgba(0,0,1,0.05)"] as const;

const sameMix = (a: SoundMix, b: SoundMix) =>
  Math.round(a.song * 100) === Math.round(b.song * 100) && Math.round(a.video * 100) === Math.round(b.video * 100);

/** Two sliders (song, video sound) and three quick picks. Same as the web composer. */
function SoundMixRows({ mix, onChange }: { mix: SoundMix; onChange: (mix: SoundMix) => void }) {
  const { t: _copy } = _useCopy();
  // Slider tints and the quick picks skip the light theme's colour turn, so
  // they pick their ink here.
  const { isLight } = useAppTheme();
  const ink = isLight ? "#111114" : WHITE;
  const rest = isLight ? "rgba(0,0,0,0.15)" : "rgba(255,255,255,0.25)";
  const rows = [
    { key: "song" as const, icon: "Music" as IconName, label: _copy("copy.fea4b5ceffa8", { defaultValue: "Song" }) },
    { key: "video" as const, icon: "Video" as IconName, label: _copy("copy.4bf9a522a0de", { defaultValue: "Video sound" }) },
  ];
  const picks = [
    { mix: SOUND_MIX_PRESETS.songOnly, label: _copy("copy.5405fb40dded", { defaultValue: "Song only" }) },
    { mix: SOUND_MIX_PRESETS.mix, label: _copy("copy.dce6eb4447ef", { defaultValue: "Mix" }) },
    { mix: SOUND_MIX_PRESETS.videoOnly, label: _copy("copy.0f8fed0dc99b", { defaultValue: "Video only" }) },
  ];
  return (
    <View testID="studio-sound-mix" style={{ gap: 4, borderRadius: 12, borderWidth: 1, borderColor: LINE, backgroundColor: "rgba(255,255,255,0.04)", paddingHorizontal: 12, paddingVertical: 8 }}>
      {rows.map(({ key, icon, label }) => {
        const value = Math.round(mix[key] * 100);
        return (
          <View key={key} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon name={icon} size={14} color={MUTED} />
            <Text style={{ color: WHITE, fontSize: 12, width: 76 }} numberOfLines={1}>{label}</Text>
            <Slider style={{ flex: 1, height: 28 }} value={value} minimumValue={0} maximumValue={100} step={1}
              onValueChange={(v) => onChange({ ...mix, [key]: Math.round(v) / 100 })}
              minimumTrackTintColor={ink} maximumTrackTintColor={rest} thumbTintColor={ink}
              accessibilityLabel={label} />
            <Text style={{ color: WHITE, fontSize: 11, width: 36, textAlign: "right", fontVariant: ["tabular-nums"] }}>{value}%</Text>
          </View>
        );
      })}
      <View style={{ flexDirection: "row", gap: 6, paddingTop: 2 }}>
        {picks.map((pick) => {
          const on = sameMix(mix, pick.mix);
          return (
            // Own colours (not the theme's control glass), so the picked one reads as picked on every theme.
            <Pressable key={pick.label} onPress={() => onChange({ ...pick.mix })} accessibilityRole="button" accessibilityState={{ selected: on }} className="dark-surface"
              style={{ flex: 1, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", borderWidth: 1,
                borderColor: on ? ink : (isLight ? "rgba(0,0,0,0.12)" : LINE),
                backgroundColor: on ? CHIP_ON[isLight ? 1 : 0] : CHIP_OFF[isLight ? 1 : 0] }}>
              <Text style={{ color: on ? (isLight ? WHITE : "#000") : (isLight ? "#27272A" : "#F4F4F5"), fontSize: 11, fontWeight: "600" }}>{pick.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
