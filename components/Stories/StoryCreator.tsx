import { spanText } from "../../libs/short-span";
/**
 * Making a moment. Port of web's StoryCreator, on the phone's own camera:
 *
 *   1. Camera (photo, or a clip up to 60 s) or a pick from Photos.
 *   2. The 9:16 stage: add words (drag them, colour, box), mute a clip,
 *      pick who sees it, then Share. Sharing runs in the background.
 *
 * Words are drawn into the photo (or onto a layer over the clip) with Skia;
 * an install without Skia sends them as the caption instead.
 */
import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  Keyboard,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { DrawerBlurSource, LocalBlurTarget } from "../ui/FrostedBackdrop";
import SheetGlass, { GLASS_PANEL_CLEAR } from "../ui/SheetGlass";
import Slider from "@react-native-community/slider";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { mixWhileSilent } from "../../libs/videoAudioMixing";
import * as ImagePicker from "expo-image-picker";
import { pickWithVideoExport } from "../../libs/video-pick-export";
import { CameraView, useCameraPermissions } from "expo-camera";
import { LinearGradient } from "expo-linear-gradient";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import Icon from "../ui/Icon";
import ConfirmModal from "../common/ConfirmModal";
import MentionSuggestions from "../common/MentionSuggestions";
import { DarkRoomProvider, useAppTheme } from "../../context/ThemeContext";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { optionalSkia } from "../../libs/skia";
import { feedPhotoWidth } from "../../libs/feed-photo-width";
import { toastError, toastInfo } from "../../libs/toast";
import { formatCount } from "../../libs/format-count";
import { mentionSearch, type MentionUser } from "../../services/mention.service";
import { getStoryShelf, STORY_LIFETIMES, type StoryAudience, type StoryLifetime } from "../../services/stories.service";
import { setCreatorBackGuard, type StoryPhoto, type StoryRemixSource } from "../../store/stories.store";
import { CAPTION_FONTS, captionFonts, captionFontStyle } from "./caption-fonts";
import { useCloseFriends } from "./useCloseFriends";
import { shareMoment } from "./story-upload";
import { loadPostMoment, peekPostMoment, PostMomentError, type PostMomentDetails } from "./post-moment";
import { SharedMomentCard, clampMomentRatio, sharedCardWidth } from "./SharedMomentCard";
import type { TextLayer } from "./story-compose";
import { madeFilterMatrix, PHOTO_BACKDROPS, PHOTO_LOOKS, type PhotoBackdrop, type PhotoLook } from "./story-effects";
import { hasOverlay, type MadeFilter } from "../../services/made-filters.service";
import { emptyDraft, FilterActions, FilterMaker, FilterRow, type MakerDraft } from "./MomentFilters";
import { personName, personHandle } from "../../libs/person-name";

const AUDIENCE_KEY = "riftn.stories.audience";
/** Stickers are big glyph layers: emoji keep their colours, the shapes take the text colour. */
const STICKER_EMOJI = ["🔥", "😂", "😍", "🥳", "👀", "💯", "🎉", "❤️", "✨", "👏", "🙌", "😎", "🤯", "🫶", "🙏", "💀", "🚀", "⚡", "🌙", "☀️"];
const STICKER_SHAPES = ["→", "←", "↑", "↓", "↗", "↘", "➜", "○", "✓", "✗", "★", "♥", "!", "?"];
const COLORS = ["#ffffff", "#000000", "#ff5c7a", "#ffb34d", "#ffe14d", "#5ce08a", "#4dc3ff", "#a391fc"];
const MAX_SECONDS = 60;
/** Share button colours per theme, as on web (stories.css --st-acc / --st-acc2 / --st-btn-ink). */
const SHARE_COLORS: Partial<Record<string, { from: string; to: string; ink: string }>> = {
  hazy: { from: "#a391fc", to: "#f39bff", ink: "#170a2a" },
  osaka: { from: "#ff6fb1", to: "#7fe3e0", ink: "#1a0d18" },
  jungle: { from: "#9be15d", to: "#00e3ae", ink: "#0b1a0b" },
  war: { from: "#e8b04a", to: "#e8b04a", ink: "#1a1206" },
};
const MAX_MENTIONS = 10;

/** `postTokenId`: shared from one of your posts. A video one plays from the CDN and the server cuts it. */
type Picked = { kind: "photo" | "video"; uri: string; mimeType: string; width: number; height: number; duration: number; postTokenId?: number; /** The copy the feed already drew: it stays until the file itself is on screen. */ poster?: string; details?: PostMomentDetails };

const PhotoStudio = optionalSkia(() => (require("../Upload/PhotoStudio") as typeof import("../Upload/PhotoStudio")).default);
const compose = optionalSkia(() => require("./story-compose") as typeof import("./story-compose"));
const PhotoPreview = optionalSkia(() => (require("./StoryPhotoPreview") as typeof import("./StoryPhotoPreview")).default);
const FilterLayer = optionalSkia(() => (require("./MadeFilterLayer") as typeof import("./MadeFilterLayer")).default);

export default function StoryCreator({ onClose, remixSource, postTokenId, postImageIndex, post, filter, photo, onLive }: { onClose: () => void; remixSource?: StoryRemixSource; postTokenId?: number; postImageIndex?: number; post?: Record<string, any>; filter?: MadeFilter; photo?: StoryPhoto; onLive?: () => void }) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<Picked | null>(() => (photo ? { ...photo, kind: photo.mimeType.startsWith("video/") ? "video" : "photo", duration: photo.seconds ?? 0 } : null));
  const { data: storyCapabilities } = useQuery({
    queryKey: ["story-posting-capabilities"],
    queryFn: async () => getStoryShelf(false, "").then(({ supportsCustomAudience, supportsCustomLifetime, supportsPhotoDuration }) => ({ supportsCustomAudience, supportsCustomLifetime, supportsPhotoDuration })),
    staleTime: 60_000,
    retry: false,
  });
  const remixLabel = remixSource
    ? t("stories.remixing", { name: remixSource.name, defaultValue: "Remixing {{name}}'s story" })
    : filter ? t("madeFilters.using", { name: filter.name, defaultValue: "Using the {{name}} filter" }) : undefined;

  const { width } = useWindowDimensions();
  const shown = useMemo(() => (post ? peekPostMoment(post, postImageIndex, feedPhotoWidth(width)) : null), [post, postImageIndex, width]);

  // The card you see while the file loads stays up until the editor has drawn its own:
  // taken away with the switch, the picture was black for a moment.
  const [drawn, setDrawn] = useState(false);
  const onDrawn = React.useCallback(() => setDrawn(true), []);
  const waiting = postTokenId != null && (!picked || (!!shown && !drawn));

  // "Share to Moment": start in the editor with the post already in it.
  React.useEffect(() => {
    if (postTokenId == null) return;
    let alive = true;
    loadPostMoment(postTokenId, postImageIndex)
      .then((m) => { if (alive) setPicked({ ...m, poster: shown?.picture }); })
      .catch((err) => {
        if (!alive) return;
        const reason = err instanceof PostMomentError ? err.reason : "load";
        toastError(reason === "gated"
          ? t("stories.postNotPublic", { defaultValue: "Only public posts can be shared to a story." })
          : reason === "kind"
            ? t("stories.postNotMedia", { defaultValue: "Only photo and video posts can be shared to a story." })
            : t("stories.pickFailed", { defaultValue: "Couldn't open that. Try another." }));
        onClose();
      });
    return () => { alive = false; };
  }, [postTokenId]); // eslint-disable-line react-hooks/exhaustive-deps

  const take = useCallback(
    async (from: "camera" | "library" | "video") => {
      try {
        const opts: ImagePicker.ImagePickerOptions = {
          mediaTypes: from === "video" ? ["videos"] : ["images", "videos"],
          quality: 0.9,
          videoMaxDuration: MAX_SECONDS,
          allowsEditing: false,
        };
        if (from !== "library") {
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (!perm.granted) {
            toastError(t("stories.cameraOff", { defaultValue: "Camera access is off. Turn it on in Settings, or pick from Photos." }));
            return;
          }
        }
        const res = await pickWithVideoExport((extra) =>
          from !== "library" ? ImagePicker.launchCameraAsync({ ...opts, ...extra }) : ImagePicker.launchImageLibraryAsync({ ...opts, ...extra }),
        );
        const a = res.assets?.[0];
        if (res.canceled || !a) return;
        const video = a.type === "video";
        setPicked({
          kind: video ? "video" : "photo",
          uri: a.uri,
          mimeType: a.mimeType || (video ? "video/mp4" : "image/jpeg"),
          width: a.width || 1080,
          height: a.height || 1920,
          duration: (a.duration || 0) / 1000,
        });
      } catch (e: any) {
        toastError(e?.message || t("stories.pickFailed", { defaultValue: "Couldn't open that. Try another." }));
      }
    },
    [t],
  );

  // Shared from a post or the wrap up: that is the whole draft, so Back asks before
  // throwing the moment away instead of closing outright.
  const fromPost = picked?.postTokenId != null || !!photo;
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  return (
    <DarkRoomProvider>
      <View className="dark-surface" style={styles.root}>
        {picked ? (
          <Editor picked={picked} onBack={() => (fromPost ? setConfirmDiscard(true) : setPicked(null))} onClose={onClose} showClose={!fromPost} remixSourceId={remixSource?.id} remixLabel={remixSource ? remixLabel : undefined} initialFilter={filter} customLifetime={!!storyCapabilities?.supportsCustomLifetime} customAudience={!!storyCapabilities?.supportsCustomAudience} customPhotoDuration={!!storyCapabilities?.supportsPhotoDuration} onDrawn={onDrawn} />
        ) : postTokenId != null ? null : (
          <CameraStart onClose={onClose} remixLabel={remixLabel} onPick={(from) => void take(from)} onPhoto={setPicked} onLive={onLive} />
        )}
        {waiting ? (
          <View style={StyleSheet.absoluteFill} pointerEvents={picked ? "none" : "auto"} importantForAccessibility={picked ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={!!picked}>
            <WaitingPost shown={shown} onClose={onClose} />
          </View>
        ) : null}
        <ConfirmModal
          visible={confirmDiscard}
          title={t("composerKit.discardMoment", { defaultValue: "Discard this story?" })}
          confirmText={t("painting.discard", { defaultValue: "Discard" })}
          cancelText={t("profile.ownerQueue.keepEditing", { defaultValue: "Keep editing" })}
          confirmKind="danger"
          onConfirm={() => { setConfirmDiscard(false); onClose(); }}
          onCancel={() => setConfirmDiscard(false)}
        />
      </View>
    </DarkRoomProvider>
  );
}


/** The 9:16 stage, as large as fits between the top and bottom bars. */
function useStage() {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const stageH = Math.min(winH - insets.top - insets.bottom - 96, (winW * 16) / 9);
  return { insets, stageH, stageW: (stageH * 9) / 16 };
}

/** The shared post, already where the editor will put it, while its own file is fetched. */
function WaitingPost({ shown, onClose }: { shown: ReturnType<typeof peekPostMoment> | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { insets, stageW, stageH } = useStage();
  return (
    <View style={{ flex: 1, paddingTop: insets.top + 8 }} accessibilityState={{ busy: true }}>
      <View style={[styles.stage, { width: stageW, height: stageH }]}>
        {shown ? (
          <SharedMomentCard stageW={stageW} stageH={stageH} kind={shown.details.kind} ratio={clampMomentRatio(shown.ratio, shown.details.kind)} details={shown.details}>
            {shown.picture ? <Image source={{ uri: shown.picture }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
          </SharedMomentCard>
        ) : null}
        <View style={styles.stageTop}>
          <TouchableOpacity className="dark-surface" onPress={onClose} style={[styles.iconBtn, styles.darkGlass]} accessibilityLabel={t("stories.back", { defaultValue: "Back" })}>
            <Icon name="ChevronLeft" size={22} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

/**
 * Step 1, as on web: the camera fills a rounded stage, tap the shutter for a
 * photo, hold it for a clip (the phone's own recorder, up to 60 s), or pick
 * from Photos. Without camera access it says so and offers Photos.
 */
function CameraStart({ onClose, remixLabel, onPick, onPhoto, onLive }: {
  onClose: () => void;
  remixLabel?: string;
  onPick: (from: "camera" | "library" | "video") => void;
  onPhoto: (picked: Picked) => void;
  onLive?: () => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<"front" | "back">("front");
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [taking, setTaking] = useState(false);
  const asked = useRef(false);

  React.useEffect(() => {
    if (!permission || permission.granted || asked.current || !permission.canAskAgain) return;
    asked.current = true;
    void requestPermission();
  }, [permission, requestPermission]);

  const on = !!permission?.granted && !failed;
  const snap = async () => {
    if (!cameraRef.current || !ready || taking) return;
    setTaking(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.9, skipProcessing: false });
      if (photo?.uri) {
        onPhoto({ kind: "photo", uri: photo.uri, mimeType: "image/jpeg", width: photo.width || 1080, height: photo.height || 1920, duration: 0 });
      }
    } catch {
      onPick("camera");
    } finally {
      setTaking(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={[styles.camStage, { top: insets.top + 8, bottom: insets.bottom + 118 }]}>
        {on ? (
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing={facing}
            mirror={facing === "front"}
            mode="picture"
            onCameraReady={() => setReady(true)}
            onMountError={() => setFailed(true)}
          />
        ) : permission ? (
          <View style={styles.camOff}>
            <Text style={styles.camOffTitle}>{t("stories.noCamera", { defaultValue: "Camera is off" })}</Text>
            <Text style={styles.camOffBody}>{t("stories.cameraOff", { defaultValue: "Camera access is off. Turn it on in Settings, or pick from Photos." })}</Text>
            <TouchableOpacity style={[styles.chip, styles.darkGlass]} onPress={() => onPick("library")} accessibilityRole="button">
              <Icon name="Images" size={16} color="#fff" />
              <Text style={styles.chipText}>{t("stories.pick", { defaultValue: "Pick from device" })}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      <View style={[styles.camTop, { top: insets.top + 20 }]}>
        <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel={t("common.close", { defaultValue: "Close" })}>
          <View style={[styles.iconBtn, styles.closeBtn]}>
            <Icon name="X" size={20} color="#fff" />
          </View>
        </TouchableOpacity>
        {remixLabel ? (
          <View style={[styles.chip, styles.darkGlass, { flexShrink: 1 }]}><Text style={styles.chipText} numberOfLines={1}>{remixLabel}</Text></View>
        ) : null}
        <View style={{ flex: 1 }} />
        {on ? (
          <TouchableOpacity onPress={() => { setReady(false); setFacing((f) => (f === "front" ? "back" : "front")); }} style={[styles.iconBtn, styles.darkGlass]}
            accessibilityRole="button" accessibilityLabel={t("stories.flip", { defaultValue: "Flip camera" })}>
            <Icon name="RefreshCw" size={20} color="#fff" />
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={[styles.camBottom, { bottom: insets.bottom + 22 }]}>
        <TouchableOpacity onPress={() => onPick("library")} style={[styles.iconBtn, styles.darkGlass]} accessibilityRole="button" accessibilityLabel={t("stories.pick", { defaultValue: "Pick from device" })}>
          <Icon name="Images" size={20} color="#fff" />
        </TouchableOpacity>
        {onLive ? (
          <>
            <View style={{ flex: 1 }} />
            <TouchableOpacity onPress={onLive} style={[styles.iconBtn, styles.darkGlass]} accessibilityRole="button" accessibilityLabel={t("upload.goLive", { defaultValue: "Go live" })}>
              <Icon name="Radio" size={20} color="#fff" />
            </TouchableOpacity>
          </>
        ) : null}
      </View>
      {on ? (
        <>
          <View style={[styles.camHint, { bottom: insets.bottom + 132 }]} pointerEvents="none">
            <Text style={styles.camHintText}>{t("stories.shutterHint", { defaultValue: "Tap for photo, hold for video" })}</Text>
          </View>
          {/* The ring is drawn by an inner view: a button with a grey fill of its
              own gets the theme's square button box from the control pass. */}
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => void snap()}
            onLongPress={() => onPick("video")}
            delayLongPress={260}
            style={[styles.shutterHit, { bottom: insets.bottom + 26 }]}
            accessibilityRole="button"
            accessibilityLabel={t("stories.shutter", { defaultValue: "Take a photo, or hold to film" })}
          >
            <View style={[styles.shutter, taking && styles.shutterDown]} />
          </TouchableOpacity>
        </>
      ) : null}
    </View>
  );
}

function Editor({ picked: original, onBack, onClose, showClose = true, remixSourceId, remixLabel, customLifetime, customAudience, customPhotoDuration, initialFilter, onDrawn }: {
  picked: Picked;
  initialFilter?: MadeFilter;
  onBack: () => void;
  onClose: () => void;
  /** Off for a moment shared from a post: Back is the only way out there. */
  showClose?: boolean;
  remixSourceId?: string;
  remixLabel?: string;
  customLifetime: boolean;
  customAudience: boolean;
  customPhotoDuration: boolean;
  /** Its picture is on the screen. */
  onDrawn?: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { insets, stageW, stageH } = useStage();
  const [cropping, setCropping] = useState(false);
  const [edit, setEdit] = useState<import("../Upload/PhotoStudio").StudioResult>();
  const picked = edit ? { ...original, uri: edit.uri, mimeType: edit.mimeType, width: edit.width, height: edit.height } : original;
  // A shared post shows as a card. One tap on it makes it fill the Moment; another shrinks it back.
  const postKind = picked.details?.kind ?? (picked.kind === "video" ? "video" : "photo");
  const [postFill, setPostFill] = useState(false);
  const cardRatio = clampMomentRatio(picked.width && picked.height ? picked.width / picked.height : undefined, postKind);
  const sharedPhoto = !!picked.details && picked.kind === "photo" && postKind !== "text" && !postFill;
  const cardW = sharedCardWidth(stageW, stageH, cardRatio);
  const editorW = sharedPhoto ? cardW : stageW;
  const editorH = sharedPhoto ? cardW / cardRatio : stageH;
  const outputHeight = sharedPhoto && compose ? Math.round(compose.OUT_W / cardRatio) : undefined;
  const [mediaFrame, setMediaFrame] = useState<{ x: number; y: number } | null>(null);

  const [layers, setLayers] = useState<TextLayer[]>([]);
  const stageRef = useRef<View>(null);
  const [editing, setEditing] = useState<TextLayer | null>(null);
  const [mentionTarget, setMentionTarget] = useState<{ layer?: TextLayer } | null>(null);
  const [muted, setMuted] = useState(false);
  const isPhoto = picked.kind === "photo";
  const maxSeconds = isPhoto ? MAX_SECONDS : Math.min(MAX_SECONDS, picked.duration || MAX_SECONDS);
  const [playbackSeconds, setPlaybackSeconds] = useState(isPhoto ? 5 : Math.ceil(maxSeconds));
  const [choosingPlayback, setChoosingPlayback] = useState(false);
  const playbackLabel = t("liveStudio.fields.duration", { defaultValue: "Seconds on screen" });
  const [audience, setAudience] = useState<StoryAudience>("everyone");
  // Replies are on for every new moment; the top-right switch turns them off for this one.
  const [allowReplies, setAllowReplies] = useState(true);
  const [lifetime, setLifetime] = useState<StoryLifetime>(24);
  const [choosingLifetime, setChoosingLifetime] = useState(false);
  const lifetimeLabel = t("stories.lifetime", { defaultValue: "Story duration" });
  const [busy, setBusy] = useState(false);
  const audienceChosen = useRef(false);

  React.useEffect(() => {
    let active = true;
    AsyncStorage.getItem(AUDIENCE_KEY)
      .then((v) => {
        // Restore a default only until the author makes a choice in this editor.
        if (active && !audienceChosen.current && (v === "followers" || v === "everyone")) setAudience(v);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  const [audienceOpen, setAudienceOpen] = useState(false);
  const [pickingAudiencePerson, setPickingAudiencePerson] = useState(false);
  const [audiencePeople, setAudiencePeople] = useState<MentionUser[]>([]);
  const [stickersOpen, setStickersOpen] = useState(false);
  const [effectsOpen, setEffectsOpen] = useState(false);
  const [look, setLook] = useState<PhotoLook>("none");
  const [backdrop, setBackdrop] = useState<PhotoBackdrop>("blur");
  // A filter someone made (picked, or opened from its link) and the one being made.
  const [madeFilter, setMadeFilter] = useState<MadeFilter | null>(initialFilter ?? null);
  const [makerOpen, setMakerOpen] = useState(false);
  const [draft, setDraft] = useState<MakerDraft>(emptyDraft);
  const activeFilter = makerOpen ? draft : madeFilter;
  const activeLook = activeFilter?.look;
  const filterMatrix = useMemo(() => madeFilterMatrix(activeLook), [activeLook]);
  const canFilter = !!compose && !!PhotoPreview && !!FilterLayer && (picked.kind === "photo" || !picked.details);
  const restrictPeople = audience === "selected" || audience === "except";
  const audienceLabels = {
    everyone: t("stories.everyone", { defaultValue: "Everyone" }),
    followers: t("stories.followersOnly", { defaultValue: "Followers" }),
    selected: t("stories.selectedPeople", { defaultValue: "Only selected people" }),
    except: t("stories.hideFromPeople", { defaultValue: "Hide from selected people" }),
    close_friends: t("stories.closeFriends", { defaultValue: "Close friends" }),
  };
  const isCloseFriends = audience === "close_friends";
  const { closeFriends, changeCloseFriends, confirmCloseFriends } = useCloseFriends(
    customAudience && (audienceOpen || isCloseFriends),
    () => toastError(t("common.somethingWentWrong", { defaultValue: "Something went wrong" })),
  );
  const audienceBlocked = (restrictPeople && !audiencePeople.length) || (isCloseFriends && !closeFriends?.length);
  const player = useVideoPlayer(picked.kind === "video" ? picked.uri : null, (p) => {
    mixWhileSilent(p);
    p.loop = true;
    p.timeUpdateEventInterval = 0.1;
    p.play();
  });
  React.useEffect(() => {
    if (picked.kind !== "video") return;
    try {
      player.muted = muted;
    } catch {
      /* not loaded yet */
    }
  }, [player, muted, picked.kind]);

  React.useEffect(() => {
    if (isPhoto || (picked.duration > 0 && playbackSeconds >= picked.duration)) return;
    const sub = player.addListener("timeUpdate", ({ currentTime }) => {
      if (currentTime >= playbackSeconds) player.currentTime = 0;
    });
    return () => sub.remove();
  }, [player, isPhoto, picked.duration, playbackSeconds]);

  const addSticker = (glyph: string) => {
    setLayers((ls) => [...ls, { id: `${Date.now()}`, text: glyph, x: 0.5, y: 0.45, size: 0.16, color: "#ffffff", box: false }]);
    setStickersOpen(false);
  };
  const startText = () =>
    setEditing({ id: `${Date.now()}`, text: "", x: 0.5, y: 0.42, size: 0.075, color: "#ffffff", box: false });
  const commitText = () => {
    if (!editing) return;
    const keep = editing.text.trim();
    setLayers((ls) => {
      const rest = ls.filter((l) => l.id !== editing.id);
      return keep ? [...rest, editing] : rest;
    });
    setEditing(null);
  };
  // The phone's Back undoes one step: the open panel first, then the same as the
  // arrow. It used to close the whole story, with everything made in it.
  const stepBack = () => {
    if (editing) commitText();
    else if (mentionTarget) setMentionTarget(null);
    else if (pickingAudiencePerson) setPickingAudiencePerson(false);
    else if (audienceOpen) setAudienceOpen(false);
    else if (stickersOpen) setStickersOpen(false);
    else if (makerOpen) { setMakerOpen(false); setEffectsOpen(true); }
    else if (effectsOpen) setEffectsOpen(false);
    else if (choosingPlayback) setChoosingPlayback(false);
    else if (choosingLifetime) setChoosingLifetime(false);
    else if (!busy) onBack();
  };
  const stepBackRef = useRef(stepBack);
  stepBackRef.current = stepBack;
  React.useEffect(() => {
    setCreatorBackGuard(() => stepBackRef.current());
    return () => setCreatorBackGuard(null);
  }, []);
  const selectMention = (user: MentionUser) => {
    const address = user.address.toLowerCase();
    const layer = mentionTarget?.layer ?? {
      id: `mention-${address}`, x: 0.5, y: 0.6, size: 0.06, color: "#ffffff", box: true,
    };
    setLayers((current) => {
      if (current.some((l) => l.id !== layer.id && l.mentionAddress === address)) return current;
      return [...current.filter((l) => l.id !== layer.id), { ...layer, text: `@${user.username}`, mentionAddress: address }];
    });
    setMentionTarget(null);
  };

  const share = async () => {
    if (busy || audienceBlocked) return;
    setBusy(true);
    try {
      const written = layers.filter((l) => l.text.trim());
      const visible = written.filter((l) => !l.hidden);
      const words = visible.map((l) => l.text.trim()).join(" ");
      let uri = picked.uri;
      let mimeType = picked.mimeType;
      const fromPostVideo = picked.kind === "video" && picked.postTokenId != null;
      let overlayUri: string | null = null;
      let caption: string | undefined;
      if (compose) {
        if (picked.kind === "photo") {
          uri = await compose.composePhoto(picked.uri, visible, look, backdrop, outputHeight, canFilter ? madeFilter : null);
          mimeType = "image/jpeg";
        } else {
          overlayUri = await compose.composeOverlay(visible, canFilter ? madeFilter : null);
        }
      } else if (words) {
        caption = words.slice(0, 300);
      }
      const verifyCloseFriends = isCloseFriends ? await confirmCloseFriends() : undefined;
      shareMoment(
        {
          verifyCloseFriends,
          kind: picked.kind,
          uri: fromPostVideo ? "" : uri,
          mimeType,
          overlayUri,
          preview: picked.kind === "photo" ? uri : "",
          fields: {
            audience,
            allowReplies,
            audienceAddresses: restrictPeople ? audiencePeople.map(user => user.address) : undefined,
            expiresInHours: customLifetime ? lifetime : undefined,
            muted: picked.kind === "video" ? muted : false,
            caption,
            remixSourceId,
            filterId: canFilter && madeFilter ? madeFilter.id : undefined,
            postTokenId: picked.postTokenId,
            postFill: picked.postTokenId != null ? postFill : undefined,
            mentions: picked.kind === "photo" || overlayUri ? compose?.mentionBoxes(written, outputHeight) : undefined,
            ...(isPhoto ? { photoDurationSeconds: customPhotoDuration ? playbackSeconds : undefined } : { trimStart: 0, trimEnd: Math.min(playbackSeconds, maxSeconds) }),
          },
        },
        () => void queryClient.invalidateQueries({ queryKey: ["story-shelf"] }),
      );
      onClose();
    } catch (e: any) {
      setBusy(false);
      toastError(e?.message || t("stories.shareFailed", { defaultValue: "Your story didn't go up. Tap your tile to try again." }));
    }
  };

  const fit = picked.width > picked.height * 1.34 ? "contain" : "cover";
  const hiddenCount = layers.filter((l) => l.hidden && l.text.trim()).length;
  const [videoDrawn, setVideoDrawn] = useState(false);
  // Words have no picture to wait for, and one that never comes must not hold the editor back.
  React.useEffect(() => {
    if (!onDrawn) return;
    if (picked.details?.kind === "text") { onDrawn(); return; }
    const timer = setTimeout(onDrawn, 1200);
    return () => clearTimeout(timer);
  }, [onDrawn, picked.details?.kind]);
  const { theme, isLight } = useAppTheme();
  const shareColors = isLight ? undefined : SHARE_COLORS[theme];
  // Kept between renders: dragging a text layer or typing re-renders this editor
  // on every move, and the video, the photos and the drawn look do not change then.
  const preview = useMemo(() => picked.kind === "video" ? (
    <>
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit={picked.details && !postFill ? "cover" : fit} nativeControls={false} surfaceType={picked.details ? "textureView" : undefined} onFirstFrameRender={() => { setVideoDrawn(true); onDrawn?.(); }} />
      {picked.poster && !videoDrawn ? <Image source={{ uri: picked.poster }} onDisplay={onDrawn} style={StyleSheet.absoluteFill} contentFit={postFill ? fit : "cover"} /> : null}
    </>
  ) : (
    <>
      <Image source={{ uri: picked.uri }} style={[StyleSheet.absoluteFill, { opacity: 0.6 }]} contentFit="cover" blurRadius={24} />
      <Image source={{ uri: picked.uri }} onDisplay={onDrawn} placeholder={picked.poster ? { uri: picked.poster } : undefined} placeholderContentFit="contain" style={StyleSheet.absoluteFill} contentFit="contain" />
      {PhotoPreview && (look !== "none" || backdrop !== "blur" || (canFilter && filterMatrix)) ? (
        <PhotoPreview uri={picked.uri} width={editorW} height={editorH} look={look} backdrop={backdrop} filterMatrix={canFilter ? filterMatrix : null} />
      ) : null}
    </>
  ), [picked.kind, picked.uri, picked.poster, picked.details, videoDrawn, player, postFill, fit, look, backdrop, canFilter, filterMatrix, editorW, editorH, onDrawn]);

  return (
    <View style={{ flex: 1, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 10 }}>
      <LocalBlurTarget ref={stageRef} style={[styles.stage, { width: stageW, height: stageH }]}>
        {picked.details ? (
          <>
            {postKind === "text" ? preview : null}
            <SharedMomentCard stageW={stageW} stageH={stageH} kind={postKind} ratio={cardRatio} fill={postFill}
              chipBottom={96} details={picked.details} onPress={() => setPostFill(fill => !fill)}
              onMediaFrame={(frame) => setMediaFrame(previous => previous && Math.abs(previous.x - frame.x) < 0.5 && Math.abs(previous.y - frame.y) < 0.5 ? previous : { x: frame.x, y: frame.y })}
              accessibilityLabel={postFill
                ? t("stories.shrinkPost", { defaultValue: "Show the post as a card" })
                : t("stories.fillPost", { defaultValue: "Make the post fill the screen" })}>
              {postKind !== "text" ? (sharedPhoto ? <View style={{ width: editorW, height: editorH }}>{preview}</View> : preview) : null}
            </SharedMomentCard>
          </>
        ) : preview}
        <View pointerEvents="box-none" style={{
          position: "absolute",
          left: sharedPhoto && mediaFrame ? mediaFrame.x : (stageW - editorW) / 2,
          top: sharedPhoto && mediaFrame ? mediaFrame.y : (stageH - editorH) / 2,
          width: editorW, height: editorH,
        }}>
          {FilterLayer && canFilter && activeFilter && hasOverlay(activeFilter) ? (
            <FilterLayer filter={activeFilter} width={editorW} height={editorH} />
          ) : null}
          {layers
            .filter((l) => l.id !== editing?.id && !l.hidden)
            .map((l) => (
              <DraggableText
                key={l.id}
                layer={l}
                stageW={editorW}
                stageH={editorH}
                onMove={(x, y) => setLayers((ls) => ls.map((x0) => (x0.id === l.id ? { ...x0, x, y } : x0)))}
                onHide={() => setLayers((ls) => ls.map((x0) => (x0.id === l.id ? { ...x0, hidden: true } : x0)))}
                onTap={() => l.mentionAddress ? setMentionTarget({ layer: l }) : setEditing(l)}
              />
            ))}
        </View>
        {hiddenCount > 0 && !editing ? (
          <View pointerEvents="box-none" style={styles.hiddenTray}>
            <TouchableOpacity className="dark-surface" onPress={() => setLayers((ls) => ls.map((l) => (l.hidden ? { ...l, hidden: false } : l)))}
              style={[styles.hiddenPill, styles.darkGlass]} accessibilityRole="button"
              accessibilityLabel={t("stories.showHidden", { defaultValue: "Show hidden ({{count}})", count: hiddenCount })}>
              <Icon name="EyeOff" size={14} color="#fff" />
              <Text style={styles.hiddenPillText}>{t("stories.hiddenCount", { defaultValue: "Hidden ({{count}})", count: hiddenCount })}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={styles.stageTop}>
          <TouchableOpacity className="dark-surface" onPress={onBack} style={[styles.iconBtn, styles.darkGlass]} accessibilityLabel={t("stories.back", { defaultValue: "Back" })}>
            <Icon name="ChevronLeft" size={22} color="#fff" />
          </TouchableOpacity>
          {showClose ? (
            <TouchableOpacity onPress={onClose} style={styles.dismissBtn} accessibilityRole="button" accessibilityLabel={t("common.close", { defaultValue: "Close" })}>
              <View style={[styles.iconBtn, styles.closeBtn]}>
                <Icon name="X" size={22} color="#fff" />
              </View>
            </TouchableOpacity>
          ) : null}
          <View style={{ flex: 1 }}>
            {remixLabel ? <Text style={styles.remixLabel} numberOfLines={1}>{remixLabel}</Text> : null}
          </View>
          {PhotoStudio && isPhoto && picked.postTokenId == null && picked.mimeType !== "image/gif" && (
            <TouchableOpacity className="dark-surface" onPress={() => setCropping(true)} style={[styles.iconBtn, styles.darkGlass, { marginRight: 10 }]}
              accessibilityRole="button" accessibilityLabel={t("upload.studio.crop", { defaultValue: "Crop" })}>
              <Icon name="Crop" size={20} color="#fff" />
            </TouchableOpacity>
          )}
          {cropping && PhotoStudio && (
            <PhotoStudio
              photos={[{ baseUri: original.uri, mimeType: original.mimeType, edits: edit?.edits }]}
              startIndex={0}
              startTab="crop"
              onClose={() => setCropping(false)}
              onDone={([result]) => {
                if (result) setEdit(result);
                setCropping(false);
              }}
            />
          )}
          <View style={styles.tools}>
            <TouchableOpacity className="dark-surface"
              onPress={() => {
                const next = !allowReplies;
                setAllowReplies(next);
                toastInfo(next ? t("stories.repliesOn", { defaultValue: "Replies are on" }) : t("stories.repliesOff", { defaultValue: "Replies are off" }));
              }}
              style={[styles.iconBtn, styles.darkGlass]} accessibilityRole="switch" accessibilityState={{ checked: allowReplies }}
              accessibilityLabel={t("stories.replies", { defaultValue: "Replies" })}>
              <View>
                <Icon name="MessageCircle" size={20} color="#fff" />
                {allowReplies ? null : <View pointerEvents="none" style={styles.repliesOffSlash} />}
              </View>
            </TouchableOpacity>
            {maxSeconds > 1 && (!isPhoto || customPhotoDuration) && (
              <TouchableOpacity className="dark-surface" onPress={() => setChoosingPlayback(true)}
                style={[styles.iconBtn, styles.darkGlass]} accessibilityRole="button" accessibilityLabel={playbackLabel}>
                <Icon name="Clock" size={20} color="#fff" />
              </TouchableOpacity>
            )}
            <TouchableOpacity className="dark-surface" onPress={startText} style={[styles.iconBtn, styles.darkGlass]} accessibilityLabel={t("stories.text", { defaultValue: "Text" })}>
              <Icon name="Type" size={20} color="#fff" />
            </TouchableOpacity>
            {canFilter ? (
              <TouchableOpacity className="dark-surface" onPress={() => setEffectsOpen(true)} style={[styles.iconBtn, styles.darkGlass]} accessibilityRole="button" accessibilityLabel={t("stories.effects", { defaultValue: "Effects" })}>
                <Icon name="Wand" size={20} color="#fff" />
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity className="dark-surface" onPress={() => setStickersOpen(true)} style={[styles.iconBtn, styles.darkGlass]} accessibilityRole="button" accessibilityLabel={t("stories.stickers", { defaultValue: "Stickers" })}>
              <Icon name="Smile" size={20} color="#fff" />
            </TouchableOpacity>
            {compose && layers.filter((layer) => layer.mentionAddress).length < MAX_MENTIONS ? (
              <TouchableOpacity className="dark-surface" onPress={() => setMentionTarget({})} style={[styles.iconBtn, styles.darkGlass]} accessibilityRole="button"
                accessibilityLabel={t("upload.studio.mention", { defaultValue: "Mention" })}>
                <Icon name="AtSign" size={20} color="#fff" />
              </TouchableOpacity>
            ) : null}
            {picked.kind === "video" ? (
              <TouchableOpacity className="dark-surface" onPress={() => setMuted((m) => !m)} style={[styles.iconBtn, styles.darkGlass]} accessibilityLabel={t("stories.mute", { defaultValue: "Sound" })}>
                <Icon name={muted ? "VolumeX" : "Volume2"} size={20} color="#fff" />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </LocalBlurTarget>

      <View style={styles.bottomBar}>
        <TouchableOpacity onPress={() => setAudienceOpen(true)} style={[styles.chip, styles.darkGlass]}>
          <Icon name={audience === "everyone" ? "Globe" : isCloseFriends ? "Star" : "Users"} size={15} color={isCloseFriends ? "#4ade80" : "#fff"} />
          <Text style={styles.chipText}>
            {audienceLabels[audience]}
          </Text>
        </TouchableOpacity>
        {customLifetime ? (
          <TouchableOpacity onPress={() => setChoosingLifetime(true)} style={[styles.chip, styles.darkGlass]} accessibilityRole="button" accessibilityLabel={`${lifetimeLabel}, ${lifetime}h`}>
            <Text style={styles.chipText}>{spanText({ hour: lifetime })}</Text>
          </TouchableOpacity>
        ) : (
          <View style={[styles.chip, styles.darkGlass]}><Text style={styles.chipText}>24h</Text></View>
        )}
        <View style={{ flex: 1 }} />
        <TouchableOpacity onPress={() => void share()} style={[styles.shareBtn, busy && { opacity: 0.6 }]} disabled={busy || audienceBlocked}>
          {shareColors ? <LinearGradient colors={[shareColors.from, shareColors.to]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} /> : null}
          <Text style={[styles.shareText, shareColors && { color: shareColors.ink }]}>{t("stories.share", { defaultValue: "Share" })}</Text>
        </TouchableOpacity>
      </View>

      {audienceOpen && !pickingAudiencePerson && (
        <View style={styles.lifetimeOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setAudienceOpen(false)} accessible={false} />
          <ScrollView style={[styles.textTools, { maxHeight: "75%" }]} contentContainerStyle={{ gap: 8, paddingBottom: insets.bottom + 16 }} accessibilityViewIsModal>
            {(Object.keys(audienceLabels) as StoryAudience[]).filter(mode => customAudience || mode === "everyone" || mode === "followers").map(mode => (
              <TouchableOpacity key={mode} style={[styles.chip, styles.darkGlass]} accessibilityRole="radio" accessibilityState={{ checked: mode === audience }}
                onPress={() => {
                  audienceChosen.current = true;
                  if (mode !== audience) setAudiencePeople([]);
                  setAudience(mode);
                  if (mode === "followers" || mode === "everyone") AsyncStorage.setItem(AUDIENCE_KEY, mode).catch(() => {});
                }}>
                {mode === audience ? <Icon name="Check" size={16} color="#fff" /> : mode === "close_friends" ? <Icon name="Star" size={16} color="#4ade80" /> : null}
                <Text style={styles.chipText}>{audienceLabels[mode]}{mode === "close_friends" && closeFriends?.length ? ` (${formatCount(closeFriends.length)})` : ""}</Text>
              </TouchableOpacity>
            ))}
            {isCloseFriends && <>
              {closeFriends === null ? <ActivityIndicator color="#fff" /> : null}
              {(closeFriends ?? []).map(user => (
                <TouchableOpacity key={user.address} style={[styles.chip, styles.darkGlass]} onPress={() => changeCloseFriends((closeFriends ?? []).filter(item => item.address !== user.address))}>
                  <Text style={styles.chipText}>{personHandle(user, personName(user))}</Text>
                  <Icon name="X" size={14} color="#fff" />
                </TouchableOpacity>
              ))}
              <TouchableOpacity style={[styles.chip, styles.darkGlass]} disabled={closeFriends === null || closeFriends.length >= 500} onPress={() => setPickingAudiencePerson(true)}>
                <Icon name="Search" size={16} color="#fff" /><Text style={styles.chipText}>{t("common.search", { defaultValue: "Search" })}</Text>
              </TouchableOpacity>
            </>}
            {restrictPeople && <>
              {audiencePeople.map(user => (
                <TouchableOpacity key={user.address} style={[styles.chip, styles.darkGlass]} onPress={() => setAudiencePeople(current => current.filter(item => item.address !== user.address))}>
                  <Text style={styles.chipText}>@{user.username}</Text>
                  <Icon name="X" size={14} color="#fff" />
                </TouchableOpacity>
              ))}
              <TouchableOpacity style={[styles.chip, styles.darkGlass]} disabled={audiencePeople.length >= 50} onPress={() => setPickingAudiencePerson(true)}>
                <Icon name="Search" size={16} color="#fff" /><Text style={styles.chipText}>{t("common.search", { defaultValue: "Search" })}</Text>
              </TouchableOpacity>
            </>}
            <TouchableOpacity style={[styles.chip, styles.darkGlass]} onPress={() => setAudienceOpen(false)}>
              <Text style={styles.chipText}>{t("common.done", { defaultValue: "Done" })}</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      )}
      {stickersOpen && (
        <View style={styles.lifetimeOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setStickersOpen(false)} accessible={false} />
          <View style={[styles.textTools, { paddingBottom: insets.bottom + 16 }]} accessibilityViewIsModal>
            <View style={styles.textRow}>
              <Text style={[styles.chipText, { flex: 1 }]}>{t("stories.stickers", { defaultValue: "Stickers" })}</Text>
              <TouchableOpacity onPress={() => setStickersOpen(false)} style={[styles.chip, styles.darkGlass]} accessibilityRole="button">
                <Text style={styles.chipText}>{t("common.done", { defaultValue: "Done" })}</Text>
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              {[...STICKER_EMOJI, ...STICKER_SHAPES].map((g) => (
                <TouchableOpacity key={g} onPress={() => addSticker(g)} accessibilityRole="button" accessibilityLabel={g}
                  style={{ width: "14.28%", height: 48, alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontSize: 26, color: "#fff", fontWeight: "700" }}>{g}</Text>
                </TouchableOpacity>
              ))}
            </View>
            
          </View>
        </View>
      )}
      {makerOpen && (
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={[styles.lifetimeOverlay, { backgroundColor: "transparent" }]} pointerEvents="box-none">
          <View style={[styles.textTools, { paddingBottom: insets.bottom + 16 }]} accessibilityViewIsModal>
            <Text style={styles.chipText}>{t("madeFilters.makeTitle", { defaultValue: "Make a filter" })}</Text>
            <FilterMaker draft={draft} onChange={setDraft}
              onCancel={() => { setMakerOpen(false); setEffectsOpen(true); }}
              onSaved={(saved) => { setMadeFilter(saved); setDraft(emptyDraft()); setMakerOpen(false); setEffectsOpen(true); }} />
          </View>
        </KeyboardAvoidingView>
      )}
      {effectsOpen && (
        <View style={styles.lifetimeOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setEffectsOpen(false)} accessible={false} />
          <View style={[styles.textTools, { paddingBottom: insets.bottom + 16, gap: 10 }]} accessibilityViewIsModal>
            <View style={styles.textRow}>
              <Text style={[styles.chipText, { flex: 1 }]}>{t("stories.effects", { defaultValue: "Effects" })}</Text>
              <TouchableOpacity onPress={() => setEffectsOpen(false)} style={[styles.chip, styles.darkGlass]} accessibilityRole="button">
                <Text style={styles.chipText}>{t("common.done", { defaultValue: "Done" })}</Text>
              </TouchableOpacity>
            </View>
            <Text style={{ color: "hsla(0,0%,100%,0.6)", fontSize: 12 }}>{t("madeFilters.title", { defaultValue: "Filters people made" })}</Text>
            <FilterRow value={madeFilter} onPick={setMadeFilter} videoOnly={!isPhoto}
              onMake={() => { setEffectsOpen(false); setMakerOpen(true); }} />
            {madeFilter ? <FilterActions filter={madeFilter} onRemoved={() => setMadeFilter(null)} /> : null}
            {isPhoto ? <>
            <Text style={{ color: "hsla(0,0%,100%,0.6)", fontSize: 12 }}>{t("madeFilters.looks", { defaultValue: "Looks" })}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {(Object.keys(PHOTO_LOOKS) as PhotoLook[]).map((key) => (
                <TouchableOpacity key={key} onPress={() => setLook(key)} style={[styles.chip, styles.darkGlass]} accessibilityRole="radio" accessibilityState={{ checked: look === key }}>
                  {look === key && <Icon name="Check" size={16} color="#fff" />}
                  <Text style={styles.chipText}>{t(`stories.looks.${key}`, { defaultValue: key })}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <Text style={{ color: "hsla(0,0%,100%,0.6)", fontSize: 12 }}>{t("stories.backdrop", { defaultValue: "Background" })}</Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              {(Object.keys(PHOTO_BACKDROPS) as PhotoBackdrop[]).map((key) => {
                const stops = PHOTO_BACKDROPS[key];
                return (
                  <TouchableOpacity key={key} onPress={() => setBackdrop(key)} accessibilityRole="radio" accessibilityState={{ checked: backdrop === key }}
                    accessibilityLabel={t(`stories.backdrops.${key}`, { defaultValue: key })}
                    style={{ width: 36, height: 36, borderRadius: 18, overflow: "hidden", borderWidth: 2, borderColor: backdrop === key ? "#fff" : "hsla(0,0%,100%,0.25)", alignItems: "center", justifyContent: "center" }}>
                    <View style={[StyleSheet.absoluteFill, { backgroundColor: stops ? stops[0] : "hsla(0,0%,100%,0.15)" }]} />
                    {stops ? <View style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: "50%", backgroundColor: stops[1] }} /> : <Icon name="Palette" size={16} color="#fff" />}
                  </TouchableOpacity>
                );
              })}
            </View>
            </> : null}
          </View>
        </View>
      )}
      {pickingAudiencePerson && (
        <MentionSheet title={audienceLabels[audience]} excluded={(isCloseFriends ? closeFriends ?? [] : audiencePeople).map(user => user.address.toLowerCase())}
          onSelect={user => {
            if (isCloseFriends) changeCloseFriends([...(closeFriends ?? []), user]);
            else setAudiencePeople(current => [...current, user]);
            setPickingAudiencePerson(false);
          }}
          onClose={() => setPickingAudiencePerson(false)} bottom={insets.bottom} />
      )}
      {choosingPlayback && (
        <View style={styles.lifetimeOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setChoosingPlayback(false)} accessible={false} />
          <View style={[styles.textTools, { paddingBottom: insets.bottom + 16 }]} accessibilityViewIsModal>
            <View style={styles.textRow}>
              <Text style={[styles.chipText, { flex: 1 }]}>{playbackLabel} · {spanText({ second: playbackSeconds })}</Text>
              <TouchableOpacity onPress={() => setChoosingPlayback(false)} style={[styles.chip, styles.darkGlass]} accessibilityRole="button">
                <Text style={styles.chipText}>{t("common.done", { defaultValue: "Done" })}</Text>
              </TouchableOpacity>
            </View>
            <Slider style={{ width: "100%", height: 40 }} accessibilityLabel={playbackLabel}
              minimumValue={1} maximumValue={Math.ceil(maxSeconds)} step={1} value={playbackSeconds}
              minimumTrackTintColor="#ffffff" maximumTrackTintColor="#888888" thumbTintColor="#ffffff"
              onValueChange={setPlaybackSeconds} />
          </View>
        </View>
      )}

      {choosingLifetime && (
        <View style={styles.lifetimeOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setChoosingLifetime(false)} accessible={false} />
          <View style={[styles.textTools, { paddingBottom: insets.bottom + 16 }]} accessibilityViewIsModal>
            <View style={styles.textRow}>
              <Text style={[styles.chipText, { flex: 1 }]}>{lifetimeLabel}</Text>
              <TouchableOpacity style={styles.iconBtn} onPress={() => setChoosingLifetime(false)} accessibilityRole="button" accessibilityLabel={t("common.close", { defaultValue: "Close" })}>
                <Icon name="X" size={20} color="#fff" />
              </TouchableOpacity>
            </View>
            <View style={styles.textRow}>
              {STORY_LIFETIMES.map((hours) => (
                <TouchableOpacity key={hours} style={[styles.chip, lifetime === hours && styles.chipOn]}
                  accessibilityRole="button" accessibilityState={{ selected: lifetime === hours }}
                  onPress={() => { setLifetime(hours); setChoosingLifetime(false); }}>
                  <Text style={styles.chipText}>{spanText({ hour: hours })}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>
      )}

      {editing ? (
        <TextSheet
          stageRef={stageRef}
          layer={editing}
          onChange={setEditing}
          onDone={commitText}
          stageW={editorW}
          bottom={insets.bottom}
        />
      ) : null}
      {mentionTarget ? (
        <MentionSheet
          layer={mentionTarget.layer}
          excluded={layers.flatMap((layer) => layer.mentionAddress && layer.id !== mentionTarget.layer?.id ? [layer.mentionAddress] : [])}
          onSelect={selectMention}
          onClose={() => setMentionTarget(null)}
          onRemove={() => {
            setLayers((current) => current.filter((layer) => layer.id !== mentionTarget.layer?.id));
            setMentionTarget(null);
          }}
          bottom={insets.bottom}
        />
      ) : null}
    </View>
  );
}

function MentionSheet({ title, layer, excluded, onSelect, onClose, onRemove, bottom }: {
  title?: string;
  layer?: TextLayer;
  excluded: string[];
  onSelect: (user: MentionUser) => void;
  onClose: () => void;
  onRemove?: () => void;
  bottom: number;
}) {
  const { t } = useTranslation();
  const [input, setInput] = useState("");
  const query = input.trim().replace(/^@/, "");
  const debounced = useDebouncedValue(query, 220);
  const { data: users = [], isFetching } = useQuery({
    queryKey: ["story-mention-people", debounced],
    queryFn: () => mentionSearch(debounced),
    enabled: query === debounced && debounced.length > 0,
    staleTime: 30_000,
  });
  const suggestions = users.filter((user) => user.username && /^0x[0-9a-f]{40}$/i.test(user.address) && !excluded.includes(user.address.toLowerCase()));
  const loading = query !== debounced || isFetching;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.lifetimeOverlay}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
      <View style={[styles.textTools, { paddingBottom: bottom + 16 }]} accessibilityViewIsModal>
        <View style={styles.textRow}>
          <Text style={[styles.chipText, { flex: 1 }]}>{title ?? layer?.text ?? t("upload.studio.mention", { defaultValue: "Mention" })}</Text>
          {layer ? (
            <TouchableOpacity style={[styles.chip, styles.darkGlass]} onPress={onRemove} accessibilityRole="button">
              <Text style={styles.chipText}>{t("common.remove", { defaultValue: "Remove" })}</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={styles.iconBtn} onPress={onClose} accessibilityRole="button"
            accessibilityLabel={t("common.close", { defaultValue: "Close" })}>
            <Icon name="X" size={20} color="#fff" />
          </TouchableOpacity>
        </View>
        <TextInput autoFocus value={input} onChangeText={setInput} autoCapitalize="none" autoCorrect={false}
          placeholder={t("common.search", { defaultValue: "Search" })} placeholderTextColor="rgba(255,255,255,0.55)"
          keyboardAppearance="dark" style={styles.mentionInput} />
        <MentionSuggestions visible={!!query && (loading || suggestions.length > 0)}
          suggestions={loading ? [] : suggestions} loading={loading} onSelect={onSelect} />
        {query && !loading && suggestions.length === 0 ? (
          <Text style={styles.chipText}>{t("follow.noResults", { defaultValue: "No results found" })}</Text>
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

function DraggableText({
  layer,
  stageW,
  stageH,
  onMove,
  onTap,
  onHide,
}: {
  layer: TextLayer;
  stageW: number;
  stageH: number;
  onMove: (x: number, y: number) => void;
  onTap: () => void;
  /** Let go past the edge of the picture: the layer hides (it can be brought back). */
  onHide: () => void;
}) {
  const start = useRef({ x: layer.x, y: layer.y });
  // Fades while the finger has the layer past the edge, as a "let go to hide" cue.
  const [leaving, setLeaving] = useState(false);
  // PanResponder keeps cumulative movement for the lifetime of a gesture.
  // The parent updates the text layer on every move, including its callbacks.
  const latest = useRef({ layer, onMove, onTap, onHide });
  latest.current = { layer, onMove, onTap, onHide };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          start.current = { x: latest.current.layer.x, y: latest.current.layer.y };
        },
        onPanResponderMove: (_e, g) => {
          const rawX = start.current.x + g.dx / stageW;
          const rawY = start.current.y + g.dy / stageH;
          setLeaving(isOffStage(rawX, rawY));
          const x = Math.min(0.95, Math.max(0.05, rawX));
          const y = Math.min(0.95, Math.max(0.05, rawY));
          latest.current.onMove(x, y);
        },
        onPanResponderRelease: (_e, g) => {
          setLeaving(false);
          if (Math.abs(g.dx) < 4 && Math.abs(g.dy) < 4) return latest.current.onTap();
          if (isOffStage(start.current.x + g.dx / stageW, start.current.y + g.dy / stageH)) latest.current.onHide();
        },
        onPanResponderTerminate: () => setLeaving(false),
      }),
    [stageW, stageH],
  );
  const fontSize = layer.size * stageW;
  return (
    <View
      pointerEvents="box-none"
      style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}
    >
      <View {...pan.panHandlers} accessible accessibilityRole="button" accessibilityLabel={layer.text} onAccessibilityTap={onTap}
        style={{ opacity: leaving ? 0.35 : 1, transform: [
          { translateX: (layer.x - 0.5) * stageW },
          { translateY: (layer.y - 0.5) * stageH },
          { rotate: `${layer.rotation ?? 0}deg` },
        ] }}
      >
        <Text style={textStyle(layer, fontSize)}>{layer.text}</Text>
      </View>
    </View>
  );
}

/** The finger has carried the layer's centre past the edge of the picture. */
function isOffStage(x: number, y: number) {
  return x < 0 || x > 1 || y < 0 || y > 1;
}

function textStyle(layer: TextLayer, fontSize: number) {
  return {
    color: layer.color,
    fontSize,
    lineHeight: fontSize * 1.18,
    ...captionFontStyle(layer.font),
    textAlign: "center" as const,
    paddingHorizontal: fontSize * 0.32,
    borderRadius: fontSize * 0.28,
    overflow: "hidden" as const,
    ...(layer.box
      ? { backgroundColor: layer.color.toLowerCase() === "#ffffff" ? "rgba(0,0,0,0.45)" : "rgba(255,255,255,0.92)" }
      : { textShadowColor: "rgba(0,0,0,0.45)", textShadowRadius: fontSize * 0.35 }),
  };
}

function TextSheet({
  stageRef,
  layer,
  onChange,
  onDone,
  stageW,
  bottom,
}: {
  stageRef: React.RefObject<View | null>;
  layer: TextLayer;
  onChange: (l: TextLayer) => void;
  onDone: () => void;
  stageW: number;
  bottom: number;
}) {
  const { t } = useTranslation();
  const [fontsOpen, setFontsOpen] = useState(false);
  const font = layer.font ?? "classic";
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={StyleSheet.absoluteFill}>
      <Pressable style={styles.textBack} onPress={onDone}>
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 16 }}>
          <TextInput
            autoFocus
            multiline
            value={layer.text}
            onChangeText={(text) => onChange({ ...layer, text: text.slice(0, 200) })}
            placeholder={t("stories.typeSomething", { defaultValue: "Type something" })}
            placeholderTextColor="rgba(255,255,255,0.6)"
            keyboardAppearance="dark"
            style={[textStyle(layer, layer.size * stageW), { minWidth: 120, maxWidth: stageW, transform: [{ rotate: `${layer.rotation ?? 0}deg` }] }]}
          />
        </View>
        <Pressable onPress={() => {}} style={[styles.textTools, GLASS_PANEL_CLEAR, { paddingBottom: bottom + 10 }]}>
          <DrawerBlurSource value={stageRef}>
            <SheetGlass />
          </DrawerBlurSource>
          <View pointerEvents="none" style={styles.textToolShade} />
          <View style={styles.swatches}>
            {COLORS.map((c) => (
              <TouchableOpacity accessibilityState={{ selected: layer.color === c }}
                key={c}
                onPress={() => onChange({ ...layer, color: c })}
                style={[styles.swatch, { backgroundColor: c }, layer.color === c && styles.swatchOn]}
              />
            ))}
          </View>
          <View style={[styles.textRow, { flexWrap: "wrap" }]}>
            <TouchableOpacity onPress={() => onChange({ ...layer, box: !layer.box })} style={[styles.chip, styles.darkGlass]}>
              <Text style={styles.chipText}>{layer.box ? t("stories.boxOn", { defaultValue: "Box on" }) : t("stories.boxOff", { defaultValue: "Box off" })}</Text>
            </TouchableOpacity>
            {compose && (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("dmVideo.rotate", { defaultValue: "Rotate" })}
                accessibilityValue={{ text: `${layer.rotation ?? 0}°` }} style={[styles.chip, styles.darkGlass]}
                onPress={() => onChange({ ...layer, rotation: ((layer.rotation ?? 0) + 45) % 360 })}>
                <Icon name="RotateCw" size={16} color="#fff" />
                <Text style={styles.chipText}>{layer.rotation ?? 0}°</Text>
              </TouchableOpacity>
            )}
            {compose && (
              <TouchableOpacity
                accessibilityRole="button" accessibilityLabel={t("stories.captionFont", { defaultValue: "Caption font" })}
                accessibilityState={{ expanded: fontsOpen }} style={[styles.chip, styles.darkGlass]}
                onPress={() => { Keyboard.dismiss(); setFontsOpen(open => !open); }}
              >
                <Text style={[styles.chipText, captionFontStyle(font)]}>{t(`stories.captionStyles.${font}`, { defaultValue: CAPTION_FONTS[font].label })}</Text>
                <Icon name="ChevronDown" size={14} color="#fff" />
              </TouchableOpacity>
            )}
            <View style={{ flex: 1 }} />
            <TouchableOpacity onPress={onDone} style={styles.doneBtn} accessibilityLabel={t("common.done", { defaultValue: "Done" })}>
              <Icon name="Check" size={20} color="#000" />
            </TouchableOpacity>
          </View>
          {compose && fontsOpen && (
            <ScrollView style={{ maxHeight: Math.min(168, stageW / 2) }} keyboardShouldPersistTaps="always" nestedScrollEnabled>
              {captionFonts.map(id => (
                <TouchableOpacity
                  key={id} accessible accessibilityRole="radio" accessibilityState={{ checked: font === id }}
                  style={[styles.fontOption, font === id && styles.darkGlass]}
                  onPress={() => { onChange({ ...layer, font: id }); setFontsOpen(false); }}
                >
                  <Text style={[styles.chipText, captionFontStyle(id)]}>{t(`stories.captionStyles.${id}`, { defaultValue: CAPTION_FONTS[id].label })}</Text>
                  {font === id && <Icon name="Check" size={16} color="#fff" />}
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
          {compose && (
            <View style={styles.textRow}>
              <Text style={styles.chipText}>{t("articles.textSize", { defaultValue: "Text size" })}</Text>
              <Slider style={{ flex: 1 }} minimumValue={0.045} maximumValue={0.14} step={0.005} value={layer.size}
                accessibilityLabel={t("articles.textSize", { defaultValue: "Text size" })}
                minimumTrackTintColor="#fff" maximumTrackTintColor="#ddd" thumbTintColor="#fff"
                onValueChange={size => onChange({ ...layer, size })} />
            </View>
          )}
        </Pressable>
      </Pressable>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  remixLabel: { color: "#fff", fontSize: 13, fontWeight: "600", marginHorizontal: 6, textShadowColor: "#000", textShadowRadius: 5 },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.38)",
  },
  closeBtn: { backgroundColor: "#242427" },
  /** Web's dark glass over a photo: see-through dark, thin light rim. */
  darkGlass: { backgroundColor: "rgba(20,20,24,0.5)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.16)" },
  camStage: { position: "absolute", left: 8, right: 8, borderRadius: 24, overflow: "hidden", backgroundColor: "#111" },
  camOff: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 8 },
  camOffTitle: { color: "#fff", fontSize: 17, fontWeight: "600" },
  camOffBody: { color: "rgba(255,255,255,0.7)", fontSize: 14, textAlign: "center", marginBottom: 12 },
  camTop: { position: "absolute", left: 20, right: 20, flexDirection: "row", alignItems: "center", gap: 10 },
  camBottom: { position: "absolute", left: 12, right: 12, flexDirection: "row", alignItems: "center" },
  camHint: { position: "absolute", alignSelf: "center", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.35)" },
  camHintText: { color: "rgba(255,255,255,0.85)", fontSize: 12 },
  shutterHit: { position: "absolute", alignSelf: "center", width: 76, height: 76 },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: "#fff",
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  shutterDown: { transform: [{ scale: 0.94 }], backgroundColor: "rgba(255,255,255,0.4)" },
  dismissBtn: { marginLeft: 8 },
  stage: { alignSelf: "center", borderRadius: 24, overflow: "hidden", backgroundColor: "#111" },
  hiddenTray: { position: "absolute", left: 0, right: 0, bottom: 14, alignItems: "center" },
  hiddenPill: { flexDirection: "row", alignItems: "center", gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 8 },
  hiddenPillText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  stageTop: { position: "absolute", top: 10, left: 10, right: 10, flexDirection: "row", alignItems: "flex-start" },
  tools: { gap: 10 },
  repliesOffSlash: { position: "absolute", left: -2, top: 9, width: 24, height: 2, borderRadius: 1, backgroundColor: "#fff", transform: [{ rotate: "45deg" }] },
  bottomBar: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingTop: 12 },
  chip: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.18)",
  },
  chipOn: { backgroundColor: "rgba(255,255,255,0.28)" },
  chipText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  shareBtn: { height: 48, paddingHorizontal: 20, borderRadius: 10, overflow: "hidden", backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  shareText: { color: "#000", fontSize: 15, fontWeight: "700" },
  textBack: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
  lifetimeOverlay: { ...StyleSheet.absoluteFillObject, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.42)" },
  mentionInput: { minHeight: 44, borderRadius: 12, paddingHorizontal: 16, color: "#fff", backgroundColor: "rgba(255,255,255,0.1)" },
  textToolShade: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.25)" },
  textTools: { paddingHorizontal: 14, paddingTop: 12, gap: 10, backgroundColor: "#16161A", borderTopLeftRadius: 22, borderTopRightRadius: 22, borderTopWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.18)" },
  swatches: { flexDirection: "row", gap: 8 },
  swatch: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: "rgba(255,255,255,0.4)" },
  swatchOn: { borderColor: "#fff", transform: [{ scale: 1.15 }] },
  fontOption: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44, paddingHorizontal: 12, borderRadius: 10 },
  textRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  doneBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
});
