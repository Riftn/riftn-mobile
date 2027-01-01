import { KitButton, ThemeIcon } from "../components/page/PageKit";
import { usePerfProbe, perfMark } from "../libs/perfTrace";
import ThemePanel from '../components/ui/ThemePanel';
import { SheetFrost } from '../components/theme/CardFrost';
import { useTranslation as _useCopy } from 'react-i18next';
import { clock, soundMix, soundWindow, withSoundMix } from "../libs/soundWindow";
import { readDraft } from "../libs/draft-cache";
import { GAME_LIVE_CATEGORIES, gameCoverFile, type LiveGame } from '../libs/arcade-live';
import { accountDraftKey, useDraftState } from '../hooks/useDraftState';
import { DIGITAL_PURCHASES_ENABLED, IS_APP_STORE_BUILD, MATURE_CONTENT_ENABLED } from "../config/storefront";
import { normalizeCategoryName } from "../libs/strings.util";
import i18next, { t } from "i18next";
import { appLocale, formatClockTime } from "../libs/date.util";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLingering } from "../hooks/useLingering";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Image,
  Pressable,
  BackHandler,
  Alert,
  Platform,
  Modal,
  Keyboard,
  useWindowDimensions,
  PanResponder,
  StyleSheet,
} from "react-native";
import { Gesture, GestureDetector, ScrollView as GestureScrollView } from "react-native-gesture-handler";
import { COMPOSER_SHEET, useComposerSheet } from "../hooks/useComposerSheet";
import { useKeyboardLiftValue } from "../hooks/useKeyboardLiftValue";
import { selfLiftingComposers } from "../hooks/useComposerKeyboard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { audioThumbnail } from "../libs/audioThumbnail";
import { LYRICS_MAX } from "../libs/own-lyrics";
import SmartImage from "../components/common/SmartImage";
import { useNavigation, useRoute, CommonActions, useFocusEffect } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import Icon, { type IconName } from "../components/ui/Icon";
import SheetRow from "../components/ui/SheetRow";
import SheetTitle from "../components/ui/SheetTitle";
import PrimaryButton from "../components/ui/PrimaryButton";
import PollDurationChips from "../components/Post/PollDurationChips";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
} from "react-native-reanimated";
import VideoSoundButton from "../components/Upload/VideoSoundButton";
import { canMuteCameraVideo, gameScreenShareSupported, muteCameraVideo } from "../modules/media-bridge";
import * as ImagePicker from "expo-image-picker";
import { pickPostVideo as pickWithVideoExport } from "../libs/post-video-pick";
import * as DocumentPicker from "expo-document-picker";
import { useAudioRecorder, RecordingPresets, createAudioPlayer, type AudioRecorder, type AudioPlayer } from "expo-audio";
import { configureForDuckedPlayback } from "../libs/audioSession";
import { acquireRecordingAudio } from "../libs/editor/recordingAudioSession";
import { useVideoPlayer, VideoView } from "expo-video";
import { shareAudioWhenSilent } from "../libs/videoAudioMixing";
import { FEED_BUFFER_OPTIONS } from "../libs/videoBuffering";
import * as FileSystem from "expo-file-system/legacy";
import * as VideoThumbnails from "expo-video-thumbnails";
import { captureVideoCoverFrame, musicOpeningFrame, withVideoFrameSize } from "../libs/videoCover";
import { mergeHashtagCategories } from "../libs/strings.util";
import ExtraVideosStrip, { type ExtraClip } from "../components/Upload/ExtraVideosStrip";
import { MAX_VIDEO_SET_EXTRAS, moveExtra } from "../libs/video-set";
import {
  runWithPermissions,
} from "../libs/permissions.util";
import { openCroppedImagePicker, getFileName, guessMime, postImageFile, prepareImageForUpload } from "../libs/assets.util";
import { getCategoriesCached, getMintFee } from "../services/nft.service";
import { mintTakesCoins } from "../libs/own-gas";
import type { MintFeeQuoteResponse } from "../services/nft.service";
import { useMintStorage } from "../hooks/useMintStorage";
import { getAuthMethod } from "../libs/auth.utils";
import { isShortOfMintFee, formatMintFee } from "../services/mint.service";
import { getPostQuota, quotePostCharge } from "../services/post-quota.service";
import type { PostQuotaStatus } from "../services/post-quota.service";
import { defaultChainId } from "../config/constants";
import { toastError, toastInfo, toastSuccess, toastWithAction } from "../libs/toast";
import { requestAudioFocus, releaseAudioFocus } from "../libs/audioFocus";
import { useUser } from "../context/AuthContext";
import { useBannedAccount } from "../hooks/useBannedAccount";
import { BannedAccountNotice } from "../components/common/BannedAccountNotice";
import { usePostingChain } from "../hooks/usePostingChain";
import { getChainOption } from "../components/common/ChainSelector";
import { useAppPrefs } from "../hooks/useAppPrefs";
import { isSolanaChain } from "../config/solana.constants";
import { getSolanaAddress } from "../services/solana.service";
import { useMentions } from "../hooks/useMentions";
import { getAvatarUrl } from "../libs/misc";
import { getComicImageLimitForBadge, getPostImageBytesForBadge, getPostImageLimitForBadge, MAX_IMAGE_UPLOAD_BYTES, MAX_REQUEST_IMAGE_BYTES } from "../libs/post-image-allowance";
import Avatar from "../components/common/Avatar";
import ArticleEditor from "../components/article/ArticleEditor";
import { ARTICLE_BODY_MIN, ARTICLE_IMAGE_MAX, ARTICLE_SUMMARY_MAX, articleImages, articleLook, articleTextLength, insertArticleImage } from "../libs/article";
import { uploadArticleImage } from "../services/articleImage";
import MentionSuggestions from "../components/common/MentionSuggestions";
import AssetSuggestions from "../components/common/AssetSuggestions";
import { useAssetPicker } from "../hooks/useAssetPicker";
import CategoryDrawer from "../components/Upload/CategoryDrawer";
import AltTextSheet, { AltTextPill } from "../components/Upload/AltTextSheet";
import ComicPagesList from "../components/Upload/ComicPagesList";
import ComicBorderPicker from "../components/Upload/ComicBorderPicker";
import type { ComicBorder } from "../libs/comic-borders";
import DraftAssetCards from "../components/Upload/DraftAssetCards";
import { CONTENT_WARNING_MAX } from "../components/Home/ContentWarningGate";
import CommunityDrawer from "../components/Upload/CommunityDrawer";
import { getUserCommunities } from "../services/communities.service";
import type { Community } from "../types/community";
import { canConfigurePpvPreview } from "../libs/ppv-preview";
import MonetizationPanel from "../components/Upload/MonetizationPanel";
import type { MonetizationState } from "../components/Upload/MonetizationPanel";
import CustomSwitch from "../components/ui/CustomSwitch";
import TickRow from "../components/ui/TickRow";
import { CameraSideSwitch } from "../components/Upload/CameraSideSwitch";
import LiveSettingsPanel from "../components/Upload/LiveSettingsPanel";
import type { LiveSettingsState } from "../components/Upload/LiveSettingsPanel";
import { INITIAL_LIVE_SETTINGS } from "../components/Upload/LiveSettingsPanel";
import { picksLiveDevices } from "../libs/live-devices";
import ConfirmUploadModal from "../components/Upload/ConfirmUploadModal";
import { useUploadPost } from "../hooks/useUploadPost";
import { useUploadLive } from "../hooks/useUploadLive";
import { usePostSound, type AttachedSound } from "../hooks/usePostSound";
import { buildSoundtrackTag } from "../libs/parseSoundtrack";
import SoundPickerSheet from "../components/Post/SoundPickerSheet";
import ScheduleSheet from "../components/Upload/ScheduleSheet";
import { usePostSpacing } from "../components/Upload/PostSpacingSection";
import { dripTimes, gapLabel, isLater } from "../libs/post-spacing";
import ShopSheet, { type ShopBoardDraft } from "../components/Upload/ShopSheet";
import { useShopLinkAllowance } from "../hooks/useShopLinks";
import type { ShopLink } from "../services/nft.service";
import { useDrafts, emptyMonetization } from "../hooks/useDrafts";
import type { Draft } from "../hooks/useDrafts";
import GlassModal from "../components/ui/GlassModal";
import FeedCard from "../components/Home/FeedCard";
import EnhanceSheet from "../components/Upload/EnhanceSheet";
import { type VideoTrim } from "../components/Upload/VideoTrimSheet";
import { MediaControlIcon } from "../components/common/MediaControlGlyph";
import DmVideoStudio, { type StudioColour, type VideoCrop } from "../components/DM/DmVideoStudio";
import { videoEditsPayload, hasVideoEdits, postDestructShort, type PostVideoEdits } from "../libs/post-video-edits";
import { keepPlan } from "../libs/video-pieces";
import { cleanVideoTexts, finishedAspect, type VideoTextItem } from "../libs/video-text";
import type { DmVideoOptions } from "../libs/dm-video-options";
import { useVideoPreviewBox } from "../components/Upload/VideoCoverBox";
import VideoEditButton from "../components/Upload/VideoEditButton";
import DraftVideoProgress from "../components/Upload/DraftVideoProgress";
import { DeHubLoader } from "../components/DeHubLoader";
import { startDraftVideo, cancelDraftVideo } from "../services/draftVideo";
import { startDraftImage } from "../services/draftImage";
import ChoiceRow from "../components/Upload/ChoiceRow";
import PostFileField from "../components/Upload/PostFileField";
import PostFilePicker, { type PickedFile } from "../components/Upload/PostFilePicker";
import type { PostFileDraft } from "../services/post-files.service";
import { CC_LICENSE_NAMES, getDefaultLicense, parsePostLicense, type CcLicense, type PostLicense } from "../libs/post-license";
import { getDefaultVisibility, type PostVisibility } from "../libs/post-visibility";
import { draftListAudience, draftShareGroups, listReach, NO_LISTS, type ListAudience } from "../libs/post-lists";
import { useFollowGroups } from "../libs/follow-groups";
import ListAudiencePicker, { useListReach } from "../components/Upload/ListAudiencePicker";
import type { StudioResult, StudioTab } from "../components/Upload/PhotoStudio";
import type { StudioEdits } from "../components/Upload/studioPaint";
import type { FilterSettings } from "../libs/imageFilters";
import { optionalSkia } from "../libs/skia";
import { isPaintingFile } from "../libs/painting/engine";
import FreeImagesSheet, { type FreeImagePick } from "../components/Upload/FreeImagesSheet";
import type { SavedPainting } from "../components/Upload/paintingSkia";
import EmojiSheet from "../components/Upload/EmojiSheet";
import GifPicker from "../components/DM/GifPicker";
import WhenOpened from "../components/ui/WhenOpened";
import { useSwipeBackAction } from '../hooks/useSwipeBack';
import type { UploadPayload, UploadStage, PickedAudio } from "../hooks/useUploadPost";
import type { LiveUploadPayload } from "../hooks/useUploadLive";
import type { AppStackParamList } from "../navigation/types";
import { useStages } from "../context/StageContext";
import { ScreenNames } from "../navigation/ScreenNames";
import { uploadState } from "../store/upload.store";
import { postLandingActions } from "../libs/postLanding";
import type { PostLandingStyle } from "../libs/postLandingStyle";
import CrossPostPicker, { CrossPostRow, useCrossPostDestinations } from "../components/Upload/CrossPostPicker";
import MultiPostSheet from "../components/Upload/MultiPostSheet";
import QuotedPostEmbed from "../components/common/QuotedPostEmbed";
import { enhanceText, suggestVideoMeta } from "../services/ai.service";
import type { EnhanceMode, VideoSuggestions } from "../services/ai.service";
import { frameDataUrls, suggestFrameTimes, grabFrames, hasHashtag, withHashtags, withoutHashtag } from "../libs/video-suggest";
import { coverTestOf, type CoverTestDraft } from "../libs/cover-test";
import CoverTitleTest from "../components/Upload/CoverTitleTest";
import SuggestedCovers from "../components/Upload/SuggestedCovers";
import PlanFormSheet from "../components/Subscription/PlanFormSheet";
import { useQueryClient } from "@tanstack/react-query";
import { POST_TITLE_MAX, splitTitleFromText } from "../libs/post-title-split";
import { BASE_POST_TEXT_CHARS, formatCharCount, postTextLimit } from "../libs/post-text-limit";
import { haptic } from "../libs/haptics";
import { useAppTheme } from "../context/ThemeContext";
import LinkPreviewCard from "../components/common/LinkPreviewCard";
import { extractUrlsFromText } from "../libs/link-preview";
import { PostDictationButton } from "../components/Upload/PostDictationButton";
import { KeepDarkScope } from "../libs/jsx/tone";
import { TranslatedDraftNote } from "../components/Upload/TranslatedDraftNote";
import { rememberTranslateLang, translateDraft, translateLanguageName } from "../libs/post-translate";
import { ensureAiConsent } from "../libs/ai-consent";
import ComposerBodyInput from "../components/Upload/ComposerBodyInput";
import { PostFormatControls, usePostTextSelection } from "../components/common/PostTextFormatting";
import { useSettledText } from "../hooks/useSettledText";
import { minimalFlat } from "../theme/minimal";
import { uploadLocalFileToBucket, fileExtension, contentTypeForExtension } from "../libs/storage-upload";

import { formatCount } from '../libs/format-count';
import { HomePostsWarning, ReplayKeepsLine } from "../components/Allowance/AllowanceWarnings";
import MintHomeAllowance from "../components/common/MintHomeAllowance";
/** Same key web writes to localStorage — see hooks/useAppPrefs.ts on naming. */
const SHOULD_MINT_KEY = "post_should_mint";

const TITLE_MAX = POST_TITLE_MAX;
/** Height of the options box under the text, and while the text is being typed in. */
const OPTIONS_ROOM = 181;
const OPTIONS_ROOM_TYPING = 105;
/** On a phone shorter than this the keyboard leaves room for one option, or for none beside a quoted post. */
const SHORT_PHONE = 860;

/** The handle owns the pan, leaving image taps and the composer's scrolling alone. */
/** Photo tiles: one row, each in its real shape between these widths. */
const PHOTO_TILE_H = 200;
function photoTileWidth(img: { width?: number; height?: number }) {
  const aspect = img.width && img.height ? img.width / img.height : 1;
  return Math.round(Math.max(0.6, Math.min(1.6, aspect)) * PHOTO_TILE_H);
}

function PhotoOrderHandle({ index, count, slotWidth, onMove, onDrag }: {
  index: number;
  count: number;
  /** Roughly one tile plus its gap, to turn a drag into a new position. */
  slotWidth: number;
  onMove: (from: number, to: number) => void;
  onDrag: (index: number | null, x?: number, y?: number) => void;
}) {
  const { t: _copy } = _useCopy();
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    // Claimed at once so the composer sheet never takes the drag as a close.
    onPanResponderGrant: () => onDrag(index, 0, 0),
    onPanResponderMove: (_, gesture) => onDrag(index, gesture.dx, 0),
    onPanResponderRelease: (_, gesture) => {
      onMove(index, Math.max(0, Math.min(count - 1, index + Math.round(gesture.dx / slotWidth))));
      onDrag(null);
    },
    onPanResponderTerminate: () => onDrag(null),
    onPanResponderTerminationRequest: () => false,
  }), [index, count, slotWidth, onMove, onDrag]);

  return (
    <View {...responder.panHandlers} style={{ position: "absolute", left: 8, bottom: 8, zIndex: 10 }}
      className="dark-surface bg-black/70 rounded-full px-2 h-7 flex-row items-center"
      accessible accessibilityRole="button" accessibilityLabel={_copy("copy.8912e65bf642", { defaultValue: "Drag to reorder photo {{value1}} of {{value2}}", value1: index + 1, value2: count })}>
      <Icon name="Grip" size={14} color="#fff" />
      <Text className="text-white text-xs ml-1">{index + 1}</Text>
    </View>
  );
}

/**
 * Bytes this upload will send, thumbnail included.
 *
 * Measured off the files rather than trusted from the picker: an
 * ImagePickerAsset's `fileSize` is absent on some Android providers, and a
 * missing size would quietly under-quote a video. `getInfoAsync` on a URI the
 * app is about to upload is cheap, and a file it cannot stat counts as zero —
 * the server measures the real request and is the authority either way.
 */
async function measureUploadBytes(payload: {
  pickedImages: { uri: string }[];
  pickedVideo: { uri: string } | null;
  pickedAudio: { uri: string } | null;
  coverUri: string | null;
  thumbnailUri: string | null;
  articleImageUri?: string | null;
  socialImageUri?: string | null;
}): Promise<number> {
  const uris = [
    ...payload.pickedImages.map((m) => m.uri),
    payload.pickedVideo?.uri,
    payload.pickedAudio?.uri,
    // Only one of these is ever uploaded — enqueueJob takes cover first.
    payload.coverUri || payload.thumbnailUri,
    payload.articleImageUri,
    payload.socialImageUri,
  ].filter(Boolean) as string[];

  const sizes = await Promise.all(
    uris.map(async (uri) => {
      try {
        const info = await FileSystem.getInfoAsync(uri);
        return info.exists && typeof (info as any).size === "number" ? (info as any).size : 0;
      } catch {
        return 0;
      }
    }),
  );

  return sizes.reduce((sum, n) => sum + n, 0);
}

const SHOW_TITLE_PREF_KEY = "@dhb_post_show_title";
const BASE_MEDIA_UPLOAD_SIZE_BYTES = 1024 * 1024 * 1024; // 1 GB
const MAX_AUDIO_DURATION_MS = 60_000; // 60 seconds
const isMusicPost = (title: string, body: string, categories: string[]) =>
  mergeHashtagCategories(title, body, categories).some((category) => category.toLowerCase() === "music");

const AUDIO_MIME_TYPES = ["audio/mpeg", "audio/wav", "audio/aac", "audio/ogg", "audio/x-m4a", "audio/mp4", "audio/webm"];
const CATEGORIES_MIN = 0;
const CATEGORIES_MAX = 5;
/** Closing with more words than this saves the post to Drafts without asking. */
const AUTO_DRAFT_MIN_WORDS = 3;
/** " · 0:42–1:12" when the post plays one part of its song. */
function soundPartLabel(url: string): string {
  const part = soundWindow(url);
  if (!part) return "";
  return ` · ${clock(part.start)}${part.end != null ? `–${clock(part.end)}` : ""}`;
}

type PickedAsset = ImagePicker.ImagePickerAsset & {
  /** The original picture the studio draws its edits over, so edits never stack. */
  editBaseUri?: string;
  /** Photo studio edits (crop, look, adjust, marks) kept as settings for re-editing. */
  studio?: StudioEdits;
  filter?: FilterSettings;
  filterPresetId?: string;
  /** Alt text: what the picture or video shows, for people who cannot see it. */
  description?: string;
  /** Comic page caption, shown to everyone on the card. */
  caption?: string;
};

/** Alt text in upload order: the video, or each photo by position. */
/** The closed link previews still in the text: a link deleted since needs no flag. */
function closedLinksIn(closed: string[], text: string): string[] | undefined {
  if (!closed.length) return undefined;
  const inText = new Set(extractUrlsFromText(text));
  const kept = closed.filter((url) => inText.has(url));
  return kept.length ? kept : undefined;
}

function mediaDescriptionsOf(video: PickedAsset | null, images: PickedAsset[]): string[] | undefined {
  if (video) return video.description ? [video.description] : undefined;
  return images.some(img => img.description) ? images.map(img => img.description || "") : undefined;
}

const isGifAsset = (a: PickedAsset) =>
  a.mimeType === "image/gif" || /.gif$/i.test((a.fileName || a.uri || "").split("?")[0]);

/** The photo studio is drawn with Skia, which older installs lack. */
const studioPaintLib = optionalSkia(() => require("../components/Upload/studioPaint") as typeof import("../components/Upload/studioPaint"));
const videoTextLib = optionalSkia(() => require("../components/Upload/videoTextSkia") as typeof import("../components/Upload/videoTextSkia"));
const PhotoStudio = optionalSkia(
  () => require("../components/Upload/PhotoStudio").default as typeof import("../components/Upload/PhotoStudio").default,
);
/** Painting is drawn with Skia too. */
const PaintingStudio = optionalSkia(
  () => require("../components/Upload/PaintingStudio").default as typeof import("../components/Upload/PaintingStudio").default,
);
type MediaMode = "none" | "images" | "video" | "audio";

/**
 * Some Android ContentProviders hand back a null `type`, so fall back to the
 * MIME type before assuming a pick is a photo.
 */
const isVideoAsset = (asset: PickedAsset): boolean =>
  asset.type === "video" || !!asset.mimeType?.startsWith("video/");

/**
 * The confirm dialogs' type, written as inline colours: inside a modal on the
 * phone the class colours (text-white) kept the dark theme's values and drew
 * white type on System Light's pale glass. Inline greys go through the light
 * pass like the rest of the screen.
 */
const DIALOG_INK = { color: "#FFFFFF" };
const DIALOG_MUTED = { color: "#A6A9AC" };
const ASK_ROW = { flexDirection: "row", gap: 8 } as const;
const ASK_HALF = { flex: 1 };
const ASK_STACK = { gap: 8 };


export default function UploadScreen() {
  usePerfProbe("UploadScreen");
  perfMark("upload:render");
  const { t: _copy } = _useCopy();
  // Minimal: the recorder, audio and poll panels dissolve into the page
  // (padding kept); media frames, pickers and menus stay as they are.
  const { isMinimal, theme, colors: themeColors } = useAppTheme();
  const articleUi = useMemo(() => articleLook(theme), [theme]);
  const queryClient = useQueryClient();
  const nav = useNavigation<any>();
  const route = useRoute<RouteProp<AppStackParamList, typeof ScreenNames.Upload>>();
  const incomingDraft = route.params?.draft as Draft | undefined;
  const incomingQuotedTokenId = route.params?.quotedTokenId ?? incomingDraft?.quotedTokenId;
  const incomingQuotedPost = route.params?.quotedPost as Record<string, any> | undefined;
  const incomingInitialText = route.params?.initialText;
  const liveGame = route.params?.liveGame as LiveGame | undefined;
  const incomingImages = route.params?.images;
  const incomingVideo = route.params?.video;
  const incomingAudio = route.params?.audio;
  const playlistUpload = route.params?.playlistUpload;
  const authUser = useUser();
  const { isBanned: accountBanned } = useBannedAccount();
  // Comic: a photo post shown as collector cards, each page with a caption.
  const [comicMode, setComicMode] = useState(false);
  const [paintingOpen, setPaintingOpen] = useState(false);
  const [freeImagesTarget, setFreeImagesTarget] = useState<"post" | "article-cover" | null>(null);
  /** The comic's border preset; null is the theme's own foil. */
  const [comicBorder, setComicBorder] = useState<ComicBorder | null>(null);
  const imageLimit = (comicMode ? getComicImageLimitForBadge : getPostImageLimitForBadge)(
    authUser?.badgeBalance,
    authUser?.username,
    authUser?.badgeLock,
  );
  const { postingChainId } = useAppPrefs();
  const preferredChainId = getChainOption(postingChainId)?.id ?? defaultChainId;
  const effectivePostChainId = preferredChainId;
  const mintChainId = effectivePostChainId;
  const titleRef = useRef<TextInput>(null);
  const bodyInputRef = useRef<TextInput>(null);

  // Closes the keyboard whatever holds it. RN on Android only hides the keys
  // inside a focused field's own blur, so once the field has lost focus
  // natively (it can mid-post) blur() and Keyboard.dismiss() do nothing and
  // the keys stay up over Home. Then focus one of the composer's own fields
  // for a moment and blur it, which does hide them.
  const closeKeyboard = useCallback(() => {
    const focused = TextInput.State.currentlyFocusedInput();
    if (focused) {
      focused.blur();
    } else if (Platform.OS === "android" && Keyboard.isVisible()) {
      const field = bodyInputRef.current ?? titleRef.current;
      field?.focus();
      field?.blur();
    }
    Keyboard.dismiss();
  }, []);
  // Keyboard height above the screen's bottom edge (see hooks/useKeyboardLayout.ts).
  // The toolbar's own lift rides with the keys on the UI thread (no re-render).
  // iPhone: the composer is a native modal sheet, and a sheet runs to the very
  // bottom of the screen, below where the safe area ends. The keyboard is
  // measured from that same edge, so the bar rises by all of it; taking the
  // home-indicator band off left the Post row that far under the keys.
  const { top: safeTop, bottom: safeBottom } = useSafeAreaInsets();
  const kbLiftValue = useKeyboardLiftValue(Platform.OS === "ios" ? 0 : safeBottom);
  // With the keys down the iPhone bar still sits clear of the home-indicator
  // band: flush against the bottom edge, the round screen corners shaved the
  // camera and Post buttons at either end.
  const restBottom = Platform.OS === "ios" ? safeBottom : 0;
  const toolbarLiftStyle = useAnimatedStyle(() => ({ marginBottom: Math.max(kbLiftValue.value, restBottom) }));
  // The composer lifts its own bar and its editor scrolls to the caret, so the
  // app-wide keyboard pan must leave it alone. On a long post the text box runs
  // past the bottom of the editor, the pan read that as "covered by the keys"
  // and slid the whole screen up: the header went under the status bar and a
  // blank band opened between the bar and the keyboard.
  const composerRootRef = useRef<View>(null);
  useEffect(() => {
    selfLiftingComposers.add(composerRootRef);
    return () => { selfLiftingComposers.delete(composerRootRef); };
  }, []);
  // While the title or text is being typed in, the options box below gives
  // up most of its height so the writing area has room to show (and scroll
  // through) the title and several lines, not just the last two.
  const [writing, setWriting] = useState(false);
  const startWriting = useCallback(() => setWriting(true), []);
  const stopWriting = useCallback(() => setWriting(false), []);
  // Only while the keys are up: Android's back key hides the keyboard but
  // leaves the cursor in the text, and the options stayed squeezed into one
  // row on a mostly empty screen (Requests board). It gives way together with
  // the rising keys. Waiting for the "keyboard shown" event left no room for
  // the text until then, and the first line slid out of view and back.
  const { height: phoneHeight } = useWindowDimensions();
  const typingRoom = phoneHeight >= SHORT_PHONE ? OPTIONS_ROOM_TYPING : incomingQuotedTokenId ? 0 : 53;
  const optionsRoomStyle = useAnimatedStyle(() => ({
    maxHeight: writing ? OPTIONS_ROOM - (OPTIONS_ROOM - typingRoom) * Math.min(1, kbLiftValue.value / 160) : OPTIONS_ROOM,
  }), [writing, typingRoom]);
  const { saveDraft, deleteDraft } = useDrafts(authUser?.address);

  const avatarUri = useMemo(
    () => getAvatarUrl(authUser?.avatarImageUrl),
    [authUser?.avatarImageUrl],
  );

  // The main input is always the post description (1,000+ chars by badge), as on web.
  // The title is its own 140-char field: forced for video/audio, toggleable
  // for everything else via the "Title" switch in the extras section.
  const sharedVideoId = route.params?.sharedVideoId;
  const sharedPhotoId = route.params?.sharedPhotoId;
  const newPostScope = liveGame ? `live-game:${liveGame.slug}` : playlistUpload ? `playlist:${playlistUpload.id}:${incomingAudio?.name}` : sharedPhotoId ? `shared-photo:${sharedPhotoId}` : sharedVideoId ? `shared-video:${sharedVideoId}` : "new";
  const draftScope = `post:${incomingDraft?.id ?? (incomingQuotedTokenId ? `${route.params?.lyricSong ? "song" : "quote"}:${incomingQuotedTokenId}` : newPostScope)}`;
  const [bodyText, setBodyText] = useDraftState(draftScope + ":bodyText", "");
  const bodyMentions = useMentions(bodyText, setBodyText);
  const bodyAssets = useAssetPicker(bodyText, setBodyText);
  const [titleText, setTitleText] = useDraftState(draftScope + ":titleText", "");
  const [showTitle, setShowTitle] = useDraftState(draftScope + ":showTitle", false);
  const [articleMode, setArticleMode] = useDraftState(draftScope + ":articleMode", false);
  const [articleBody, setArticleBody] = useDraftState(draftScope + ":articleBody", "");
  // The song's own words, for music and music videos.
  const [lyrics, setLyrics] = useDraftState(draftScope + ":lyrics", "");
  const [articlePreview, setArticlePreview] = useState(false);
  const [articleSelection, setArticleSelection] = useState({ start: 0, end: 0 });
  const formatArticle = useCallback((before: string, after: string, placeholder: string, block = false) => {
    const { start, end } = articleSelection;
    const selected = articleBody.slice(start, end) || placeholder;
    const prefix = block && start > 0 && articleBody[start - 1] !== "\n" ? "\n" : "";
    setArticleBody(`${articleBody.slice(0, start)}${prefix}${before}${selected}${after}${articleBody.slice(end)}`);
    setArticleSelection({ start: start + prefix.length + before.length, end: start + prefix.length + before.length + selected.length });
  }, [articleBody, articleSelection, setArticleBody]);
  // Pictures inside the article upload as soon as they are picked and go in
  // where the cursor was, each on its own lines with an empty caption.
  const [articleUploads, setArticleUploads] = useState(0);
  const articleBodyNow = useRef(articleBody);
  articleBodyNow.current = articleBody;
  const addArticleImages = useCallback(async () => {
    const room = ARTICLE_IMAGE_MAX - articleImages(articleBodyNow.current).length - articleUploads;
    if (room <= 0) {
      toastError(t("articles.imageLimit", { count: ARTICLE_IMAGE_MAX, defaultValue: "Articles can hold up to {{count}} images" }));
      return;
    }
    await runWithPermissions(["photos"], async () => {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        selectionLimit: room,
        quality: 1,
      });
      if (result.canceled || !result.assets?.length) return;
      const picked = result.assets.slice(0, room);
      let at = articleSelection.end;
      setArticleUploads(n => n + picked.length);
      for (const asset of picked) {
        try {
          const url = await uploadArticleImage(asset);
          const next = insertArticleImage(articleBodyNow.current, at, url);
          at = next.cursor;
          articleBodyNow.current = next.body;
          setArticleBody(next.body);
          setArticleSelection({ start: next.cursor, end: next.cursor });
        } catch {
          toastError(t("articles.imageFailed", { defaultValue: "That image could not be added. Try another one." }));
        } finally {
          setArticleUploads(n => n - 1);
        }
      }
    });
  }, [articleUploads, articleSelection.end, setArticleBody, t]);
  const [articleImageUri, setArticleImageUri] = useState<string | null>(null);
  const [socialImageUri, setSocialImageUri] = useState<string | null>(null);
  // Credit line a free cover photo added to the body, dropped again when the cover changes.
  const articleCoverCredit = useRef<string | null>(null);
  const setArticleCover = useCallback((uri: string | null, credit: string | null = null) => {
    setArticleImageUri(uri);
    setSocialImageUri(uri);
    const previous = articleCoverCredit.current;
    articleCoverCredit.current = credit;
    if (!previous && !credit) return;
    setArticleBody((prev) => {
      let body = previous ? prev.replace(`\n\n${previous}`, "").replace(previous, "") : prev;
      if (credit) body = body.trim() ? `${body.trimEnd()}\n\n${credit}` : credit;
      return body;
    });
  }, [setArticleBody]);
  const pickArticleImage = useCallback(async () => {
    await runWithPermissions(["photos"], async () => {
      const uri = await openCroppedImagePicker({ width: 1200, height: 630, quality: 0.9, forceJpg: true });
      if (uri) setArticleCover(uri);
    });
  }, [setArticleCover]);
  const articleShareImageUri = socialImageUri || articleImageUri;

  // Same preference web keeps in localStorage under `post_show_title`.
  useEffect(() => {
    AsyncStorage.getItem(SHOW_TITLE_PREF_KEY)
      .then((v) => {
        if (v === "true") setShowTitle.initialize(true);
      })
      .catch(() => {});
  }, [setShowTitle]);
  const [categories, setCategories] = useDraftState<string[]>(draftScope + ":categories", []);
  const [allCategories, setAllCategories] = useState<string[]>([]);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [communityOpen, setCommunityOpen] = useState(false);
  // Use the same account as the draft and upload, including wallet-only sign-ins.
  const communityWallet = (authUser?.walletAddress || authUser?.address || "").toLowerCase();
  const [memberships, setMemberships] = useState<{ wallet: string; communities: Community[] } | null>(null);
  const userCommunities = memberships?.wallet === communityWallet ? memberships.communities : [];
  const [pickedImages, setPickedImages] = useState<PickedAsset[]>([]);
  const [imageEdit, setImageEdit] = useState<{ index: number; tab: StudioTab } | null>(null);
  const skipPhotoAutoEdit = useRef(false);
  const seenPhotos = useRef<Set<string>>(new Set());
  const [altEditor, setAltEditor] = useState<{ kind: "image" | "video"; index: number } | null>(null);
  // The alt sheet slides away with its content instead of vanishing.
  const altShown = useLingering(altEditor);
  // The content warning being written: null is "none", "" is "toggled on, still empty".
  const [contentWarning, setContentWarning] = useState<string | null>(null);
  // The poster closed the $TICKER / address card, so the post goes out without one.
  const [hideAssetCards, setHideAssetCards] = useState(false);
  // Links whose preview card the poster closed with its X. Goes out with the
  // post, so the feed draws no card for them either.
  const [hiddenLinkPreviews, setHiddenLinkPreviews] = useState<string[]>([]);
  const closeLinkPreview = useCallback((url: string) => {
    setHiddenLinkPreviews((prev) => (prev.includes(url) ? prev : [...prev, url]));
  }, []);
  // Who may quote the post. Anyone, unless the creator narrows it.
  const [quotePolicy, setQuotePolicy] = useState<"public" | "followers" | "nobody">("public");
  // Who may reply. Anyone, unless the creator narrows it.
  const [replyPolicy, setReplyPolicy] = useState<"public" | "followers" | "following" | "mentioned">("public");
  // How others may reuse it. null follows the account's default license
  // (Settings > Privacy), so a change there reaches an open composer.
  const [licenseChoice, setLicense] = useState<PostLicense | null>(null);
  const license: PostLicense = licenseChoice ?? getDefaultLicense(authUser?.customs as Record<string, unknown> | undefined);
  // Who may see the post. Everyone, unless the creator narrows it; fixed once posted.
  // null follows the account's default (Settings > Privacy), like the license above.
  const [visibilityChoice, setVisibility] = useState<PostVisibility | null>(null);
  const visibility: PostVisibility = visibilityChoice ?? getDefaultVisibility(authUser?.customs as Record<string, unknown> | undefined);
  // With "lists": which ones, and who is left out.
  const [listAudience, setListAudience] = useState<ListAudience>(NO_LISTS);
  const { groups: savedLists, ready: listsReady } = useFollowGroups(visibility === "lists" ? authUser?.address : null);
  const listReachText = useListReach(listAudience, savedLists, authUser?.address);
  // Hold menu on a photo tile (index), or null.
  const [showPreview, setShowPreview] = useState(false);
  const [photoMenu, setPhotoMenu] = useState<number | null>(null);
  const [draggedPhoto, setDraggedPhoto] = useState<{ index: number; x: number; y: number } | null>(null);
  const movePhoto = useCallback((from: number, to: number) => {
    setPickedImages(prev => {
      if (from === to || from < 0 || to < 0 || from >= prev.length || to >= prev.length) return prev;
      const next = [...prev];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });
  }, []);
  const photoDragHold = useRef<{ value: boolean } | null>(null);
  const onPhotoDrag = useCallback((index: number | null, x = 0, y = 0) => {
    if (photoDragHold.current) photoDragHold.current.value = index !== null;
    setDraggedPhoto(index === null ? null : { index, x, y });
  }, []);
  const [fullscreenImageUri, setFullscreenImageUri] = useState<string | null>(null);
  const [pickedVideo, setPickedVideo] = useState<PickedAsset | null>(null);
  // The speaker on the video: off makes a copy without the sound on this phone,
  // and that copy is what gets uploaded. On goes back to the first file.
  const [silentVideo, setSilentVideo] = useState<{ of: string; uri: string | null } | null>(null);
  const soundOff = !!pickedVideo && silentVideo?.of === pickedVideo.uri;
  const silencing = soundOff && !silentVideo?.uri;
  const postVideoUri = soundOff ? silentVideo?.uri ?? undefined : pickedVideo?.uri;
  const toggleVideoSound = useCallback(async () => {
    const uri = pickedVideo?.uri;
    if (!uri || silencing) return;
    // The preview plays what will be posted: silent, or with its sound back.
    setIsMuted(!soundOff);
    if (soundOff) { setSilentVideo(null); return; }
    setSilentVideo({ of: uri, uri: null });
    try {
      const silent = await muteCameraVideo(uri);
      setSilentVideo((now) => (now?.of === uri ? { of: uri, uri: silent } : now));
    } catch {
      setSilentVideo((now) => (now?.of === uri ? null : now));
      toastError(t("upload.soundOffFailed", { defaultValue: "Couldn't take the sound off this video" }));
    }
  }, [pickedVideo?.uri, silencing, soundOff, t]);
  /** Videos two to four of a video carousel (libs/video-set). */
  const [extraVideos, setExtraVideos] = useState<ExtraClip[]>([]);
  // No first video (posted, cleared, or a live started): no carousel either.
  useEffect(() => {
    if (!pickedVideo) setExtraVideos((prev) => (prev.length ? [] : prev));
  }, [pickedVideo]);
  // Trim on the picked video (seconds), cut by the server from the draft upload.
  const [videoTrim, setVideoTrim] = useState<VideoTrim | null>(null);
  const [showVideoTrim, setShowVideoTrim] = useState(false);
  // The video edit screen's choices while it is open (Cover and Trim).
  const [videoEditOpts, setVideoEditOpts] = useState<DmVideoOptions>({});
  const [videoCoverAt, setVideoCoverAt] = useState<number | undefined>(undefined);
  /** Other covers and titles to try on this video once it is posted. */
  const [coverTest, setCoverTest] = useState<CoverTestDraft | undefined>(undefined);
  useEffect(() => setCoverTest(undefined), [pickedVideo?.uri]);
  // Mirror, turn and colour (baked by the server) and the post timer, kept on Confirm.
  const [videoEdits, setVideoEdits] = useState<PostVideoEdits | null>(null);
  const [videoDestruct, setVideoDestruct] = useState<number | null>(null);
  // While the edit screen is open.
  const [videoColourDraft, setVideoColourDraft] = useState<StudioColour>({});
  const [videoCropDraft, setVideoCropDraft] = useState<VideoCrop>({});
  const [videoPiecesDraft, setVideoPiecesDraft] = useState<{ splits?: number[]; dropped?: number[] }>({});
  const [videoTextsDraft, setVideoTextsDraft] = useState<VideoTextItem[]>([]);
  const [videoDestructDraft, setVideoDestructDraft] = useState<number | null>(null);
  const [videoAltDraft, setVideoAltDraft] = useState("");
  const [coverPictureDraft, setCoverPictureDraft] = useState<string | null>(null);
  // The plain frame the cover was taken from, so edits are painted on it only once.
  const rawThumbRef = useRef<string | null>(null);
  const automaticCover = useRef<{ video: string; uri: string; opening?: string } | null>(null);
  // Invalidate old auto captures and edits when the confirmed cover changes.
  const coverRevision = useRef(0);
  const pendingFrame = useRef(0);
  useEffect(() => () => { pendingFrame.current++; }, [
    showVideoTrim, pickedVideo?.uri, videoEditOpts, coverPictureDraft, videoColourDraft,
    videoCropDraft, videoPiecesDraft, videoTextsDraft, videoDestructDraft, videoAltDraft,
  ]);
  const bakedThumbs = useRef(new Set<string>());
  const restoringVideo = useRef<Draft | null>(null);
  useEffect(() => {
    const saved = restoringVideo.current;
    if (saved && saved.videoUri === pickedVideo?.uri) {
      restoringVideo.current = null;
      setVideoTrim(saved.videoTrim ?? null);
      setVideoEdits(saved.videoEdits ?? null);
      setVideoDestruct(saved.videoDestruct ?? null);
      setVideoCoverAt(saved.videoCoverAt);
      return;
    }
    setVideoCoverAt(undefined);
    setVideoTrim(null);
    setVideoEdits(null);
    setVideoDestruct(null);
    setVideoColourDraft({});
    setVideoCropDraft({});
    setVideoDestructDraft(null);
    setVideoAltDraft("");
    setCoverPictureDraft(null);
  }, [pickedVideo?.uri]);
  const [pickedAudio, setPickedAudio] = useState<PickedAudio | null>(null);
  const [isAudioRecording, setIsAudioRecording] = useState(false);
  const [audioRecordingElapsed, setAudioRecordingElapsed] = useState(0);
  const audioRecorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const audioRecordingRef = useRef<AudioRecorder | null>(null);
  const recordingGeneration = useRef(0);
  const recordingBusy = useRef(false);
  const releaseTake = useRef<(() => Promise<void>) | null>(null);
  const audioTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioStartTimeRef = useRef(0);
  const [audioMeterBars, setAudioMeterBars] = useState<number[]>([]);
  const audioMeterBarsRef = useRef<number[]>([]);
  const [showAudioMenu, setShowAudioMenu] = useState(false);
  const [showPostOptions, setShowPostOptions] = useState(false);
  const crossPostDestinations = useCrossPostDestinations();
  const audioPreviewRef = useRef<AudioPlayer | null>(null);
  const audioPreviewListenerRef = useRef<{ remove: () => void } | null>(null);
  const [isAudioPreviewPlaying, setIsAudioPreviewPlaying] = useState(false);

  const previewGeneration = useRef(0);
  const handleStopAudioPreviewFocus = useCallback(() => {
    previewGeneration.current++;
    try { audioPreviewRef.current?.pause(); } catch {}
    setIsAudioPreviewPlaying(false);
  }, []);

  const disposePreview = useCallback(() => {
    handleStopAudioPreviewFocus();
    try { audioPreviewListenerRef.current?.remove(); } catch {}
    audioPreviewListenerRef.current = null;
    try { audioPreviewRef.current?.remove(); } catch {}
    audioPreviewRef.current = null;
    releaseAudioFocus(handleStopAudioPreviewFocus);
  }, [handleStopAudioPreviewFocus]);
  const [isMuted, setIsMuted] = useState(true);
  const [monetization, setMonetization] = useDraftState<MonetizationState>(draftScope + ":monetization", {
    ppvEnabled: false,
    ppvData: { price: "" },
    bountyEnabled: false,
    bountyData: { viewers: "", commenters: "", rewardPerPerson: "" },
    tokenGatedEnabled: false,
    subscribersEnabled: false,
    tokenGateData: { minAmount: "" },
  });
  const [thumbnailUri, setThumbnailUri] = useState<string | null>(null);
  const [coverUri, setCoverUri] = useState<string | null>(null);
  const [embeddedCover, setEmbeddedCover] = useState<{ audio: PickedAudio; uri: string | null } | null>(null);
  useEffect(() => {
    if (!pickedAudio || pickedVideo || coverUri || thumbnailUri) return;
    setEmbeddedCover({ audio: pickedAudio, uri: audioThumbnail(pickedAudio) });
  }, [pickedAudio, pickedVideo, coverUri, thumbnailUri]);
  const audioPoster = coverUri || thumbnailUri || (embeddedCover && embeddedCover.audio === pickedAudio ? embeddedCover.uri : null);


  const [isQuoteMode, setIsQuoteMode] = useState(!!incomingQuotedTokenId);
  const [quotedTokenId, setQuotedTokenId] = useState<number | string | undefined>(incomingQuotedTokenId);
  const [quotedPost, setQuotedPost] = useState<Record<string, any> | undefined>(incomingQuotedPost);

  const [isLiveMode, setIsLiveMode] = useState(!!route.params?.live);
  const [isStageMode, setIsStageMode] = useState(false);
  const crossPostCount = visibility === "public" && !isLiveMode && !isStageMode && !articleMode && !isQuoteMode ? crossPostDestinations.length : 0;
  const [showLiveOptions, setShowLiveOptions] = useState(false);
  const [liveSettings, setLiveSettings] = useState<LiveSettingsState>(INITIAL_LIVE_SETTINGS);
  const [showLiveSettings, setShowLiveSettings] = useState(false);
  const [liveThumbnailUri, setLiveThumbnailUri] = useState<string | null>(null);

  /** A file from My Files the post hands out, free or for tokens. */
  const [postFile, setPostFile] = useDraftState<PostFileDraft | null>(draftScope + ":postFile", null);
  const [filePickerOpen, setFilePickerOpen] = useState(false);
  const [sellFile, setSellFile] = useState<PickedFile | null>(null);
  const [pollEnabled, setPollEnabled] = useDraftState(draftScope + ":pollEnabled", false);
  const [pollQuestion, setPollQuestion] = useDraftState(draftScope + ":pollQuestion", "");
  const [pollOptions, setPollOptions] = useDraftState(draftScope + ":pollOptions", ["", ""]);
  const [pollDurationHours, setPollDurationHours] = useDraftState(draftScope + ":pollDurationHours", 24);
  const [pollIsMultiple, setPollIsMultiple] = useDraftState(draftScope + ":pollIsMultiple", false);

  const [showSaveDraftModal, setShowSaveDraftModal] = useState(false);
  // The draft popups draw in their own window, outside the screen's theme
  // colours, so System Light printed white text on the light panel.
  const [showDiscardModal, setShowDiscardModal] = useState(false);
  const [showPlanForm, setShowPlanForm] = useState(false);
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [showEnhanceSheet, setShowEnhanceSheet] = useState(false);
  // AI menu > Translate: the words before, so the translation can be undone
  // until the post goes out or the writer types over it.
  const [draftTranslation, setDraftTranslation] = useState<{ original: string; translated: string; from: string | null } | null>(null);
  const [showEmojiSheet, setShowEmojiSheet] = useState(false);
  const [showGifs, setShowGifs] = useState(false);
  /** Caret position in the body input, so emoji land where the cursor is. */
  const {
    selectionRef: bodySelectionRef, hasSelection: bodyHasSelection,
    updateSelection: updateBodySelection, hideSelectionMenu: hideBodySelectionMenu,
  } = usePostTextSelection();
  // The link card follows the text once typing pauses (a paste shows at once),
  // not every keystroke of a half-typed address.
  const previewText = useSettledText(bodyText);
  /** Track the draft id if we're editing one (so we can delete on save/post) */
  const restoredDraftIdRef = useRef<string | null>(null);

  const liveSettingsProgress = useSharedValue(0);

  useEffect(() => {
    liveSettingsProgress.value = withTiming(showLiveSettings ? 1 : 0, {
      duration: 250,
    });
  }, [showLiveSettings, liveSettingsProgress]);

  const liveSettingsAnimStyle = useAnimatedStyle(() => ({
    opacity: liveSettingsProgress.value,
    maxHeight: liveSettingsProgress.value * 500,
    flexShrink: 1,
    overflow: "hidden" as const,
  }));

  const mediaMode: MediaMode = useMemo(() => {
    if (pickedVideo) return "video";
    if (pickedAudio) return "audio";
    if (pickedImages.length > 0) return "images";
    return "none";
  }, [pickedVideo, pickedAudio, pickedImages.length]);

  /**
   * Whether this post goes on-chain.
   *
   * Off by default on the built-in wallet — a first post then needs no wallet
   * key, no gas and no waiting on a transaction, and lands in the feed as soon
   * as the upload finishes. On by default for an external wallet, which signs
   * for itself and pays its own gas. Remembered once set either way, under the
   * same key web uses (see hooks/useAppPrefs.ts on key naming).
   */
  const [shouldMint, setShouldMint] = useState(false);
  const [mintFee, setMintFee] = useState<MintFeeQuoteResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Opened from Fractions > Create > Fraction: the post is minted.
      if (route.params?.mint) { setShouldMint(true); return; }
      const stored = await AsyncStorage.getItem(SHOULD_MINT_KEY).catch(() => null);
      if (cancelled) return;
      if (stored === "true" || stored === "false") {
        setShouldMint(stored === "true");
        return;
      }
      const { method } = await getAuthMethod().catch(() => ({ method: null as null }));
      if (!cancelled) setShouldMint(method !== "local");
    })();
    return () => { cancelled = true; };
  }, []);

  const handleSetShouldMint = useCallback((value: boolean) => {
    setShouldMint(value);
    AsyncStorage.setItem(SHOULD_MINT_KEY, String(value)).catch(() => {});
  }, []);

  /**
   * The creator's own content rating.
   *
   * Deliberately NOT remembered between posts, unlike the mint and title
   * toggles: a sticky "mature" would keep marking safe posts long after the
   * one that needed it, and a sticky "safe" is worse — it makes the
   * declaration something you forget rather than something you make.
   */
  const [isMature, setIsMature] = useState(false);

  /**
   * Published for children — the Kids Mode allowlist.
   *
   * Same reasoning as the rating above and pointing the other way: reset after
   * every post rather than remembered, because a flag that stays on is a flag
   * that eventually marks something nobody meant to put in front of a child.
   *
   * The two are mutually exclusive, enforced here as well as on the server:
   * marking a post mature clears this, so the payload can never carry the
   * contradiction the API refuses with an error the creator cannot act on.
   */
  const [isForKids, setIsForKids] = useState(false);
  const [forKidsConfirmOpen, setForKidsConfirmOpen] = useState(false);
  useEffect(() => {
    if (isMature && isForKids) setIsForKids(false);
  }, [isMature, isForKids]);

  /**
   * The creator's Shop board — affiliate and shop links for this post.
   *
   * Empty is the toggle being off; there is no separate boolean, because a
   * board with no links in it and no board are the same post.
   */
  const [shopLinks, setShopLinks] = useDraftState<ShopLink[]>(draftScope + ":shopLinks", []);
  /**
   * The creator's own store listings picked for the board, by id.
   *
   * Held as ids because they are attached in Supabase after the mint returns a
   * tokenId — there is nothing to attach to before then, so the composer only
   * carries the choice.
   */
  const [shopListingIds, setShopListingIds] = useState<string[]>([]);
  const [shopSheetVisible, setShopSheetVisible] = useState(false);
  const shopAllowance = useShopLinkAllowance();
  const shopRows = shopLinks.length + shopListingIds.length;

  // Bounty locks tokens through the mint transaction, so it cannot ride on a
  // post that never goes on-chain.
  const mintRequired = monetization.bountyEnabled;
  // Minting is a paid NFT action, so the App Store build never mints (3.1.1).
  const effectiveShouldMint = !isQuoteMode && DIGITAL_PURCHASES_ENABLED && (shouldMint || mintRequired);
  const needsPostingWallet = !isStageMode && effectiveShouldMint;
  const { ready: postingChainReady, solanaAddress, setSolanaAddress } = usePostingChain(preferredChainId, needsPostingWallet);

  /** What the mint costs. Only sponsored sessions are charged, so only they ask. */
  useEffect(() => {
    if (!effectiveShouldMint || isSolanaChain(effectivePostChainId)) {
      setMintFee(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const { method } = await getAuthMethod().catch(() => ({ method: null as null }));
      if (cancelled || method !== "local") return;
      const quote = await getMintFee(mintChainId);
      if (!cancelled) setMintFee(quote);
    })();
    return () => { cancelled = true; };
  }, [effectiveShouldMint, mintChainId]);

  // Lives and videos also pay their first year of storage, in tokens.
  const { quote: mintStorage } = useMintStorage(
    isLiveMode ? "live" : pickedVideo ? "video" : null,
    effectiveShouldMint && !isSolanaChain(effectivePostChainId),
  );

  const mintFeeLabel = [
    !mintTakesCoins(mintFee) ? null : mintFee.ownGas
      ? t("mintChain.networkFee", { defaultValue: "{{amount}} network fee", amount: `${formatMintFee(mintFee.amount)} ${mintFee.symbol}` })
      : `${formatMintFee(mintFee.amount)} ${mintFee.symbol}`,
    mintStorage ? t("mintStorage.forYear", { defaultValue: "{{amount}} tokens for 1 year", amount: mintStorage.tokens.toLocaleString() }) : null,
  ].filter(Boolean).join(" + ") || null;

  /** Says the price when the balance is too low for it. */
  const shortOfMintStorage = () => {
    if (!mintStorage || mintStorage.enough) return false;
    toastError(t("mintStorage.costs", { defaultValue: "Minting this costs {{amount}} tokens for 1 year of storage.", amount: mintStorage.tokens.toLocaleString() }));
    return true;
  };

  /**
   * Today's free posting allowance, and what is left of it.
   *
   * Read once when the composer mounts. A payment whose settle call was lost
   * in an earlier session is re-sent first — otherwise the creator would be
   * told they still owe for a post they have already paid for.
   */
  const [postQuota, setPostQuota] = useState<PostQuotaStatus | null>(null);
  // Post text cap scales with the badge tier; article summaries stay at 500.
  const DESCRIPTION_MAX = articleMode ? ARTICLE_SUMMARY_MAX : postTextLimit(postQuota);
  const mediaUploadLimitBytes = postQuota?.mediaBytesPerDay ?? BASE_MEDIA_UPLOAD_SIZE_BYTES;
  const imageLimitBytes = Math.min(MAX_IMAGE_UPLOAD_BYTES, postQuota?.mediaBytesPerDay
    ?? getPostImageBytesForBadge(authUser?.badgeBalance, authUser?.username, authUser?.badgeLock));
  const imageLimitMb = imageLimitBytes / 1_000_000;
  const mediaUploadLimitLabel = `${Number((mediaUploadLimitBytes / (1024 ** 3)).toFixed(1))} GB`;
  useEffect(() => {
    if (!authUser?.address) {
      setPostQuota(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { flushPendingSettlements } = await import("../services/post-quota-payment");
        await flushPendingSettlements();
      } catch {}
      const quota = await getPostQuota();
      if (!cancelled) setPostQuota(quota);
    })();
    return () => { cancelled = true; };
  }, [authUser?.address]);

  /**
   * A post is filed under a community by carrying its slug as a category —
   * the contract web writes and CommunityFeedRoute reads back. Only the
   * account's own communities count, so the slug list comes from membership.
   */
  useEffect(() => {
    setMemberships(null);
    if (!communityWallet) return;
    let cancelled = false;
    getUserCommunities(communityWallet)
      .then((rows) => {
        if (cancelled) return;
        setMemberships({
          wallet: communityWallet,
          communities: rows.map((r) => r.communities).filter((c): c is Community => !!c),
        });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [communityWallet]);

  // Bounty is DHB-denominated, so it does not survive a switch to Solana.
  // Clear it with the chain rather than letting the upload fail its pre-check
  // on a switch the user already made.
  useEffect(() => {
    if (!isSolanaChain(effectivePostChainId)) return;
    setMonetization.initialize((prev) =>
      prev.bountyEnabled
        ? { ...prev, bountyEnabled: false }
        : prev,
    );
  }, [effectivePostChainId, setMonetization]);

  const communitySlugs = useMemo(
    () => new Set(userCommunities.map((c) => c.slug)),
    [userCommunities],
  );
  const selectedCommunity = useMemo(
    () => userCommunities.find((c) => categories.includes(c.slug)),
    [userCommunities, categories],
  );
  /** Categories minus the community slug, which gets its own chip. */
  const plainCategories = useMemo(
    () => categories.filter((c) => !communitySlugs.has(c)),
    [categories, communitySlugs],
  );

  const handleSelectCommunity = useCallback(
    (community: Community) => {
      setCategories((prev) => {
        const rest = prev.filter((c) => !communitySlugs.has(c));
        // Slug first, so the category cap can never drop the community.
        return [community.slug, ...rest].slice(0, CATEGORIES_MAX);
      });
    },
    [communitySlugs, setCategories],
  );

  const handleClearCommunity = useCallback(() => {
    setCategories((prev) => prev.filter((c) => !communitySlugs.has(c)));
  }, [communitySlugs, setCategories]);

  const hasMedia = mediaMode !== "none";
  const hasVideoOrAudio = mediaMode === "video" || mediaMode === "audio";
  const comicLayout = comicMode && !isLiveMode && !isStageMode && !articleMode && !pickedVideo && !pickedAudio && pickedImages.length > 0
    ? ("comic" as const) : undefined;
  // Title input is forced for video/audio (they need a name on-chain) and for
  // live mode (the stream title); otherwise it follows the user's toggle.
  const showTitleInput = showTitle || hasVideoOrAudio || isLiveMode || isStageMode;
  const pollIsValid = pollEnabled && pollQuestion.trim().length > 0 && pollOptions.filter(o => o.trim()).length >= 2;
  // A file goes on a text or photo post of your own.
  const takesFile = !isQuoteMode && !isLiveMode && !isStageMode && !articleMode && !comicMode && !hasVideoOrAudio && !isAudioRecording;
  const fileOn = takesFile && !!postFile;
  // Never post the sound someone just switched off: wait for the silent copy.
  const canPost = !silencing && (isStageMode ? !!titleText.trim() : !isLiveMode && (bodyText.trim().length > 0 || hasMedia || pollIsValid || fileOn || articleMode) &&
    (!articleMode || (!!titleText.trim() && bodyText.length <= ARTICLE_SUMMARY_MAX && articleTextLength(articleBody) >= ARTICLE_BODY_MIN
      && articleImages(articleBody).length <= ARTICLE_IMAGE_MAX && articleUploads === 0 && !hasMedia)));
  const canGoLive = isLiveMode && titleText.trim().length > 0 && !!(liveThumbnailUri || coverUri);

  // The post options are rendered unconditionally, as web's PostAccessToggles is.
  // They used to appear only once there was content, which hid the mint switch —
  // the one option you most want to see before you start — behind typing.

  // The action bar hides a control the draft can't use rather than dimming it,
  // matching dehubweb's PostActionBar — which also keeps the row short enough to
  // breathe on a narrow phone.

  // The attach button covers photos and video and, as on web, never leaves the
  // row while it still has something to pick. Folding video into it and then
  // hiding it the moment a clip was attached left a video draft with no way to
  // swap the clip and live mode with no way to set a preview — the two states
  // where it is most obviously wanted. Only an audio draft has nothing for it
  // to do: a post carries audio or visual media, never both.
  const mediaDisabled =
    mediaMode === "audio" ||
    isAudioRecording ||
    (!isLiveMode && !pickedVideo && pickedImages.length >= imageLimit);
  const showMediaButton = !mediaDisabled;
  const videoPoster = coverUri || thumbnailUri;
  // "Preview": the post as the real feed card draws it, from what is on the phone.
  const previewItem = useMemo(() => {
    const body = bodyText.trim();
    const cover = videoPoster || undefined;
    return {
      postType: pickedVideo ? "video" : pickedImages.length ? "feed-images" : "feed-simple",
      name: titleText.trim(),
      description: body,
      ...(isQuoteMode ? { isQuotePost: true, quotedTokenId, quotedPost } : {}),
      imageUrls: pickedVideo ? [] : pickedImages.map((img) => img.uri),
      imageUrl: pickedVideo ? cover : pickedImages[0]?.uri,
      thumbnailUrl: pickedVideo ? cover : undefined,
      minter: authUser?.address,
      minterUser: authUser,
      createdAt: new Date().toISOString(),
      views: 0,
      postFile: fileOn && postFile ? { ...postFile, price: Number(postFile.price) || 0 } : undefined,
    } as any;
  }, [bodyText, titleText, pickedImages, pickedVideo, videoPoster, authUser, isQuoteMode, quotedTokenId, quotedPost, fileOn, postFile]);
  // Camera only ever starts a fresh capture, so it goes as soon as media exists.
  const showCameraButton = !isLiveMode && !hasMedia && !isAudioRecording;
  // audio button disabled when: any media is selected (but not during recording — that's the audio button's own mode)
  const audioDisabled = hasMedia || fileOn;
  // Live stays offered while the draft is still something a stream can carry:
  // web keeps it up with an image attached, because there the image is the
  // stream's cover. A video or an audio clip is a post, not a preview.
  const showLiveButton =
    isLiveMode || (!pickedVideo && !pickedAudio && !isAudioRecording);
  const showGifButton = !isLiveMode && !isStageMode && !articleMode && !comicMode && !pickedVideo && !pickedAudio && !isAudioRecording && pickedImages.length < imageLimit;
  // A poll can ride on any post: text, photos or a video (same as web).
  const showPollButton = !isLiveMode && !isStageMode && !articleMode && !comicMode;

  const player = useVideoPlayer(pickedVideo?.uri ?? null, (p) => {
    shareAudioWhenSilent(p);
    p.loop = true;
    p.muted = true;
    p.bufferOptions = FEED_BUFFER_OPTIONS;
  });

  useEffect(() => {
    if (pickedVideo) {
      player.muted = isMuted;
    }
  }, [isMuted, pickedVideo, player]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const data = await getCategoriesCached();
        if (mounted) setAllCategories(data);
      } catch (e) {
        console.warn("[UploadScreen] Failed to load categories", e);
      }
    })();
    return () => { mounted = false; };
  }, []);

  // Seed the composer with text handed over by another surface — currently the
  // stage scheduler's "Post about it". Deliberately not a fake Draft: a Draft
  // carries a full monetisation state and a restore id, and inventing those to
  // pass one line of text would put a phantom draft into the drafts flow.
  //
  // Only seeds an empty composer, so arriving here on top of half-written text
  // (or a restored draft, whose effect runs after this one) never overwrites it.
  useEffect(() => {
    if (!incomingInitialText) return;
    setBodyText.initialize((prev) => (prev ? prev : incomingInitialText));
  }, [incomingInitialText, setBodyText]);

  // Live from an arcade game: its name, its category and its cover are filled
  // in, so going live is one tap. A draft for this game keeps what was typed.
  const liveGameTitle = liveGame ? t('arcade.goLive.playing', { defaultValue: 'Playing {{game}}', game: liveGame.title }) : '';
  useEffect(() => {
    if (!liveGame) return;
    setTitleText.initialize((prev) => (prev ? prev : liveGameTitle));
    setCategories.initialize((prev) => (prev.length ? prev : GAME_LIVE_CATEGORIES));
    let cancelled = false;
    if (liveGame.coverUri) {
      setLiveThumbnailUri(liveGame.coverUri);
      return;
    }
    void gameCoverFile(liveGame.slug).then((uri) => {
      if (!cancelled && uri) setLiveThumbnailUri((prev) => prev ?? uri);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveGame?.slug, liveGame?.coverUri]);

  // Pictures handed over by another surface, e.g. a design finished in the
  // editor. Same rule as the text above: they only fill an empty composer.
  useEffect(() => {
    if (sharedPhotoId || !incomingImages?.length) return;
    setPickedImages((prev) =>
      prev.length
        ? prev
        : (incomingImages.map((img) => ({ ...img, type: "image", assetId: undefined })) as PickedAsset[]),
    );
  }, [incomingImages, sharedPhotoId]);

  // Started from a community: filed there, whatever topics an unfinished post left behind.
  const incomingCommunity = route.params?.community;
  const nothingWritten = useRef(true);
  nothingWritten.current = !bodyText.trim() && !titleText.trim() && !articleBody.trim() && mediaMode === "none";
  useEffect(() => {
    if (!incomingCommunity) return;
    setCategories((prev) => [incomingCommunity, ...prev.filter((c) => c !== incomingCommunity)].slice(0, CATEGORIES_MAX));
    // Closed with nothing written: the next post from elsewhere starts without the community.
    return () => {
      if (nothingWritten.current) setCategories((prev) => prev.filter((c) => c !== incomingCommunity));
    };
  }, [incomingCommunity, setCategories]);

  // "Post to list" on a saved list.
  const incomingList = route.params?.list;
  useEffect(() => {
    if (!incomingList) return;
    setVisibility("lists");
    setListAudience({ lists: [incomingList], except: [] });
  }, [incomingList]);

  useEffect(() => {
    if (!incomingDraft) return;
    restoredDraftIdRef.current = incomingDraft.id;
    if (incomingDraft.titleText != null) {
      setTitleText.initialize(incomingDraft.titleText.slice(0, TITLE_MAX));
      setBodyText.initialize(incomingDraft.bodyText);
      if (incomingDraft.titleText.trim().length > 0) setShowTitle.initialize(true);
    } else if (incomingDraft.videoUri) {
      // Legacy draft from before the title/description split: bodyText held
      // the video title and description held the body.
      setTitleText.initialize(incomingDraft.bodyText.slice(0, TITLE_MAX));
      setBodyText.initialize(incomingDraft.description);
    } else {
      setBodyText.initialize(incomingDraft.bodyText || incomingDraft.description);
    }
    if (incomingDraft.lyrics) setLyrics.initialize(incomingDraft.lyrics);
    if (incomingDraft.articleBody) {
      setArticleMode.initialize(true);
      setArticleBody.initialize(incomingDraft.articleBody);
      setShowTitle.initialize(true);
      const shareImageUri = incomingDraft.socialImageUri || incomingDraft.articleImageUri || null;
      setArticleImageUri(shareImageUri);
      setSocialImageUri(shareImageUri);
    }
    setCategories.initialize(incomingDraft.categories);
    if (incomingDraft.thumbnailUri) setThumbnailUri(incomingDraft.thumbnailUri);
    if (incomingDraft.coverUri) setCoverUri(incomingDraft.coverUri);
    // Web-created (and pre-monetization) drafts carry no monetization blob;
    // restoring undefined crashes the first monetization.ppvEnabled read.
    const saved = incomingDraft.monetization ?? emptyMonetization();
    setMonetization.initialize({ ...saved, shareGroups: draftShareGroups(saved) });
    if (incomingDraft.poll) {
      setPollEnabled.initialize(true);
      setPollQuestion.initialize(incomingDraft.poll.question ?? "");
      const options = (incomingDraft.poll.options ?? []).map((o) => o.text ?? "");
      setPollOptions.initialize(options.length >= 2 ? options : [...options, "", ""].slice(0, 2));
      setPollDurationHours.initialize(incomingDraft.poll.duration ?? 24);
      setPollIsMultiple.initialize(Boolean(incomingDraft.poll.isMultipleChoice));
    }
    // The App Store build never posts mature content, even from a draft made on the web.
    if (incomingDraft.isMature && MATURE_CONTENT_ENABLED) setIsMature(true);
    if (incomingDraft.isForKids) setIsForKids(true);
    if (incomingDraft.scheduledDate) {
      const when = new Date(incomingDraft.scheduledDate);
      // A schedule that has already passed is dropped: the post goes out now
      // rather than being refused for a time in the past.
      if (!Number.isNaN(when.getTime()) && when.getTime() > Date.now()) setScheduledDate(when);
    }
    if (incomingDraft.visibility) setVisibility(incomingDraft.visibility);
    setListAudience(draftListAudience(incomingDraft));
    if (incomingDraft.contentWarning !== undefined) setContentWarning(incomingDraft.contentWarning);
    if (incomingDraft.quotePolicy) setQuotePolicy(incomingDraft.quotePolicy);
    if (incomingDraft.replyPolicy) setReplyPolicy(incomingDraft.replyPolicy);
    if (incomingDraft.postFile) setPostFile.initialize(incomingDraft.postFile);
    if (incomingDraft.license) setLicense(parsePostLicense(incomingDraft.license));

    // Restore the prepared file type alongside each local URI.
    if (incomingDraft.imageUris.length > 0) {
      const assets = incomingDraft.imageUris.map((uri, i) => ({
        uri,
        width: 0,
        height: 0,
        assetId: undefined,
        mimeType: incomingDraft.imageMimeTypes?.[i],
        description: incomingDraft.imageAlts?.[i] ?? undefined,
      })) as any[];
      skipPhotoAutoEdit.current = true;
      setPickedImages(assets);
    }
    if (incomingDraft.audio) setPickedAudio(incomingDraft.audio);
    // Restore video
    if (incomingDraft.videoUri) {
      restoringVideo.current = incomingDraft;
      setPickedVideo({
        uri: incomingDraft.videoUri,
        duration: incomingDraft.videoDuration,
        width: incomingDraft.videoWidth ?? 0,
        height: incomingDraft.videoHeight ?? 0,
        assetId: undefined,
        description: incomingDraft.videoAlt ?? undefined,
      } as any);
    }
    // Deliberately NOT deleted here. Deleting at mount meant a crash or
    // force-quit between restore and post lost the draft everywhere, local
    // and remote. It is consumed when the composer actually produces
    // something from it — a queued post or a re-saved draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setArticleBody, setArticleMode, setBodyText, setCategories, setMonetization, setPollDurationHours, setPollEnabled, setPollIsMultiple, setPollOptions, setPollQuestion, setPostFile, setShowTitle, setTitleText]);

  const captureActiveDraft = useCallback(() => {
    const account = authUser?.walletAddress || authUser?.address;
    const receipt: Record<string, string> = {};
    const values = { bodyText, titleText, showTitle, articleMode, articleBody, lyrics, categories, monetization, pollEnabled, pollQuestion, pollOptions, pollDurationHours, pollIsMultiple, shopLinks, postFile };
    for (const [field, value] of Object.entries(values)) {
      const key = accountDraftKey(account, `${draftScope}:${field}`);
      const expected = JSON.stringify({ value });
      if (key && readDraft(key) === expected) receipt[key] = expected;
    }
    return receipt;
  }, [draftScope, authUser?.walletAddress, authUser?.address, bodyText, titleText, showTitle, articleMode, articleBody, lyrics, categories, monetization, pollEnabled, pollQuestion, pollOptions, pollDurationHours, pollIsMultiple, shopLinks, postFile]);

  const clearActiveDraft = useCallback(() => {
    setBodyText.complete(bodyText, bodyText);
    setTitleText.complete(titleText, titleText);
    setShowTitle.complete(showTitle, showTitle);
    setArticleMode.complete(articleMode, articleMode);
    setArticleBody.complete(articleBody, articleBody);
    setLyrics.complete(lyrics, lyrics);
    setCategories.complete(categories, categories);
    setMonetization.complete(monetization, monetization);
    setPostFile.complete(postFile, postFile);
    setPollEnabled.complete(pollEnabled, pollEnabled);
    setPollQuestion.complete(pollQuestion, pollQuestion);
    setPollOptions.complete(pollOptions, pollOptions);
    setPollDurationHours.complete(pollDurationHours, pollDurationHours);
    setPollIsMultiple.complete(pollIsMultiple, pollIsMultiple);
    setShopLinks.complete(shopLinks, shopLinks);
  }, [bodyText, titleText, showTitle, articleMode, articleBody, lyrics, setLyrics, categories, monetization, pollEnabled, pollQuestion, pollOptions, pollDurationHours, pollIsMultiple, shopLinks, postFile, setPostFile, setBodyText, setTitleText, setShowTitle, setArticleMode, setArticleBody, setCategories, setMonetization, setPollEnabled, setPollQuestion, setPollOptions, setPollDurationHours, setPollIsMultiple, setShopLinks]);

  /** Delete the restored draft once the composer has produced something from it. */
  const consumeRestoredDraft = useCallback(() => {
    clearActiveDraft();
    const id = restoredDraftIdRef.current;
    if (!id) return;
    restoredDraftIdRef.current = null;
    deleteDraft(id).catch(() => {});
  }, [deleteDraft, clearActiveDraft]);

  const addCategory = useCallback(
    (name: string) => {
      const n = normalizeCategoryName(name);
      if (!n) return;
      if (categories.find((c) => c.toLowerCase() === n.toLowerCase())) return;
      if (categories.length >= CATEGORIES_MAX) return;
      setCategories((prev) => [...prev, n]);
    },
    [categories, setCategories],
  );

  const removeCategory = useCallback((name: string) => {
    setCategories((prev) =>
      prev.filter((c) => c.toLowerCase() !== name.toLowerCase()),
    );
  }, [setCategories]);

  const [scheduledDate, setScheduledDate] = useState<Date | null>(null);

  const formHasContent = useMemo(
    () =>
      bodyText.trim().length > 0 ||
      titleText.trim().length > 0 ||
      categories.length > 0 ||
      pickedImages.length > 0 ||
      !!pickedVideo ||
      !!pickedAudio ||
      !!liveThumbnailUri ||
      // An empty live page has nothing to lose: only looking at it asked "Discard post?".
      (isLiveMode && !!scheduledDate) ||
      !!postFile ||
      pollEnabled,
    [bodyText, titleText, categories, pickedImages, pickedVideo, pickedAudio, liveThumbnailUri, isLiveMode, scheduledDate, postFile, pollEnabled],
  );

  // A post being written with more than three words is saved to Drafts on
  // close instead of asking; shorter content still gets the keep-or-discard
  // prompt, and so does everything once "Auto-save drafts" is off in Settings.
  // A live setup with anything in it always asks before closing.
  const { autoSaveDrafts } = useAppPrefs();
  const autoDraftOnClose = useMemo(() => {
    if (!autoSaveDrafts || isLiveMode || isStageMode) return false;
    const words = `${titleText} ${articleMode ? articleBody.replace(/<[^>]*>/g, " ") : bodyText}`
      .split(/\s+/).filter(Boolean).length;
    return words > AUTO_DRAFT_MIN_WORDS;
  }, [autoSaveDrafts, isLiveMode, isStageMode, titleText, articleMode, articleBody, bodyText]);
  const autoDraftRef = useRef<() => void>(() => {});

  /** Close handler – placed before useUploadPost; isUploading guard is in the X button's disabled prop */
  const handleClose = useCallback(() => {
    if (autoDraftOnClose) {
      autoDraftRef.current();
    } else if (formHasContent) {
      setShowDiscardModal(true);
    } else {
      nav.goBack();
    }
  }, [nav, formHasContent, autoDraftOnClose]);

  /**
   * Runs the body copy through the shared `enhance-text` edge function — the
   * same modes and style ids dehubweb's Enhance drawer uses, so both apps
   * produce the same rewrite for a given choice.
   */
  const handleEnhanceText = useCallback(
    async (mode: EnhanceMode, styleId?: string) => {
      const text = bodyText.trim();
      if (!text) {
        toastError(t("upload.enterTextFirst"));
        return;
      }
      if (isEnhancing) return;
      setIsEnhancing(true);
      try {
        const enhanced = await enhanceText(text, mode, styleId);
        if (mode === "expand") {
          // Expand rewrites the whole draft, so it can be taken back.
          const before = bodyText;
          setBodyText(enhanced.slice(0, DESCRIPTION_MAX));
          toastWithAction("success", t("upload.expand.done"), t("upload.expand.undo"), () => setBodyText(before));
          return;
        }
        setBodyText(enhanced.slice(0, DESCRIPTION_MAX));
        toastSuccess(mode === "style" ? t("upload.styleApplied") : t("upload.textUpdated"));
      } catch (e: any) {
        if (e?.code === "expand-unavailable") {
          toastInfo(t("upload.expand.soon"));
          return;
        }
        toastError(e?.message || t("upload.textFailed"));
      } finally {
        setIsEnhancing(false);
      }
    },
    [bodyText, isEnhancing, DESCRIPTION_MAX, setBodyText],
  );

  // AI menu > Suggest title & tags (video posts). Nothing goes into the post
  // until a suggestion is tapped.
  const [videoSuggestions, setVideoSuggestions] = useState<VideoSuggestions | null>(null);
  const [videoSuggestLoading, setVideoSuggestLoading] = useState(false);
  const suggestRun = useRef(0);
  useEffect(() => {
    suggestRun.current++;
    setVideoSuggestions(null);
    setVideoSuggestLoading(false);
  }, [pickedVideo?.uri]);
  const handleSuggestVideo = useCallback(async () => {
    if (!pickedVideo) return;
    const id = ++suggestRun.current;
    setVideoSuggestLoading(true);
    try {
      const dur = (pickedVideo.duration ?? 0) / 1000;
      const times = dur >= 1 ? suggestFrameTimes(dur, videoTrim?.start, videoTrim?.end) : [0];
      const shots = await grabFrames(pickedVideo.uri, times, Math.max(dur, 1), 0.7);
      const kept = times.map((at, i) => ({ at, uri: shots[i] })).filter((x): x is { at: number; uri: string } => !!x.uri);
      const frames = await frameDataUrls(kept.map((x) => x.uri));
      const frameTimes = frames.length === kept.length ? kept.map((x) => x.at) : undefined;
      const draft = [titleText.trim(), bodyText.trim()].filter(Boolean).join("\n\n");
      const result = await suggestVideoMeta(draft, frames, (i18next.language || "en").split("-")[0], undefined, frameTimes);
      if (id === suggestRun.current) setVideoSuggestions(result);
    } catch {
      if (id === suggestRun.current) toastError(t("upload.suggest.failed"));
    } finally {
      if (id === suggestRun.current) setVideoSuggestLoading(false);
    }
  }, [pickedVideo, videoTrim, titleText, bodyText]);

  const handleTranslateDraft = useCallback(
    async (lang: string) => {
      const text = bodyText.trim();
      if (!text) {
        toastError(t("upload.enterTextFirst"));
        return;
      }
      if (isEnhancing) return;
      if (!(await ensureAiConsent())) return;
      rememberTranslateLang(lang);
      setIsEnhancing(true);
      try {
        const result = await translateDraft(text, lang);
        if (result.same) {
          toastInfo(t("upload.alreadyIn", { language: translateLanguageName(lang) ?? lang }));
          return;
        }
        const next = result.text.slice(0, DESCRIPTION_MAX);
        // Undo goes back to the first words, however many times it is translated.
        setDraftTranslation((prev) => ({
          original: prev && prev.translated === bodyText ? prev.original : bodyText,
          translated: next,
          from: prev && prev.translated === bodyText ? prev.from : result.from,
        }));
        setBodyText(next);
      } catch {
        toastError(t("upload.translationFailed"));
      } finally {
        setIsEnhancing(false);
      }
    },
    [bodyText, isEnhancing, DESCRIPTION_MAX, setBodyText, t],
  );

  const translatedDraft = draftTranslation && draftTranslation.translated === bodyText ? draftTranslation : null;
  const translatedFromName = translateLanguageName(translatedDraft?.from);

  /** "Generate Content" — hands off to the assistant, as web does. */
  const handleGenerateContent = useCallback(() => {
    nav.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ name: ScreenNames.Root, params: { screen: ScreenNames.AIChat } }],
      }),
    );
  }, [nav]);

  /** The field the reader was last typing in, so an emoji goes there. */
  const emojiFieldRef = useRef<"title" | "body">("body");
  const titleSelectionRef = useRef({ start: 0, end: 0 });
  /** Emoji land at the caret, not appended, matching web's insertEmoji. */
  const handleInsertEmoji = useCallback((emoji: string) => {
    if (emojiFieldRef.current === "title") {
      setTitleText((prev) => {
        const { start, end } = titleSelectionRef.current;
        const safeStart = Math.min(Math.max(start, 0), prev.length);
        const safeEnd = Math.min(Math.max(end, safeStart), prev.length);
        const next = prev.slice(0, safeStart) + emoji + prev.slice(safeEnd);
        if (next.length > TITLE_MAX) return prev;
        const caret = safeStart + emoji.length;
        titleSelectionRef.current = { start: caret, end: caret };
        return next;
      });
      return;
    }
    setBodyText((prev) => {
      const { start, end } = bodySelectionRef.current;
      const safeStart = Math.min(Math.max(start, 0), prev.length);
      const safeEnd = Math.min(Math.max(end, safeStart), prev.length);
      const next = prev.slice(0, safeStart) + emoji + prev.slice(safeEnd);
      if (next.length > DESCRIPTION_MAX) return prev;
      const caret = safeStart + emoji.length;
      bodySelectionRef.current = { start: caret, end: caret };
      return next;
    });
  }, [DESCRIPTION_MAX, setBodyText, setTitleText]);

  const handleBodyChange = useCallback((text: string) => {
    if (text.length > DESCRIPTION_MAX) return;
    // The mention hook is the one that owns `setText` while typing — it rewrites
    // the text to delete a whole mention on backspace. The ticker picker only
    // reads, so it goes second and sees what was accepted.
    bodyMentions.handleChangeText(text);
    bodyAssets.handleChangeText(text);
  }, [bodyMentions, bodyAssets, DESCRIPTION_MAX]);

  const {
    validate,
    preUploadCheck,
    enqueueJob,
    enqueueJobs,
  } = useUploadPost();

  const {
    validate: validateLive,
    buildConfirmText: buildLiveConfirmText,
    upload: uploadLive,
    uploadStage: liveUploadStage,
    isUploading: isLiveUploading,
  } = useUploadLive();

  const { attachedSound, selectSound, clearSound } = usePostSound();
  const [allowLyricSongs, setAllowLyricSongs] = useState(false);
  const canOfferLyrics = !isQuoteMode && !isLiveMode && !isStageMode && !articleMode && !pollEnabled
    && !pickedAudio && !pickedVideo && !pickedImages.length && !attachedSound && !contentWarning
    && !isMature && !authUser?.isPrivate && visibility === "public" && quotePolicy === "public"
    && !monetization.subscribersEnabled && !monetization.tokenGatedEnabled && !monetization.ppvEnabled;
  useEffect(() => {
    if (!canOfferLyrics) setAllowLyricSongs(false);
  }, [canOfferLyrics]);
  // Opened from a post's song chip: start with that song attached.
  const incomingSound = route.params?.sound as AttachedSound | undefined;
  useEffect(() => {
    if (incomingSound?.url) selectSound(incomingSound);
  }, [incomingSound, selectSound]);
  const { openModal: openStages, createSpace, scheduleSpace } = useStages();
  const [showSoundPicker, setShowSoundPicker] = useState(false);
  const [showScheduleSheet, setShowScheduleSheet] = useState(false);
  /** "One post each": minutes between the photos' posts, or null for one post with them all. */
  const [dripGap, setDripGap] = useState<number | null>(null);
  // Photos that could each become their own post (not a comic, quote, Live or article).
  const dripCount = !effectiveShouldMint && !fileOn && !monetization.bountyEnabled && !comicLayout && !isLiveMode && !isStageMode && !articleMode && !isQuoteMode && !pickedVideo && !pickedAudio ? pickedImages.length : 0;
  const dripActive = !!dripGap && dripCount > 1;
  // The saved "Space my posts" gap, for the chip and the landing.
  const spacing = usePostSpacing(!isLiveMode && !isStageMode);
  const composerSchedule = isLiveMode ? (liveSettings.scheduleEnabled ? liveSettings.scheduledDate : null) : scheduledDate;
  const scheduleTitle = isStageMode ? t("stages.scheduleStage") : isLiveMode ? t("upload.scheduleLivestream") : t("upload.schedulePostTitle");
  const [crossPostOpen, setCrossPostOpen] = useState(false);
  // Multi-post set up opens over the composer, so the post is never left.
  const [crossPostSetupOpen, setCrossPostSetupOpen] = useState(false);

  const soundtrackEnabled =
    !isLiveMode && !isQuoteMode && (mediaMode === "video" || mediaMode === "images");

  // The Music button carries the audio-post options (upload/record) and the
  // soundtrack search, so it stays as long as either group has something to
  // offer.
  const showAudioButton =
    !isLiveMode && (!audioDisabled || soundtrackEnabled);

  // Regular and quote uploads are now background-queued (not blocking).
  // Only live mode blocks the screen.
  const activeIsUploading = isLiveMode ? isLiveUploading : false;
  const activeUploadStage = isLiveMode ? liveUploadStage : "idle" as UploadStage;

  /**
   * One Post at a time.
   *
   * Tapping Post does not queue the upload there and then — it first looks up
   * the Solana wallet, checks the mint fee and prices the post against today's
   * free allowance, every one of them a network round trip, and only enqueues
   * and leaves the screen afterwards. Because a queued upload is what makes
   * `activeIsUploading` true, and nothing is queued yet, the button stayed
   * enabled and showed no spinner for the whole of that wait. On a slow
   * connection it looks dead, so it gets tapped again — and each extra tap
   * made its own upload job, carrying its own idempotency key, and therefore
   * its own post. Four of one creator's posts went out twice this way in a
   * fortnight, the pairs 7 seconds apart.
   *
   * The ref is what actually holds the door: two taps inside one frame both
   * read the same stale state, so the second has to be turned away before
   * React has re-rendered anything. The state exists only to spin the button.
   */
  const submittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const releaseSubmit = useCallback(() => {
    submittingRef.current = false;
    setIsSubmitting(false);
  }, []);
  // What the Post button reflects: a live upload blocking the screen, or a
  // regular post on its way to the queue.
  const postInFlight = activeIsUploading || isSubmitting;

  useSwipeBackAction(handleClose, !postInFlight);

  // Pulling the top bar down closes the composer the same way the X does, so
  // drafts and the discard prompt still apply. The native sheet swipe alone
  // lost to the scroll view and text field underneath it.
  const closeLatest = useRef(handleClose);
  closeLatest.current = handleClose;
  const dismissPan = useMemo(() => Gesture.Pan()
    .enabled(!postInFlight && !COMPOSER_SHEET)
    .activeOffsetY(8)
    .failOffsetX([-20, 20])
    .runOnJS(true)
    .onEnd((e) => {
      if (e.translationY > 60 || e.velocityY > 700) {
        Keyboard.dismiss();
        closeLatest.current();
      }
    }), [postInFlight]);

  // Android: the whole composer is a sheet that follows the finger. A clear
  // pull down from anywhere in its top part (not only the handle) drags it;
  // let go past half way and it closes the same way the X does, otherwise it
  // springs back.
  const willPromptRef = useRef<() => boolean>(() => false);
  willPromptRef.current = () => !autoDraftOnClose && formHasContent;
  const sheet = useComposerSheet({
    navigation: nav,
    enabled: !postInFlight,
    onDismiss: useCallback(() => closeLatest.current(), []),
    willPrompt: useCallback(() => willPromptRef.current(), []),
    onDragStart: useCallback(() => {
      const up = Keyboard.isVisible();
      if (up) closeKeyboard();
      return up;
    }, [closeKeyboard]),
    onSettleOpen: useCallback(() => {
      if (!isLiveMode) bodyInputRef.current?.focus();
    }, [isLiveMode]),
  });
  photoDragHold.current = sheet.holdDrag;

  // Intercept Android back button (uses activeIsUploading, i.e. live mode only)
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      // Another page is on top (the uploads list): Back is that page's.
      if (!nav.isFocused()) return false;
      // The little music menu is the top thing: Back puts it away first.
      if (showAudioMenu) {
        setShowAudioMenu(false);
        return true;
      }
      // Leaving would drop the live upload; say why back did nothing instead
      // of swallowing the press silently.
      if (activeIsUploading) {
        toastInfo(t("upload.uploadInProgressStay"));
        return true;
      }
      if (autoDraftOnClose) {
        autoDraftRef.current();
        return true;
      }
      if (formHasContent) {
        setShowDiscardModal(true);
        return true;
      }
      return false; // let default back happen
    });
    return () => sub.remove();
  }, [formHasContent, activeIsUploading, autoDraftOnClose, showAudioMenu]);

  const [showConfirm, setShowConfirm] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  const getPayload = useCallback((): UploadPayload => {
    // Field mapping mirrors web's usePostForm: the main input is always the
    // description; `bodyText` (the backend's `name`) comes from the title
    // field. Video/audio posts without an explicit title fall back to using
    // the description text as the title, exactly as web does.
    const isVideoOrAudio = !!pickedVideo || !!pickedAudio;
    const soundTag = attachedSound ? buildSoundtrackTag(attachedSound) : "";
    let name = "";
    let desc = bodyText;
    if (isVideoOrAudio) {
      if (titleText.trim()) {
        name = titleText.trim();
      } else {
        // No title typed: the front of the text becomes the title and the rest
        // carries on into the description rather than being dropped.
        const borrowed = splitTitleFromText(bodyText, TITLE_MAX);
        name = borrowed.title;
        desc = borrowed.description;
      }
    } else if ((showTitle || articleMode) && titleText.trim()) {
      name = titleText.trim();
    }
    const descWithSound = soundTag ? `${soundTag}\n${desc}`.trim() : desc;
    return {
      bodyText: name,
      quotedTokenId: isQuoteMode ? Number(quotedTokenId) : undefined,
      lyricSong: isQuoteMode && !!route.params?.lyricSong && !!incomingAudio && incomingAudio.uri === pickedAudio?.uri
        && quotedPost?.streamInfo?.allowLyricSongs === true,
      description: descWithSound,
      allowLyricSongs: canOfferLyrics && allowLyricSongs,
      articleBody: articleMode ? articleBody.trim() : undefined,
      lyrics: !isLiveMode && (pickedAudio || (pickedVideo && isMusicPost(titleText, bodyText, categories))) ? lyrics.trim() || undefined : undefined,
      articleImageUri: articleMode ? (socialImageUri || articleImageUri) : null,
      socialImageUri: articleMode ? (socialImageUri || articleImageUri) : null,
      categories,
      pickedImages,
      pickedVideo: pickedVideo && postVideoUri && postVideoUri !== pickedVideo.uri
        ? { ...pickedVideo, uri: postVideoUri, fileName: getFileName(postVideoUri, "video.mp4"), mimeType: "video/mp4", fileSize: undefined }
        : pickedVideo,
      extraVideos: pickedVideo && !isQuoteMode && !isLiveMode ? extraVideos : undefined,
      videoTrim,
      videoEdits: videoEditsPayload(videoEdits),
      videoOverlayUri: videoEdits?.overlayUri ?? null,
      coverTest: pickedVideo && !isQuoteMode && !isLiveMode ? coverTestOf(coverTest, name) : undefined,
      destruct: videoDestruct,
      pickedAudio,
      thumbnailUri: pickedAudio && !pickedVideo ? audioPoster : thumbnailUri,
      coverUri,
      monetization: isQuoteMode ? emptyMonetization() : monetization,
      attachedSound: attachedSound || undefined,
      pollData: !articleMode && pollIsValid ? {
        question: pollQuestion.trim(),
        options: pollOptions.filter(o => o.trim()).map(o => o.trim()),
        durationHours: pollDurationHours,
        expiresAt: new Date(Math.max(Date.now(), scheduledDate?.getTime() ?? 0) + pollDurationHours * 3600 * 1000).toISOString(),
        isMultipleChoice: pollIsMultiple,
      } : undefined,
      scheduledAt: scheduledDate ?? undefined,
      postChainId: effectivePostChainId,
      solanaAddress: solanaAddress ?? undefined,
      shouldMint: isQuoteMode ? false : shouldMint,
      contentRating: isMature ? ("mature" as const) : undefined,
      // Only ever sent as true — absent is what "not kids content" means, so a
      // false would store a second representation of the same state.
      forKids: isForKids ? true : undefined,
      shopLinks: !isQuoteMode && shopLinks.length ? shopLinks : undefined,
      shopListingIds: isQuoteMode ? [] : shopListingIds,
      // Never for a followers-only or direct post: another network would
      // publish it to everyone there.
      crossPostAccountIds: crossPostCount ? crossPostDestinations : [],
      mediaDescriptions: mediaDescriptionsOf(pickedVideo, pickedImages),
      postFile: fileOn ? postFile : undefined,
      layout: comicLayout,
      mediaCaptions: comicLayout && pickedImages.some(img => img.caption?.trim()) ? pickedImages.map(img => img.caption?.trim() || "") : undefined,
      comicBorder: comicLayout ? comicBorder ?? undefined : undefined,
      spoilerText: contentWarning?.trim() || undefined,
      hideAssetCards: hideAssetCards || undefined,
      hiddenLinkPreviews: closedLinksIn(hiddenLinkPreviews, bodyText),
      quotePolicy: quotePolicy !== "public" ? quotePolicy : undefined,
      replyPolicy: replyPolicy !== "public" ? replyPolicy : undefined,
      // A live has nothing lasting to license.
      license: license !== "all-rights-reserved" && !isLiveMode ? license : undefined,
      // A livestream is always public.
      visibility: visibility !== "public" && !isLiveMode ? visibility : undefined,
      audience: visibility === "lists" && !isLiveMode ? listReach(listAudience, savedLists, authUser?.address) : undefined,
    };
  }, [isQuoteMode, quotedTokenId, quotedPost, route.params?.lyricSong, incomingAudio, allowLyricSongs, canOfferLyrics, lyrics, bodyText, titleText, showTitle, articleMode, articleBody, articleImageUri, socialImageUri, categories, pickedImages, pickedVideo, extraVideos, postVideoUri, videoTrim, videoEdits, coverTest, videoDestruct, pickedAudio, audioPoster, thumbnailUri, coverUri, monetization, attachedSound, pollIsValid, pollQuestion, pollOptions, pollDurationHours, pollIsMultiple, scheduledDate, effectivePostChainId, solanaAddress, shouldMint, isMature, isForKids, shopLinks, shopListingIds, contentWarning, hideAssetCards, hiddenLinkPreviews, quotePolicy, replyPolicy, license, visibility, listAudience, savedLists, authUser?.address, crossPostCount, crossPostDestinations, isLiveMode, comicLayout, comicBorder, fileOn, postFile]);

  const handleTogglePoll = useCallback(() => {
    if (pollEnabled) {
      setPollQuestion.complete(pollQuestion, "");
      setPollOptions(["", ""]);
      setPollDurationHours(24);
      setPollIsMultiple(false);
    }
    setPollEnabled((prev) => !prev);
  }, [pollEnabled, setPollDurationHours, setPollEnabled, setPollIsMultiple, setPollOptions, setPollQuestion, pollQuestion]);

  const handleToggleLiveMode = useCallback(() => {
    Keyboard.dismiss();
    setIsLiveMode((prev) => {
      const next = !prev;
      if (next) {
        // Entering live mode: clear media
        setPickedVideo(null);
        setPickedImages([]);
        setContentWarning(null);
        setQuotePolicy("public");
        setReplyPolicy("public");
        setLicense(null);
        setVisibility(null);
        setListAudience(NO_LISTS);
        setPickedAudio(null);
        setThumbnailUri(null);
        setCoverUri(null);
        clearSound();
      } else {
        // Leaving live mode: clear live-specific state
        setShowLiveSettings(false);
        setLiveThumbnailUri(null);
        setLiveSettings(INITIAL_LIVE_SETTINGS);
      }
      return next;
    });
  }, []);

  const handlePickLiveThumbnail = useCallback(async () => {
    try {
      await runWithPermissions(["photos"], async () => {
        const picked = await openCroppedImagePicker({
          width: 640,
          height: 360,
          quality: 0.9,
          forceJpg: true,
        });
        if (picked) {
          setLiveThumbnailUri(picked);
        }
      });
    } catch (err) {
      console.error("[UploadScreen] live thumbnail pick error:", err);
    }
  }, []);

  const getLivePayload = useCallback((): LiveUploadPayload => ({
    quotedTokenId: isQuoteMode ? Number(quotedTokenId) : undefined,
    title: titleText,
    game: liveGame,
    description: bodyText,
    categories,
    thumbnailUri: liveThumbnailUri,
    coverUri: null,
    settings: liveSettings,
    // The same access switches a normal post carries — the composer shows one
    // list of options and live is no longer the exception in it.
    monetization: isQuoteMode ? emptyMonetization() : monetization,
    shouldMint: effectiveShouldMint,
    storageTokens: effectiveShouldMint ? mintStorage?.tokens : undefined,
    isMature,
    // On the mint, so the Shop button has something behind it for the people
    // who arrive in the first seconds of the stream. The listings attach once
    // the mint hands back a tokenId — see useUploadLive.
    shopLinks: !isQuoteMode && shopLinks.length ? shopLinks : undefined,
    shopListingIds: isQuoteMode ? [] : shopListingIds,
    postChainId: effectivePostChainId,
  }), [
    isQuoteMode, quotedTokenId, titleText, bodyText, categories, liveThumbnailUri, liveSettings, liveGame,
    monetization, effectiveShouldMint, mintStorage, isMature, shopLinks, shopListingIds, effectivePostChainId,
  ]);

  // Runs on every tap: the checks below say what is missing (a title, a
  // cover picture). The button used to grey out without a word, which read
  // as Go Live not working at all (Requests board).
  const handleGoLive = useCallback(() => {
    if (!isLiveMode || activeIsUploading) return;
    const payload = getLivePayload();

    const validation = validateLive(payload);
    if (!validation.valid) {
      toastError(validation.error ?? t("upload.fillRequired"));
      return;
    }

    if (shortOfMintStorage()) return;

    const text = buildLiveConfirmText(payload);
    setConfirmText(text);
    setShowConfirm(true);
  }, [isLiveMode, activeIsUploading, getLivePayload, validateLive, buildLiveConfirmText, mintStorage]);

  const handleConfirmGoLive = useCallback(async () => {
    const payload = getLivePayload();
    await uploadLive(payload);
  }, [getLivePayload, uploadLive]);

  const handleLiveSettingsChange = useCallback((next: LiveSettingsState) => {
    setLiveSettings(next);
  }, []);

  const toggleLiveSettings = useCallback(() => {
    setShowLiveSettings((prev) => !prev);
  }, []);

  // Back down to the tab navigator already underneath rather than resetting
  // the stack: a reset mounts a new Root, so every feed, the shorts row and
  // their images were rebuilt from scratch behind the closing sheet.
  //
  // The Home feed is where a new post lands (libs/postLanding). The morph
  // landing is the composer itself shrinking into the post, so the screen
  // goes without its own slide and the landing overlay carries on from it.
  const navigateHome = useCallback((landing?: PostLandingStyle) => {
    // The keyboard goes with the composer. Left up, it stayed open over Home
    // with the screen still slid up for it: a black band under the nav bar
    // and the new post's card pushed up out of sight.
    closeKeyboard();
    if (landing === "morph") {
      nav.setOptions({ animation: "none" });
      sheet.leaveWithoutSlide();
    }
    nav.popTo(ScreenNames.Root, { screen: ScreenNames.Home, params: landing ? { feedTab: "all" } : undefined });
    // Nothing on Home should hold the keyboard after a post. Android passes
    // focus on to another field when the composer's lets go, so check again
    // once the composer has gone and close whatever picked it up.
    for (const ms of [60, 300]) {
      setTimeout(() => {
        const focused = TextInput.State.currentlyFocusedInput();
        if (focused) focused.blur();
        Keyboard.dismiss();
      }, ms);
    }
  }, [nav, closeKeyboard, sheet.leaveWithoutSlide]);

  const submitPost = useCallback(async () => {
    let payload = getPayload();

    // A post for mentioned people only needs somebody mentioned. The server
    // refuses one without (VISIBILITY_NEEDS_MENTION); say so before uploading.
    if (payload.visibility === "direct" && !/@[a-zA-Z0-9_]{1,30}\b/.test(payload.description || "")) {
      toastError(t("postVisibility.needsMention"));
      return false;
    }
    if (payload.visibility === "lists" && !payload.audience?.length) {
      toastError(t("postVisibility.needsPeople"));
      return false;
    }

    if (payload.shouldMint !== false && isSolanaChain(payload.postChainId)) {
      const addr = payload.solanaAddress ?? (await getSolanaAddress().catch(() => null));
      if (!addr) {
        toastError(t("upload.solanaUnavailable"));
        return false;
      }
      payload = { ...payload, solanaAddress: addr };
      if (!solanaAddress) setSolanaAddress(addr);
    }

    /**
     * Can this account pay for the mint?
     *
     * Checked here, before the job is queued, because it is the last moment at
     * which coming up short is harmless. Once /user_mint has run the post
     * exists expecting to be minted, and a mint that then fails leaves it to
     * be swept to 'failed' three minutes later — so a missing fee would cost
     * the creator the post rather than just the mint.
     */
    if (effectiveShouldMint && !isSolanaChain(payload.postChainId) && mintStorage) {
      if (shortOfMintStorage()) return false;
      payload = { ...payload, storageTokens: mintStorage.tokens };
    }

    if (payload.shouldMint && !isSolanaChain(payload.postChainId) && mintTakesCoins(mintFee)) {
      const short = await isShortOfMintFee(mintFee, mintChainId).catch(() => false);
      if (short) {
        payload = { ...payload, shouldMint: false };
        toastSuccess(
          t("upload.postingWithoutMint", { amount: formatMintFee(mintFee.amount), symbol: mintFee.symbol }),
        );
      }
    }

    /**
     * Does this post fit in today's free allowance, and if not, can it be
     * paid for?
     *
     * Asked before the job is queued. The server checks the same thing again
     * and is the authority — this exists so that being short of DHB costs a
     * moment rather than a whole upload over mobile data, and so the message
     * says what is actually wrong instead of the queue going red on a 402.
     *
     * A quote that could not be fetched lets the post through. Losing a post
     * to a failed price check would be the worse bug.
     */
    // Same mapping enqueueJob uses — the allowance has to be priced against
    // the postType the server will actually be sent.
    const quotaPostType = payload.pickedVideo
      ? "video"
      : payload.pickedAudio
        ? "feed-audio"
        : payload.pickedImages.length > 0
          ? "feed-images"
          : "feed-simple";

    const quotaCost = await quotePostCharge(
      quotaPostType,
      await measureUploadBytes(payload),
    ).catch(() => null);

    if (quotaCost?.chargeable && quotaCost.amountDhb > 0) {
      // The App Store build cannot sell the extra slot for tokens (guideline
      // 3.1.1), so past the free allowance it simply waits for tomorrow.
      if (!DIGITAL_PURCHASES_ENABLED) {
        toastError(
          t("storefront.unavailable"),
          t("upload.allowanceUsed"),
        );
        return false;
      }
      const { readDhbBalance } = await import("../services/post-quota-payment");
      const held = await readDhbBalance();
      const owed = quotaCost.amountDhb + (postQuota?.outstandingDhb ?? 0);
      const openBuyDehub = () => nav.navigate(ScreenNames.Dpay, { initialTab: "buy" });
      if (held < owed) {
        toastWithAction(_copy("copy.06271baf4953", { defaultValue: "info" }), t("upload.tierVisibility"), t("upload.buyTokens"), openBuyDehub, {
          actionIcon: require("../assets/web-icons/dehub-coin.png"),
          description: t("upload.quotaShortfall", {
            cost: owed.toLocaleString(),
            held: Math.floor(held).toLocaleString(),
          }),
          duration: 10_000,
        });
        return false;
      }
      toastWithAction(_copy("copy.06271baf4953", { defaultValue: "info" }), t("upload.tierVisibility"), t("upload.buyTokens"), openBuyDehub, {
        actionIcon: require("../assets/web-icons/dehub-coin.png"),
        duration: 10_000,
      });
    }

    /**
     * "One post each" (Requests 86e8907b): every photo becomes its own post,
     * one every `dripGap` minutes from the time picked (or now). Each is its
     * own job, so each retries on its own and none can post twice.
     */
    if (dripActive && dripGap) {
      const photos = payload.pickedImages;
      const times = dripTimes(payload.scheduledAt ?? new Date(), photos.length, dripGap);
      const receipt = captureActiveDraft();
      const jobs = photos.map((photo, i) => {
        const at = times[i];
        return {
          ...payload,
          pickedImages: [photo],
          mediaDescriptions: payload.mediaDescriptions?.[i] ? [payload.mediaDescriptions[i]] : undefined,
          layout: undefined,
          mediaCaptions: undefined,
          comicBorder: undefined,
          shouldMint: false,
          monetization: { ...payload.monetization, shareGroups: undefined },
          pollData: i === 0 ? payload.pollData : undefined,
          scheduledAt: isLater(at) ? at : undefined,
          spacing: "skip" as const,
          draftReceipt: i === 0 ? receipt : undefined,
          sourceDraftId: i === 0 ? restoredDraftIdRef.current ?? undefined : undefined,
        };
      });
      if (!enqueueJobs(jobs)) return false;
      toastSuccess(t("postSpacing.dripDone", { defaultValue: "{{count}} posts planned. Last one {{when}}", count: photos.length, when: times[times.length - 1].toLocaleString() }));
      setTimeout(() => {
        navigateHome(undefined);
        releaseSubmit();
      }, 120);
      return true;
    }

    const ok = enqueueJob({ ...payload, playlistId: playlistUpload?.id, spacing: undefined, draftReceipt: captureActiveDraft(), sourceDraftId: restoredDraftIdRef.current ?? undefined });
    if (!ok) return false;
    if (playlistUpload) {
      // Review each file in a fresh composer, preserving individual upload and quota checks.
      const [audio, ...remaining] = playlistUpload.remaining;
      if (audio) nav.replace(ScreenNames.Upload, { audio, playlistUpload: { ...playlistUpload, remaining } });
      else nav.goBack();
      return true;
    }
    // A scheduled post has nothing to show yet, so it does not land.
    const queuedJob = uploadState.jobs[uploadState.jobs.length - 1];
    // A spaced post waits too, so it has nothing to show yet either.
    const landing = queuedJob && !payload.scheduledAt && !spacing.data?.gapMinutes ? postLandingActions.begin(queuedJob.id) : undefined;
    // The guard is released here rather than the moment the job is queued: the
    // form is still filled in and the screen is still up for these 120ms, so a
    // tap landing in the gap would post the same thing a second time.
    setTimeout(() => {
      navigateHome(landing);
      releaseSubmit();
    }, 120);
    return true;
  }, [playlistUpload, captureActiveDraft, getPayload, enqueueJob, enqueueJobs, navigateHome, releaseSubmit, solanaAddress, effectiveShouldMint, mintStorage, mintFee, mintChainId, consumeRestoredDraft, postQuota, nav, _copy, dripActive, dripGap, spacing.data?.gapMinutes]);

  const handleRemoveQuoteEmbed = useCallback(() => {
    setIsQuoteMode(false);
    setQuotedTokenId(undefined);
    setQuotedPost(undefined);
  }, []);

  /**
   * Post button. Regular and quote posts go straight into the upload queue —
   * validation failures still surface as toasts, but nothing gates a valid
   * post behind an "are you sure". The queue reports progress from here, and
   * a post can be edited or deleted afterwards, so there was nothing the
   * confirmation could usefully warn about. Live mode is the exception: it
   * blocks on a mint and keeps its confirm step (see handleGoLive).
   */
  const handlePost = useCallback(async () => {
    // `submittingRef`, not `isSubmitting`: a second tap in the same frame reads
    // the state this one has not caused a render for yet. See the ref's doc.
    if (activeIsUploading || submittingRef.current) return;
    if (playlistUpload && (!pickedAudio || pickedVideo || pickedImages.length || isLiveMode || isStageMode || articleMode ||
        visibility !== "public" || playlistUpload.owner.toLowerCase() !== (authUser?.walletAddress || authUser?.address)?.toLowerCase())) {
      toastError(t("bookmarks.playlist.audioRequired", { defaultValue: "Choose a public audio post for this playlist." }));
      return;
    }
    if (!isStageMode && !postingChainReady) {
      // Go Live is always tappable now; say why it is waiting.
      if (isLiveMode) toastInfo(_copy("copy.72381872350b", { defaultValue: "Switching network…" }));
      return;
    }
    haptic.press();
    // Close the keyboard now, while the text field still holds focus. On
    // Android the field can lose focus during the post before navigateHome
    // runs, and once nothing is focused blur() and Keyboard.dismiss() have
    // nothing to act on, so the keys stayed up over Home.
    closeKeyboard();
    if (isStageMode) {
      if (!titleText.trim()) { toastError(t("governance.titleRequired")); return; }
      if (scheduledDate && (!Number.isFinite(scheduledDate.getTime()) || scheduledDate.getTime() <= Date.now())) {
        toastError(t("stages.pickFutureTime"));
        return;
      }
      submittingRef.current = true;
      setIsSubmitting(true);
      try {
        let coverImageUrl: string | null = null;
        const cover = liveThumbnailUri || pickedImages[0]?.uri || thumbnailUri;
        if (cover) {
          try {
            const ext = fileExtension({ uri: cover }, "jpg");
            coverImageUrl = await uploadLocalFileToBucket({ bucket: "community-media", path: `stages/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`, uri: cover, contentType: contentTypeForExtension(ext, "image/jpeg") });
          } catch {
            toastError(t("stages.coverUploadFailed"));
          }
        }
        const space = scheduledDate
          ? await scheduleSpace({ title: titleText.trim().slice(0, 100), description: bodyText.trim() || undefined, scheduledAt: scheduledDate.toISOString(), coverImageUrl })
          : await createSpace(titleText.trim().slice(0, 100), bodyText.trim() || undefined, coverImageUrl);
        if (!space) { toastError(t(scheduledDate ? "stages.scheduleFailed" : "stages.startFailed")); return; }
        setTitleText.complete(titleText, "");
        setBodyText.complete(bodyText, "");
        setScheduledDate(null);
        setIsStageMode(false);
        setLiveThumbnailUri(null);
        setPickedImages([]);
        setContentWarning(null);
        setQuotePolicy("public");
        setReplyPolicy("public");
        setLicense(null);
        setVisibility(null);
        setListAudience(NO_LISTS);
        setPickedVideo(null);
        setThumbnailUri(null);
        consumeRestoredDraft();
        if (scheduledDate) {
          toastSuccess(t("stages.stageScheduled"));
          nav.navigate(ScreenNames.Stages);
        } else {
          openStages("live");
        }
      } finally { releaseSubmit(); }
      return;
    }
    if (isLiveMode) {
      // Live keeps its confirm step, and blocks the screen through the mint —
      // it is already guarded by `activeIsUploading`.
      handleGoLive();
      return;
    }
    if (!canPost) return;

    submittingRef.current = true;
    setIsSubmitting(true);

    // Anything that did NOT put a job in the queue has to give the button back:
    // this screen stays mounted behind the tab navigator, so a post rejected
    // for a short balance must still be postable once that is fixed. A queued
    // post releases it after navigating away instead — see submitPost.
    let queued = false;
    try {
      const payload = getPayload();

      // Validate form
      const validation = validate(payload);
      if (!validation.valid) {
        toastError(validation.error ?? t("upload.fillRequired"));
        return;
      }

      // Pre-upload checks (gas, balance)
      const preCheck = preUploadCheck(payload);
      if (!preCheck.valid) {
        toastError(preCheck.error ?? t("upload.preCheckFailed"));
        return;
      }

      queued = await submitPost();
    } finally {
      if (!queued) releaseSubmit();
    }
  }, [playlistUpload, authUser?.walletAddress, authUser?.address, visibility, articleMode, canPost, activeIsUploading, postingChainReady, isLiveMode, isQuoteMode, bodyText, pickedVideo, _copy,
    pickedAudio, pickedImages, getPayload, validate, preUploadCheck, handleGoLive,
    submitPost, releaseSubmit, closeKeyboard,
    isStageMode, titleText, scheduledDate, liveThumbnailUri, thumbnailUri, scheduleSpace, createSpace, openStages, nav, consumeRestoredDraft, setBodyText, setTitleText]);

  const buildDraftData = useCallback(() => ({
    bodyText,
    titleText,
    articleBody: articleMode ? articleBody : undefined,
    lyrics: lyrics.trim() ? lyrics : undefined,
    articleImageUri: articleMode ? (socialImageUri || articleImageUri) : null,
    socialImageUri: articleMode ? (socialImageUri || articleImageUri) : null,
    description: "",
    quotedTokenId: quotedTokenId ? Number(quotedTokenId) : undefined,
    categories,
    imageUris: pickedImages.map((img) => img.uri),
    imageMimeTypes: pickedImages.map((img) => postImageFile(img).mimeType),
    videoUri: postVideoUri ?? pickedVideo?.uri ?? null,
    videoDuration: pickedVideo?.duration,
    videoWidth: pickedVideo?.width,
    videoHeight: pickedVideo?.height,
    audio: pickedAudio,
    videoTrim, videoEdits, videoDestruct, videoCoverAt,
    thumbnailUri,
    coverUri,
    monetization,
    // A poll is the whole point of some posts, and saving a draft used to drop
    // it. Option ids are synthesised because the web composer keys on them.
    poll: pollIsValid
      ? {
          question: pollQuestion.trim(),
          options: pollOptions
            .filter((o) => o.trim())
            .map((o, i) => ({ id: String(i + 1), text: o.trim() })),
          duration: pollDurationHours,
          isMultipleChoice: pollIsMultiple,
        }
      : null,
    scheduledDate: scheduledDate ? scheduledDate.toISOString() : null,
    isMature,
    isForKids,
    // Who may see, quote and reply, the warning and the alt text — a draft that
    // dropped them reopened a followers-only post as a public one.
    visibility,
    listAudience: visibility === "lists" ? listAudience : undefined,
    contentWarning,
    quotePolicy,
    replyPolicy,
    license: licenseChoice ?? undefined,
    postFile,
    imageAlts: pickedImages.map((img) => img.description ?? null),
    videoAlt: pickedVideo?.description ?? null,
  }), [bodyText, titleText, quotedTokenId, articleMode, articleBody, lyrics, articleImageUri, socialImageUri, categories, pickedImages, pickedVideo, postVideoUri, pickedAudio, videoTrim, videoEdits, videoDestruct, videoCoverAt, thumbnailUri, coverUri, monetization, pollIsValid, pollQuestion, pollOptions, pollDurationHours, pollIsMultiple, scheduledDate, isMature, isForKids, visibility, listAudience, contentWarning, quotePolicy, replyPolicy, licenseChoice, postFile]);

  /** "Draft" button in top bar */
  const handleDraftButton = useCallback(() => {
    if (formHasContent) {
      setShowSaveDraftModal(true);
    }
  }, [formHasContent]);

  /** Confirm save to draft from the save-draft modal */
  const handleConfirmSaveDraft = useCallback(async () => {
    setShowSaveDraftModal(false);
    try {
      await saveDraft(buildDraftData());
    } catch (error) {
      toastError((error as Error).message);
      return;
    }
    // The new save supersedes the restored original — drop it or every
    // restore-and-save cycle would duplicate the draft.
    consumeRestoredDraft();
    nav.goBack();
  }, [saveDraft, buildDraftData, nav, consumeRestoredDraft]);

  /** "Save Draft" from discard warning modal */
  const handleDiscardSaveDraft = useCallback(async () => {
    setShowDiscardModal(false);
    try {
      await saveDraft(buildDraftData());
    } catch (error) {
      toastError((error as Error).message);
      return;
    }
    consumeRestoredDraft();
    nav.goBack();
  }, [saveDraft, buildDraftData, nav, consumeRestoredDraft]);

  // Saved quietly with a toast; if the save fails the screen stays open with
  // the text intact so nothing is lost.
  autoDraftRef.current = () => {
    if (submittingRef.current) return;
    saveDraft(buildDraftData())
      .then(() => {
        consumeRestoredDraft();
        toastSuccess(t("toasts.draft_saved"));
        nav.goBack();
      })
      .catch(() => setShowDiscardModal(true));
  };

  /** "Discard" from discard warning modal */
  const handleDiscard = useCallback(() => {
    clearActiveDraft();
    setShowDiscardModal(false);
    nav.goBack();
  }, [nav, clearActiveDraft]);

  const generateThumbnail = useCallback(async (uri: string) => {
    const revision = ++coverRevision.current;
    rawThumbRef.current = null;
    setThumbnailUri(null);
    setCoverPictureDraft(null);
    try {
      const frame = await captureVideoCoverFrame(uri);
      if (revision !== coverRevision.current) return;
      setPickedVideo((video) => video?.uri === uri ? withVideoFrameSize(video, frame) : video);
      rawThumbRef.current = frame.uri;
      automaticCover.current = { video: uri, uri: frame.uri };
      setThumbnailUri(frame.uri);
    } catch (err) {
      console.warn("[UploadScreen] thumbnail generation failed:", err);
    }
  }, []);

  const musicVideo = !!pickedVideo && isMusicPost(titleText, bodyText, categories);
  useEffect(() => {
    const auto = automaticCover.current;
    if (!auto || auto.video !== pickedVideo?.uri || coverUri || videoCoverAt != null || videoTrim || videoEdits) return;
    if (!musicVideo) {
      if (auto.opening && thumbnailUri === auto.opening) setThumbnailUri(auto.uri);
      return;
    }
    if (thumbnailUri !== auto.uri) return;
    let cancelled = false;
    const revision = coverRevision.current;
    void musicOpeningFrame(auto.video).then(uri => {
      if (!uri || cancelled || revision !== coverRevision.current || auto !== automaticCover.current) return;
      auto.opening = uri;
      setThumbnailUri(current => current === auto.uri ? uri : current);
    });
    return () => { cancelled = true; };
  }, [musicVideo, pickedVideo?.uri, coverUri, videoCoverAt, videoTrim, videoEdits, thumbnailUri]);

  // A tap on one of the three suggested frames under the video: the same as
  // picking that frame in the editor and confirming.
  /** A frame of the video with its crop, turn and colours on it, or the frame itself. */
  const finishFrame = useCallback(async (frame: string): Promise<string> => {
    const e = videoEdits && videoEditsPayload(videoEdits) ? videoEdits : null;
    if (!e || !studioPaintLib) return frame;
    const base = studioPaintLib.defaultEdits();
    return studioPaintLib.bakeStudio(frame, {
      ...base,
      crop: { ...base.crop, quarter: (e.rotate ?? 0) / 90, flipX: !!e.mirror, ...(e.crop ? { ratio: "free" as const, rect: e.crop } : null) },
      lookId: e.look ?? "normal",
      strength: e.strength ?? 100,
      adjust: e.adjust ?? base.adjust,
    }, "image/jpeg").then((r) => r.uri).catch(() => frame);
  }, [videoEdits]);
  const applySuggestedCover = useCallback((frame: string, at: number) => {
    const revision = ++coverRevision.current;
    rawThumbRef.current = frame;
    setVideoCoverAt(at);
    setCoverUri(null);
    setCoverPictureDraft(null);
    setThumbnailUri(frame);
    void finishFrame(frame).then((uri) => {
      if (uri === frame || revision !== coverRevision.current) return;
      bakedThumbs.current.add(uri);
      setThumbnailUri(uri);
    });
  }, [finishFrame]);
  const suggestedCoverAspect = useMemo(() => {
    const w = pickedVideo?.width || 9;
    const h = pickedVideo?.height || 16;
    const side = videoEdits?.rotate === 90 || videoEdits?.rotate === 270;
    const crop = videoEdits?.crop;
    const base = side ? h / w : w / h;
    return crop && crop.w > 0 && crop.h > 0 ? base * (crop.w / crop.h) : base;
  }, [pickedVideo?.width, pickedVideo?.height, videoEdits?.rotate, videoEdits?.crop]);

  // Sized from the plain frame: a turned cover must not turn the preview box.
  const videoBox = useVideoPreviewBox(rawThumbRef.current ?? thumbnailUri, videoEdits);
  useEffect(() => {
    if (thumbnailUri && !bakedThumbs.current.has(thumbnailUri)) rawThumbRef.current = thumbnailUri;
  }, [thumbnailUri]);


  const handleChangeVideo = useCallback(async () => {
    try {
      await runWithPermissions(["photos"], async () => {
        const result = await pickWithVideoExport((extra) => ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["videos"],
          allowsMultipleSelection: false,
          quality: 0.8,
          ...extra,
        }));

        if (!result.canceled && result.assets?.[0]) {
          const asset = result.assets[0];
          try {
            const info = await FileSystem.getInfoAsync(asset.uri);
            const size = (info as any)?.size as number | undefined;
            if (size && size > mediaUploadLimitBytes) {
              toastError(t("upload.videoTooLarge", { tier: postQuota?.tier || "base", limit: mediaUploadLimitLabel }));
              return;
            }
          } catch {}
          setPickedVideo(asset);
          setCoverUri(null);
          generateThumbnail(asset.uri);
          // A new video opens straight into its edit screen, on Cover.
          setVideoTrim(null);
          setVideoCoverAt(undefined);
          setVideoEditOpts({});
          setShowVideoTrim(true);
        }
      });
    } catch (err) {
      console.error("[UploadScreen] video change error:", err);
    }
  }, [generateThumbnail, mediaUploadLimitBytes, mediaUploadLimitLabel, postQuota?.tier]);

  /**
   * When a video or audio clip lands on a draft whose title is still empty,
   * the text already typed was almost certainly meant as the title — move it
   * there, the way web's processVideoFile/processAudioFile do.
   */
  const movePendingBodyToTitle = useCallback(() => {
    if (bodyText.trim() && !titleText.trim()) {
      const { title, description } = splitTitleFromText(bodyText, TITLE_MAX);
      setTitleText(title);
      setBodyText(description);
    }
  }, [bodyText, titleText, setBodyText, setTitleText]);

  /** Size-checks a video asset and adopts it as the post's media. */
  const adoptVideoAsset = useCallback(
    async (asset: PickedAsset): Promise<boolean> => {
      if (postFile) { toastError(t("postFile.textOrPhoto")); return false; }
      try {
        const info = await FileSystem.getInfoAsync(asset.uri);
        const size = (info as any)?.size as number | undefined;
        if (size && size > mediaUploadLimitBytes) {
          toastError(t("upload.videoTooLarge", { tier: postQuota?.tier || "base", limit: mediaUploadLimitLabel }));
          return false;
        }
      } catch {}
      movePendingBodyToTitle();
      setPickedVideo(asset);
      setCoverUri(null);
      generateThumbnail(asset.uri);
      // A new video opens straight into its edit screen, on Cover.
      setVideoTrim(null);
      setVideoCoverAt(undefined);
      setVideoEditOpts({});
      setShowVideoTrim(true);
      return true;
    },
    [generateThumbnail, movePendingBodyToTitle, mediaUploadLimitBytes, mediaUploadLimitLabel, postQuota?.tier],
  );

  // Upload the attached video while the post is being written, so it is on
  // the server (and transcoding) by the time Post is tapped. Replacing or
  // removing the video, or leaving without posting, drops it; once a post has
  // claimed it, cancelling is a no-op.
  const [draftVideoKey, setDraftVideoKey] = useState<string | null>(null);
  const draftVideoUri = !isLiveMode && !isStageMode ? postVideoUri : undefined;
  useEffect(() => {
    if (!draftVideoUri) {
      setDraftVideoKey(null);
      return;
    }
    const key = startDraftVideo({
      uri: draftVideoUri,
      name: getFileName(draftVideoUri, "video.mp4"),
      mimeType: guessMime(draftVideoUri, "video/mp4"),
    });
    setDraftVideoKey(key);
    return () => cancelDraftVideo(key);
  }, [draftVideoUri]);

  // Photos start uploading as they are attached or edited, so Post only sends ids.
  const draftPhotos = !isLiveMode && !isStageMode && !articleMode && !pickedVideo && !pickedAudio;
  useEffect(() => {
    if (!draftPhotos) return;
    for (const img of pickedImages) {
      startDraftImage(postImageFile(img));
    }
  }, [pickedImages, draftPhotos]);

  // A video handed over by another surface, e.g. one finished in the editor.
  // Like pictures, it only fills an empty composer.
  // A sound file handed over by another surface, e.g. a Binary Metal riff.
  // Like the rest, it only fills an empty composer.
  useEffect(() => {
    if (!incomingAudio) return;
    if (pickedVideo || pickedImages.length) return;
    setPickedAudio((prev) => prev ?? incomingAudio);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingAudio]);

  useEffect(() => {
    if (!incomingVideo) return;
    if (pickedVideo || pickedImages.length) return;
    void adoptVideoAsset({ ...incomingVideo, type: "video", assetId: undefined } as unknown as PickedAsset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingVideo]);

  /** Size-filters image assets and appends them up to the creator's badge cap. */
  const adoptImageAssets = useCallback(async (picked: PickedAsset[]) => {
    // Downscaled before the size checks, so a large camera photo is judged
    // on what will actually be uploaded.
    const assets = await Promise.all(picked.map((a) => prepareImageForUpload(a)));
    const validAssets: PickedAsset[] = [];
    let requestImageBytes = (await Promise.all(pickedImages.map(async image => {
      const info = await FileSystem.getInfoAsync(image.uri).catch(() => null);
      return (info as any)?.size ?? image.fileSize ?? 0;
    }))).reduce((total, size) => total + size, 0);
    for (const asset of assets) {
      try {
        const info = await FileSystem.getInfoAsync(asset.uri);
        const size = ((info as any)?.size ?? asset.fileSize) as number | undefined;
        if (size && size > imageLimitBytes) {
          toastError(postQuota?.tier && !IS_APP_STORE_BUILD
            ? t("toasts.image_too_large_tier", { tier: postQuota.tier, limit: imageLimitMb })
            : t("toasts.image_too_large_untiered", { limit: imageLimitMb }));
          continue;
        }
        if (size && requestImageBytes + size > MAX_REQUEST_IMAGE_BYTES) {
          toastError(t("upload.imagesTotalLimit"));
          continue;
        }
        requestImageBytes += size ?? 0;
      } catch {}
      validAssets.push(asset);
    }
    if (validAssets.length > 0) {
      setPickedImages((prev) => [...prev, ...validAssets].slice(0, imageLimit));
    }
  }, [pickedImages, imageLimit, imageLimitBytes, imageLimitMb, postQuota?.tier, t]);

  /** A picture or video picked as a file. False when the post can't show it, so it can stay a file. */
  const addFileAsMedia = useCallback(async (file: PickedFile, asFile?: PostFileDraft): Promise<boolean> => {
    if (postFile) return false;
    const video = file.mimeType.startsWith("video/");
    if (video) {
      if (pickedImages.length || file.size > mediaUploadLimitBytes) return false;
      if (!(await adoptVideoAsset({ uri: file.uri, type: "video", mimeType: file.mimeType, fileName: file.name, fileSize: file.size, width: 0, height: 0 }))) return false;
    } else {
      if (pickedImages.length >= imageLimit || file.size > imageLimitBytes) return false;
      const box = await new Promise<{ width: number; height: number } | null>((resolve) =>
        Image.getSize(file.uri, (width, height) => resolve({ width, height }), () => resolve(null)));
      if (!box) return false;
      await adoptImageAssets([{ uri: file.uri, type: "image", mimeType: file.mimeType, fileName: file.name, fileSize: file.size, ...box }]);
    }
    setFilePickerOpen(false);
    toastWithAction("success", t(video ? "postFile.asVideo" : "postFile.asPhoto"), t("postFile.sellInstead"), () => {
      // A photo stays on as the cover of its own file.
      if (video) setPickedVideo(null);
      if (asFile) { setPostFile(asFile); return; }
      setSellFile(file);
      setFilePickerOpen(true);
    });
    return true;
  }, [adoptImageAssets, adoptVideoAsset, imageLimit, imageLimitBytes, mediaUploadLimitBytes, pickedImages.length, postFile, setPostFile, t]);

  const adoptedSharedPhoto = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!sharedPhotoId || !incomingImages?.length || adoptedSharedPhoto.current === sharedPhotoId) return;
    adoptedSharedPhoto.current = sharedPhotoId;
    // In the order they were picked, whichever is measured first.
    void Promise.all(incomingImages.map((image) => new Promise<PickedAsset | null>((resolve) => {
      Image.getSize(
        image.uri,
        (width, height) => resolve({ ...image, width, height, type: "image", assetId: undefined }),
        () => resolve(null),
      );
    }))).then((images) => {
      const readable = images.filter((image): image is PickedAsset => !!image);
      if (readable.length < images.length) toastError(t("reactionInfo.fileError"));
      if (readable.length) void adoptImageAssets(readable);
    });
  }, [adoptImageAssets, incomingImages, sharedPhotoId]);

  /** "Add more" tile on the image grid — already in image mode, so images only. */
  const handlePickMoreImages = useCallback(async () => {
    if (pickedImages.length >= imageLimit) return;
    try {
      await runWithPermissions(["photos"], async () => {
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          allowsMultipleSelection: true,
          selectionLimit: imageLimit - pickedImages.length,
          quality: 1,
        });
        if (result.canceled || !result.assets?.length) return;
        await adoptImageAssets(result.assets);
      });
    } catch (err) {
      console.error("[UploadScreen] image pick error:", err);
    }
  }, [pickedImages.length, imageLimit, adoptImageAssets]);

  // The iPhone's library closes the moment a clip is chosen, then converts it.
  // That can take a while on a long clip, and the composer used to sit empty.
  const [preparingPick, setPreparingPick] = useState(false);

  /**
   * One attach button for photos and videos. A post carries either a single
   * video or up to the creator's badge image allowance — never both — the same rule dehubweb enforces
   * with its two separate inputs, so a mixed selection keeps the video and
   * says so rather than silently dropping half the pick.
   */
  const allowVideoSet = !isQuoteMode && !isLiveMode && !isStageMode;
  const appendExtraVideos = useCallback(async (assets: PickedAsset[]) => {
    const room = MAX_VIDEO_SET_EXTRAS - extraVideos.length;
    const added: ExtraClip[] = [];
    for (const asset of assets.slice(0, room)) {
      try {
        const info = await FileSystem.getInfoAsync(asset.uri);
        const size = asset.fileSize ?? (info.exists ? info.size : undefined);
        if (size && size > mediaUploadLimitBytes) {
          toastError(t("upload.videoTooLarge", { tier: postQuota?.tier || "base", limit: mediaUploadLimitLabel }));
          continue;
        }
      } catch {}
      const frame = await captureVideoCoverFrame(asset.uri).catch(() => null);
      added.push({
        uri: asset.uri,
        name: getFileName(asset.uri, "video.mp4"),
        mimeType: asset.mimeType || guessMime(asset.uri, "video/mp4"),
        thumbnailUri: frame?.uri ?? null,
        duration: asset.duration ? asset.duration / 1000 : undefined,
      });
    }
    if (added.length) setExtraVideos((prev) => [...prev, ...added].slice(0, MAX_VIDEO_SET_EXTRAS));
  }, [extraVideos.length, mediaUploadLimitBytes, mediaUploadLimitLabel, postQuota?.tier, t]);

  const adoptVideos = useCallback(async (assets: PickedAsset[]) => {
    const limit = allowVideoSet ? MAX_VIDEO_SET_EXTRAS + 1 - extraVideos.length : 1;
    if (assets.length > limit) {
      toastError(t("videoSet.max", { defaultValue: "Up to {{n}} videos in one post", n: limit }));
      return;
    }
    if (assets.some(asset => (asset.fileSize ?? 0) > mediaUploadLimitBytes)) {
      toastError(t("upload.videoTooLarge", { tier: postQuota?.tier || "base", limit: mediaUploadLimitLabel }));
      return;
    }
    if (assets.length && await adoptVideoAsset(assets[0]) && assets.length > 1) {
      await appendExtraVideos(assets.slice(1));
    }
  }, [allowVideoSet, extraVideos.length, mediaUploadLimitBytes, mediaUploadLimitLabel, postQuota?.tier, adoptVideoAsset, appendExtraVideos, t]);

  const handlePickMediaLibrary = useCallback(async () => {
    if (mediaDisabled) return;
    // In live mode the file this button picks is the stream's preview image,
    // not a second post — the same job web gives its attachment control while
    // the composer is live.
    if (isLiveMode) {
      await handlePickLiveThumbnail();
      return;
    }
    try {
      await runWithPermissions(["photos"], async () => {
        const remaining = imageLimit - pickedImages.length;
        setPreparingPick(true);
        const result = await pickWithVideoExport((extra) => ImagePicker.launchImageLibraryAsync({
          // A draft that already holds a clip is replacing it, so the picker
          // opens on videos alone rather than offering images it would have to
          // refuse.
          mediaTypes: pickedVideo ? ["videos"] : ["images", "videos"],
          allowsMultipleSelection: !pickedVideo,
          selectionLimit: pickedVideo ? 1 : remaining,
          quality: 1,
          ...extra,
        }));

        if (result.canceled || !result.assets?.length) return;

        const videos = result.assets.filter(isVideoAsset);
        const images = result.assets.filter((a) => !isVideoAsset(a));

        if (videos.length > 0) {
          if (pickedImages.length > 0) {
            toastError(t("upload.imagesOrVideo"));
            return;
          }
          if (images.length > 0) {
            toastError(t("upload.imagesOrVideo"));
            return;
          }
          await adoptVideos(videos);
          return;
        }

        await adoptImageAssets(images);
      });
    } catch (err) {
      console.error("[UploadScreen] media pick error:", err);
    } finally {
      setPreparingPick(false);
    }
  }, [
    mediaDisabled,
    isLiveMode,
    handlePickLiveThumbnail,
    pickedVideo,
    pickedImages.length,
    imageLimit,
    adoptVideos,
    adoptImageAssets,
  ]);

  const handlePickVideoFile = useCallback(async () => {
    if (mediaDisabled) return;
    if (pickedImages.length > 0) {
      toastError(t("upload.imagesOrVideo"));
      return;
    }
    Keyboard.dismiss();
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "video/*", copyToCacheDirectory: true, multiple: allowVideoSet && !pickedVideo,
      });
      if (result.canceled || !result.assets?.length) return;
      setPreparingPick(true);
      await adoptVideos(result.assets.map(file => ({
        uri: file.uri, fileName: file.name, mimeType: file.mimeType, fileSize: file.size,
        type: "video", width: 0, height: 0,
      })));
    } catch (error) {
      toastError(t("reactionInfo.fileError"));
    } finally {
      setPreparingPick(false);
    }
  }, [mediaDisabled, pickedImages.length, allowVideoSet, pickedVideo, adoptVideos, t]);

  const handlePickMedia = useCallback(() => {
    if (mediaDisabled) return;
    Keyboard.dismiss();
    if (isLiveMode) { void handlePickLiveThumbnail(); return; }
    Alert.alert(t("reactionInfo.mediaSource"), undefined, [
      { text: t("reactionInfo.photoLibrary"), onPress: () => { void handlePickMediaLibrary(); } },
      { text: t("reactionInfo.videoFiles"), onPress: () => { void handlePickVideoFile(); } },
      { text: t("common.cancel"), style: "cancel" },
    ]);
  }, [mediaDisabled, isLiveMode, handlePickLiveThumbnail, handlePickMediaLibrary, handlePickVideoFile, t]);

  /**
   * Camera capture — mobile's stand-in for web's CameraCaptureModal.
   *
   * iOS shows the photo/video toggle inside the native camera when both media
   * types are passed. Android folds ["images", "videos"] into a still-image
   * capture intent, so video was unreachable there; ask first and launch the
   * camera with a single media type.
   */
  const chooseCaptureKind = useCallback((): Promise<"images" | "videos" | null> => {
    if (Platform.OS !== "android") return Promise.resolve(null);
    return new Promise((resolve) => {
      Alert.alert(
        "",
        undefined,
        [
          { text: t("common.takePhoto"), onPress: () => resolve("images") },
          { text: t("common.recordVideo"), onPress: () => resolve("videos") },
          { text: t("common.cancel"), style: "cancel", onPress: () => resolve(null) },
        ],
        { cancelable: true, onDismiss: () => resolve(null) },
      );
    });
  }, []);

  const handleCaptureMedia = useCallback(async () => {
    if (mediaDisabled) return;
    try {
      let mediaTypes: ("images" | "videos")[] = ["images", "videos"];
      if (Platform.OS === "android") {
        const kind = await chooseCaptureKind();
        if (!kind) return;
        mediaTypes = [kind];
      }
      await runWithPermissions(["camera", "microphone"], async () => {
        const result = await pickWithVideoExport((extra) => ImagePicker.launchCameraAsync({
          mediaTypes,
          quality: 1,
          ...extra,
        }));

        if (result.canceled || !result.assets?.[0]) return;
        const asset = result.assets[0];

        if (isVideoAsset(asset)) {
          if (pickedImages.length > 0) {
            toastError(t("upload.imagesOrVideo"));
            return;
          }
          await adoptVideoAsset(asset);
          return;
        }
        await adoptImageAssets([asset]);
      });
    } catch (err) {
      console.error("[UploadScreen] camera capture error:", err);
    }
  }, [mediaDisabled, pickedImages.length, adoptVideoAsset, adoptImageAssets, chooseCaptureKind, t]);

  const handleRemoveImage = useCallback((index: number) => {
    setPickedImages((prev) => {
      const next = prev.filter((_, i) => i !== index);
      if (next.length === 0) clearSound();
      return next;
    });
  }, [clearSound]);

  const handleChangeImage = useCallback(async (index: number) => {
    try {
      await runWithPermissions(["photos"], async () => {
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          allowsMultipleSelection: false,
          selectionLimit: 1,
          quality: 1,
        });
        if (result.canceled || !result.assets?.[0]?.uri) return;

        const asset = await prepareImageForUpload(result.assets[0]);
        try {
          const info = await FileSystem.getInfoAsync(asset.uri);
          const size = (info as any)?.size as number | undefined;
          if (size && size > imageLimitBytes) {
            toastError(postQuota?.tier && !IS_APP_STORE_BUILD
              ? t("toasts.image_too_large_tier", { tier: postQuota.tier, limit: imageLimitMb })
              : t("toasts.image_too_large_untiered", { limit: imageLimitMb }));
            return;
          }
        } catch {}

        setPickedImages((prev) => prev.map((image, imageIndex) => (
          imageIndex === index ? asset : image
        )));
      });
    } catch (err) {
      console.error("[UploadScreen] image change error:", err);
    }
  }, []);

  /**
   * The studio hands back a baked copy of each photo it changed. The original
   * stays as editBaseUri and the edits as settings, so the next edit starts
   * from the original and every tool can be changed again.
   */
  // A newly picked photo opens straight into the photo editor, as on web.
  useEffect(() => {
    const keys = pickedImages.map((img) => img.editBaseUri ?? img.uri);
    // A painting comes straight from the Painting canvas, so it skips the editor.
    const fresh = pickedImages.findIndex((img, i) => !seenPhotos.current.has(keys[i]) && !isGifAsset(img) && !isPaintingFile(img.fileName));
    keys.forEach((k) => seenPhotos.current.add(k));
    if (skipPhotoAutoEdit.current) { skipPhotoAutoEdit.current = false; return; }
    if (fresh >= 0 && PhotoStudio && !imageEdit && !comicMode) setImageEdit({ index: fresh, tab: "crop" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedImages]);

  /** A finished painting joins the post as a photo. */
  const handlePaintingDone = useCallback((painting: SavedPainting) => {
    setPaintingOpen(false);
    void adoptImageAssets([{ ...painting, type: "image", assetId: null } as PickedAsset]);
  }, [adoptImageAssets]);

  /** A free library photo joins the post like a picked one; the credit goes under the text. */
  const handleFreeImagePick = useCallback((image: FreeImagePick, credit: string | null) => {
    if (freeImagesTarget === "article-cover") {
      setArticleCover(image.uri, credit);
      return;
    }
    void adoptImageAssets([{ ...image, type: "image", assetId: null } as unknown as PickedAsset]);
    if (credit) setBodyText((prev) => (prev.includes(credit) ? prev : prev ? `${prev}\n\n${credit}` : credit));
  }, [adoptImageAssets, freeImagesTarget, setArticleCover, setBodyText]);

  /** A GIF joins the post as a picture that keeps moving. */
  const handleGifPick = useCallback(async (url: string) => {
    setShowGifs(false);
    try {
      const target = `${FileSystem.cacheDirectory}post-gif-${Date.now()}.gif`;
      const res = await FileSystem.downloadAsync(url, target);
      if (res.status < 200 || res.status >= 300) throw new Error(`gif ${res.status}`);
      const size = await new Promise<{ width: number; height: number }>((resolve) => {
        Image.getSize(res.uri, (width, height) => resolve({ width, height }), () => resolve({ width: 0, height: 0 }));
      });
      await adoptImageAssets([{ uri: res.uri, ...size, type: "image", mimeType: "image/gif", fileName: target.split("/").pop(), assetId: null } as unknown as PickedAsset]);
    } catch {
      toastError(t("freeImages.failed"));
    }
  }, [adoptImageAssets, t]);

  const handleStudioDone = useCallback((results: StudioResult[]) => {
    setImageEdit(null);
    if (!results.length) return;
    setPickedImages((prev) => prev.map((img, i) => {
      const r = results.find((x) => x.index === i);
      if (!r) return img;
      return {
        ...img,
        editBaseUri: img.editBaseUri ?? img.uri,
        studio: r.edits,
        uri: r.uri,
        width: r.width,
        height: r.height,
        mimeType: r.mimeType,
        fileName: r.fileName,
        fileSize: undefined,
        filter: undefined,
        filterPresetId: undefined,
      };
    }));
  }, []);


  const handleRemoveVideo = useCallback(() => {
    // The next video of a carousel moves up and becomes the post's own.
    if (extraVideos.length) {
      const [first, ...rest] = extraVideos;
      setExtraVideos(rest);
      void adoptVideoAsset({ uri: first.uri, fileName: first.name, mimeType: first.mimeType, type: "video", width: 0, height: 0 } as PickedAsset);
      return;
    }
    coverRevision.current++;
    rawThumbRef.current = null;
    setPickedVideo(null);
    setIsMuted(true);
    setThumbnailUri(null);
    setCoverUri(null);
    clearSound();
  }, [clearSound, extraVideos, adoptVideoAsset]);

  /** Videos two to four, picked from the library; each gets a cover frame. */
  const handleAddExtraVideos = useCallback(async () => {
    const room = MAX_VIDEO_SET_EXTRAS - extraVideos.length;
    if (room <= 0) {
      toastError(t("videoSet.max", { defaultValue: "Up to {{n}} videos in one post", n: MAX_VIDEO_SET_EXTRAS + 1 }));
      return;
    }
    try {
      await runWithPermissions(["photos"], async () => {
        const result = await pickWithVideoExport((extra) => ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["videos"],
          allowsMultipleSelection: room > 1,
          selectionLimit: room,
          quality: 0.8,
          ...extra,
        }));
        if (result.canceled || !result.assets?.length) return;
        await appendExtraVideos(result.assets);
      });
    } catch (err) {
      console.warn("[UploadScreen] extra video pick failed:", err);
    }
  }, [extraVideos.length, appendExtraVideos, t]);

  /* ── Audio handlers ─────────────────────────────────────────── */
  const handleRemoveAudio = useCallback(() => {
    disposePreview();
    setPickedAudio(null);
    setCoverUri(null);
    setThumbnailUri(null);
    setEmbeddedCover(null);
  }, [disposePreview]);

  const fmtRecordTime = useCallback((ms: number): string => {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, "0")}`;
  }, []);

  const finishTake = useCallback(async (save: boolean) => {
    if (!save) recordingGeneration.current++;
    const rec = audioRecordingRef.current;
    if (!rec) return;
    audioRecordingRef.current = null;
    const generation = recordingGeneration.current;
    const release = releaseTake.current;
    releaseTake.current = null;
    if (audioTimerRef.current) clearInterval(audioTimerRef.current);
    audioTimerRef.current = null;
    try {
      let durationMs = Date.now() - audioStartTimeRef.current;
      try { durationMs = rec.getStatus().durationMillis || durationMs; } catch {}
      await rec.stop();
      const uri = rec.uri;
      if (save && generation === recordingGeneration.current && uri && durationMs > 500) {
        movePendingBodyToTitle();
        setPickedAudio({ uri, name: "voice-recording.m4a", mimeType: "audio/x-m4a", durationMs });
      }
    } catch (e) {
      console.error("[UploadScreen] audio recording stop error:", e);
    } finally {
      await release?.().catch(() => {});
      recordingBusy.current = false;
      setIsAudioRecording(false);
      setAudioRecordingElapsed(0);
      setAudioMeterBars([]);
    }
  }, [movePendingBodyToTitle]);

  const handleStopAudioRecording = useCallback(() => finishTake(true), [finishTake]);
  const handleCancelAudioRecording = useCallback(() => finishTake(false), [finishTake]);
  const cancelTakeRef = useRef(handleCancelAudioRecording);
  cancelTakeRef.current = handleCancelAudioRecording;

  const handleStartAudioRecording = useCallback(async () => {
    if (recordingBusy.current) return;
    recordingBusy.current = true;
    const generation = ++recordingGeneration.current;
    const current = () => generation === recordingGeneration.current;
    let release: (() => Promise<void>) | null = null;
    setShowAudioMenu(false);
    try {
      let micGranted = false;
      await runWithPermissions(["microphone"], async () => { micGranted = true; });
      if (!current()) return;
      if (!micGranted) {
        toastError(t("upload.micRequired"));
        return;
      }
      disposePreview();
      release = await acquireRecordingAudio(current);
      if (!release || !current()) return;
      const recording = audioRecorder;
      await recording.prepareToRecordAsync();
      if (!current()) {
        await recording.stop().catch(() => {});
        return;
      }
      recording.record();
      audioRecordingRef.current = recording;
      releaseTake.current = release;
      release = null;
      setIsAudioRecording(true);
      setAudioRecordingElapsed(0);
      setAudioMeterBars([]);
      audioMeterBarsRef.current = [];
      audioStartTimeRef.current = Date.now();

      audioTimerRef.current = setInterval(async () => {
        const elapsed = Date.now() - audioStartTimeRef.current;
        setAudioRecordingElapsed(elapsed);
        if (elapsed >= MAX_AUDIO_DURATION_MS) {
          handleStopAudioRecording();
          return;
        }
        // Metering for waveform
        try {
          const rec = audioRecordingRef.current;
          let level = 0.08 + Math.random() * 0.12;
          if (rec) {
            const st = rec.getStatus();
            const dB = (st as any).metering;
            if (dB != null && dB > -160) {
              level = Math.max(0.05, Math.min(1, (dB + 40) / 40));
            }
          }
          const bars = audioMeterBarsRef.current;
          bars.push(level);
          if (bars.length > 35) bars.shift();
          audioMeterBarsRef.current = bars;
          setAudioMeterBars([...bars]);
        } catch {}
      }, 150);
    } catch (e) {
      if (!current()) return;
      console.error("[UploadScreen] audio recording start error:", e);
      if (audioRecordingRef.current) await handleCancelAudioRecording();
      toastError(t("upload.recordFailed"));
    } finally {
      await release?.().catch(() => {});
      if (!audioRecordingRef.current) recordingBusy.current = false;
    }
  }, [audioRecorder, disposePreview, handleCancelAudioRecording, handleStopAudioRecording, t]);

  const handlePickAudioFile = useCallback(async () => {
    setShowAudioMenu(false);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: AUDIO_MIME_TYPES,
        copyToCacheDirectory: true,
      });

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];

      // Check file size
      if (asset.size && asset.size > mediaUploadLimitBytes) {
        toastError(t("upload.audioTooLarge", { tier: postQuota?.tier || "base", limit: mediaUploadLimitLabel }));
        return;
      }

      movePendingBodyToTitle();
      setPickedAudio({
        uri: asset.uri,
        name: asset.name || "audio-upload",
        mimeType: asset.mimeType || "audio/mpeg",
      });
    } catch (e) {
      console.error("[UploadScreen] audio pick error:", e);
    }
  }, [movePendingBodyToTitle, mediaUploadLimitBytes, mediaUploadLimitLabel, postQuota?.tier]);

  const handleToggleAudioPreview = useCallback(async () => {
    if (!pickedAudio || recordingBusy.current) return;
    const generation = ++previewGeneration.current;
    try {
      if (isAudioPreviewPlaying && audioPreviewRef.current) {
        audioPreviewRef.current.pause();
        setIsAudioPreviewPlaying(false);
        releaseAudioFocus(handleStopAudioPreviewFocus);
        return;
      }

      requestAudioFocus(handleStopAudioPreviewFocus);

      if (audioPreviewRef.current) {
        const preview = audioPreviewRef.current;
        if (preview.isLoaded) {
          if (preview.duration > 0 && preview.currentTime >= preview.duration) {
            await preview.seekTo(0);
          }
          if (generation !== previewGeneration.current) return;
          preview.play();
          setIsAudioPreviewPlaying(true);
          return;
        }
      }

      await configureForDuckedPlayback();
      if (generation !== previewGeneration.current) return;
      audioPreviewListenerRef.current?.remove();
      audioPreviewRef.current?.remove();
      const sound = createAudioPlayer({ uri: pickedAudio.uri });
      audioPreviewRef.current = sound;
      setIsAudioPreviewPlaying(true);
      audioPreviewListenerRef.current = sound.addListener("playbackStatusUpdate", (s) => {
        if (sound !== audioPreviewRef.current || !s.isLoaded) return;
        if (s.didJustFinish) {
          setIsAudioPreviewPlaying(false);
          releaseAudioFocus(handleStopAudioPreviewFocus);
        }
      });
      sound.play();
    } catch (e) {
      if (generation !== previewGeneration.current) return;
      console.error("[UploadScreen] audio preview error:", e);
      disposePreview();
    }
  }, [isAudioPreviewPlaying, pickedAudio, disposePreview, handleStopAudioPreviewFocus]);

  // A focus cleanup also runs on unmount. It must not depend on playing flags.
  useFocusEffect(useCallback(() => () => {
    disposePreview();
    void cancelTakeRef.current();
  }, [disposePreview]));

  /** Opens the video edit screen on what the post already has. */
  const openVideoEditor = useCallback(() => {
    if (!pickedVideo) return;
    player.pause();
    setVideoEditOpts({ trimStart: videoTrim?.start, trimEnd: videoTrim?.end, coverAt: videoCoverAt, mirror: videoEdits?.mirror, rotate: videoEdits?.rotate || undefined, speed: videoEdits?.speed });
    setVideoColourDraft({ look: videoEdits?.look, strength: videoEdits?.strength, adjust: videoEdits?.adjust });
    setVideoCropDraft({ rect: videoEdits?.crop, ratio: videoEdits?.cropRatio });
    setVideoPiecesDraft({ splits: videoEdits?.splits, dropped: videoEdits?.dropped });
    setVideoTextsDraft(videoEdits?.texts ?? []);
    setVideoDestructDraft(videoDestruct);
    setVideoAltDraft(pickedVideo.description ?? "");
    setCoverPictureDraft(coverUri);
    setShowVideoTrim(true);
  }, [pickedVideo, player, videoTrim, videoCoverAt, videoEdits, videoDestruct, coverUri]);

  const soundPickerSheet = (
      <WhenOpened open={showSoundPicker}>
        {() => (
          <SoundPickerSheet
            visible={showSoundPicker}
            onClose={() => setShowSoundPicker(false)}
            onSelect={(sound) => {
              // A new song keeps the levels the poster already set.
              selectSound(attachedSound ? { ...sound, url: withSoundMix(sound.url, soundMix(attachedSound.url)) } : sound);
              setShowSoundPicker(false);
            }}
            currentSound={attachedSound}
            opaque={showVideoTrim}
            clipSeconds={mediaMode === "video" && pickedVideo
              ? (videoTrim ? videoTrim.end - videoTrim.start : (pickedVideo.duration ?? 0) / 1000) || undefined
              : undefined}
          />
        )}
      </WhenOpened>
  );

  const handleToggleTitle = useCallback((value: boolean) => {
    setShowTitle(value);
    AsyncStorage.setItem(SHOW_TITLE_PREF_KEY, String(value)).catch(() => {});
    if (value) setTimeout(() => titleRef.current?.focus(), 100);
  }, [setShowTitle]);

  const openCategoryDrawer = useCallback(() => {
    setCategoryOpen(true);
  }, []);

  const handleMonetizationChange = useCallback((next: MonetizationState) => {
    setMonetization(next);
  }, [setMonetization]);


  perfMark("upload:hooks-done");
  // A banned account reads every post on Riftn and writes none of them. The
  // API refuses the mint either way; showing the composer first would only
  // mean losing whatever was typed into it.
  if (accountBanned) {
    return (
      <View className="flex-1 bg-theme-background justify-center px-6">
        <BannedAccountNotice />
      </View>
    );
  }

  // Keep the entire live form on one scroll surface above the fixed Go Live row.
  const articleOptionsInline = Platform.OS === "ios" && articleMode;
  const inlineOptions = isLiveMode || articleOptionsInline;
  const charCounter = (
    <Text
      style={{ opacity: bodyText.length >= DESCRIPTION_MAX * 0.8 ? 1 : 0 }}
      className={`text-xs ${
        bodyText.length >= DESCRIPTION_MAX
          ? "text-white/80"
          : "text-theme-neutrals-500"
      }`}
    >
      {formatCharCount(bodyText.length)}/{formatCharCount(DESCRIPTION_MAX)}
    </Text>
  );
  const postOptions = sheet.extrasReady ? (
    <View>
      {/* Mint sits in the list rather than in a card of its own, as
          web's first PostAccessToggles row. Off by default, so a first
          post needs no wallet at all. */}
      {!isQuoteMode && DIGITAL_PURCHASES_ENABLED && (
        <TouchableOpacity accessible={false} disabled={mintRequired} onPress={() => handleSetShouldMint(!effectiveShouldMint)} className="flex-row items-center justify-between min-h-[48px] py-1">
          <View className="flex-row items-center flex-1 mr-3">
            <Icon name="Coins" size={18} color="#fff" />
            <Text className="text-white text-sm ml-3">{t("upload.mintPost")}</Text>
            {/* Web can afford a separate span for each of these; a phone
                row cannot, so they share one line when both apply. */}
            {mintRequired || (effectiveShouldMint && mintFeeLabel) ? (
              <Text className="text-theme-neutrals-500 text-xs ml-2 flex-1" numberOfLines={1}>
                ({[mintRequired ? _copy("copy.811ec3714ad8", { defaultValue: "required for bounty" }) : null, effectiveShouldMint ? mintFeeLabel : null]
                  .filter(Boolean)
                  .join(" · ")})
              </Text>
            ) : null}
          </View>
          <CustomSwitch accessibilityLabel={t("upload.mintPost")}
            value={effectiveShouldMint}
            onValueChange={handleSetShouldMint}
            disabled={mintRequired}
          />
        </TouchableOpacity>
      )}
      {!isQuoteMode && DIGITAL_PURCHASES_ENABLED && effectiveShouldMint && (
        <MintHomeAllowance style={{ marginLeft: 30, marginTop: 0, marginBottom: 4 }} />
      )}
      {mintStorage ? (
        <Text className="text-white/70 text-xs" style={{ marginLeft: 30, marginBottom: 4 }}>
          {t("mintStorage.terms", { defaultValue: "Pays for 1 year. After that, you need Premium and a new payment each year to keep posting." })}
        </Text>
      ) : null}

      <View>
        <View className="flex-row items-center justify-between min-h-[48px] py-1">
          <TouchableOpacity onPress={openCategoryDrawer} activeOpacity={0.7} className="flex-row items-center flex-1 self-stretch">
            <Icon name="Tag" size={18} color="#fff" />
            <Text className="text-white text-sm ml-3">{t("upload.categories")}</Text>
          </TouchableOpacity>
          <CustomSwitch
            accessibilityLabel={t("upload.categories")}
            value={plainCategories.length > 0}
            onValueChange={(enabled) => {
              if (enabled) openCategoryDrawer();
              else setCategories((prev) => prev.filter((c) => communitySlugs.has(c)));
            }}
          />
        </View>
        {plainCategories.length > 0 && (
          <View className="flex-row flex-wrap gap-2 mb-2">
            {plainCategories.map((c) => (
              <View
                key={c}
                className="flex-row items-center px-2 py-1 rounded-lg bg-theme-neutrals-800 border border-theme-neutrals-700"
              >
                <Text className="text-white text-xs">{c.charAt(0).toUpperCase() + c.slice(1)}</Text>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("common.remove")}
                  onPress={() => removeCategory(c)}
                  className="ml-1"
                >
                  <Icon name="CircleX" size={14} color="#6F7174" />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Title is forced on for video/audio/live, stages and articles,
          toggleable for the rest — same rule as web's PostAccessToggles. Non-video
          quotes can't carry a title, so the switch hides there. */}
      {!isQuoteMode && !isLiveMode && !isStageMode && !articleMode && !hasVideoOrAudio && (
        <TouchableOpacity accessible={false} onPress={() => handleToggleTitle(!showTitle)} className="flex-row items-center justify-between min-h-[48px] py-1">
          <View className="flex-row items-center">
            <Icon name="Type" size={18} color="#fff" />
            <Text className="text-white text-sm ml-3">{t("features.titleLabel")}</Text>
          </View>
          <CustomSwitch accessibilityLabel={t("features.titleLabel")}
            value={showTitle}
            onValueChange={handleToggleTitle}
          />
        </TouchableOpacity>
      )}

      {/* Community — only for the ones this account belongs to, the
          same condition web puts on its Community switch. Filing a
          post means carrying the slug as a category. */}
      {userCommunities.length > 0 && (
        <View className="py-3">
          <View className="flex-row items-center justify-between">
            <TouchableOpacity
              onPress={() => setCommunityOpen(true)}
              activeOpacity={0.7}
              className="flex-row items-center flex-1"
            >
              <Icon name="Users" size={18} color="#fff" />
              <Text className="text-white text-sm ml-3">{t("upload.community")}</Text>
            </TouchableOpacity>
            <CustomSwitch accessibilityLabel={t("upload.community")}
              value={!!selectedCommunity}
              onValueChange={(v) =>
                v ? setCommunityOpen(true) : handleClearCommunity()
              }
            />
          </View>
          {selectedCommunity && (
            <View className="flex-row flex-wrap gap-2 mt-2">
              <View className="flex-row items-center px-2 py-1 rounded-lg bg-theme-neutrals-800 border border-theme-neutrals-700">
                <Icon name="Users" size={12} color="#6F7174" />
                <Text className="text-white text-xs ml-1">
                  {selectedCommunity.name}
                </Text>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("common.remove")} onPress={handleClearCommunity} className="ml-1">
                  <Icon name="CircleX" size={14} color="#6F7174" />
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      )}

      {/* Made for kids — directly under Category and Community, as on
          web, because that is what it behaves like: in Kids Mode the
          category chips are derived from the categories kids posts
          actually carry, so this is what puts a post behind any of them.

          Far from the Mature switch at the bottom, and that distance is
          the point. Mature is last because a mis-tap there cost a
          creator the public feed; this one has the same problem
          pointing the other way, so it confirms before it arms.
          Turning it back off is free. */}
      <TouchableOpacity accessible={false}
        onPress={() => (isForKids ? setIsForKids(false) : setForKidsConfirmOpen(true))}
        activeOpacity={0.7}
        className="flex-row items-center justify-between min-h-[48px] py-1"
      >
        <View className="flex-row items-center flex-1 mr-3">
          <Icon name="Baby" size={18} color="#fff" />
          <Text className="text-white text-sm ml-3">{t("upload.madeForKids")}</Text>
          {isForKids ? (
            <Text className="text-theme-neutrals-500 text-xs ml-2 flex-1" numberOfLines={1}>
              ({t("upload.madeForKidsHint")})
            </Text>
          ) : null}
        </View>
        <CustomSwitch accessibilityLabel={t("upload.madeForKids")}
          value={isForKids}
          onValueChange={(v) => (v ? setForKidsConfirmOpen(true) : setIsForKids(false))}
        />
      </TouchableOpacity>

      {!isQuoteMode && !articleMode && DIGITAL_PURCHASES_ENABLED && (
        <MonetizationPanel
          draftScope={draftScope}
          state={monetization}
          onChange={handleMonetizationChange}
          canConfigurePpvPreview={canConfigurePpvPreview(
            !!pickedVideo,
            isLiveMode || isStageMode || visibility !== "public" || !!authUser?.isPrivate || isMature || !!contentWarning?.trim() || !!videoDestruct,
            monetization,
          )}
          postChainId={effectivePostChainId}
          onCreatePlan={() => setShowPlanForm(true)}
          canShareToGroups={!isLiveMode && !isStageMode && !scheduledDate && !dripActive}
        />
      )}

      {/* Shop — the creator's affiliate / shop link board. Tapping the
          row anywhere opens the editor, including when it is already
          on, so "add another link" is one tap rather than off-then-on. */}
      <TouchableOpacity accessible={false}
        activeOpacity={0.7}
        onPress={() => setShopSheetVisible(true)}
        className="flex-row items-center justify-between min-h-[48px] py-1"
      >
        <View className="flex-row items-center flex-1 mr-3">
          <Icon name="ShoppingBag" size={18} color="#fff" />
          <Text className="text-white text-sm ml-3">{t("upload.shop")}</Text>
          {shopRows ? (
            <Text className="text-theme-neutrals-500 text-xs ml-2 flex-1" numberOfLines={1}>
              ({shopRows}{_copy("copy.a4282e4b2298", { defaultValue: " of " })}{shopAllowance.allowance})
            </Text>
          ) : null}
        </View>
        <CustomSwitch accessibilityLabel={t("upload.shop")}
          value={shopRows > 0}
          /* Turning it on opens the editor rather than writing an
             empty board — a switch that goes green and does nothing
             reads as a bug. Off clears the board; there is no flag to
             park it behind, and a post carrying an invisible board is
             worse than picking three things again. */
          onValueChange={(next: boolean) => {
            if (next) {
              setShopSheetVisible(true);
              return;
            }
            setShopLinks([]);
            setShopListingIds([]);
          }}
        />
      </TouchableOpacity>

      {/* Mature content — the creator's own declaration. Marking it
          keeps the post off the public feeds; it still reaches
          followers, the profile and anyone with the link.

          Last row, as on web. It is the only switch here that costs a
          creator reach on a post they believe is fine, so it sits past
          the options they came to set rather than second, under the
          thumb, where a stray tap goes unnoticed. */}
      {/* Who may see / quote / reply. Each is one row with a switch:
          off is the open default, on shows the narrower choices as
          buttons underneath. Same as web's ChoiceRow. */}
      {!isLiveMode && (
        <ChoiceRow
          icon="Eye"
          label={t("postVisibility.label")}
          value={visibility}
          offValue="public"
          offLabel={t("postVisibility.public")}
          options={[
            { value: "followers", label: t("postVisibility.followers") },
            { value: "direct", label: t("postVisibility.direct") },
            // Only the author can read it. Same words as the quote setting's "Only me".
            { value: "self", label: t("quotePolicy.nobody") },
            { value: "lists", label: t("network.lists") },
          ]}
          onChange={setVisibility}
          hint={visibility === "direct" ? t("postVisibility.directHint") : undefined}
          note={visibility === "lists" && listAudience.lists.length ? listReachText : undefined}
        >
          {visibility === "lists" ? (
            <ListAudiencePicker value={listAudience} onChange={setListAudience} groups={savedLists} ready={listsReady} me={authUser?.address} />
          ) : null}
        </ChoiceRow>
      )}

      {canOfferLyrics && (
        <TouchableOpacity accessible={false} onPress={() => setAllowLyricSongs(!allowLyricSongs)} className="flex-row items-center justify-between min-h-[48px] py-1">
          <View className="flex-1 mr-3">
            <Text className="text-white text-sm">{t("musicSheet.lyrics")}</Text>
            <Text className="text-theme-neutrals-500 text-xs">
              {_copy("lyricSongs.allow", { defaultValue: "Allow others to make and post AI songs with these words, crediting you." })}
            </Text>
          </View>
          <CustomSwitch accessibilityLabel={t("musicSheet.lyrics")} value={allowLyricSongs} onValueChange={setAllowLyricSongs} />
        </TouchableOpacity>
      )}

      {!isLiveMode && visibility === "public" && (
        <ChoiceRow
          icon="Quote"
          label={t("quotePolicy.label")}
          value={quotePolicy}
          offValue="public"
          offLabel={t("quotePolicy.public")}
          options={[
            { value: "followers", label: t("quotePolicy.followers") },
            { value: "nobody", label: t("quotePolicy.nobody") },
          ]}
          onChange={setQuotePolicy}
        />
      )}

      {!isLiveMode && (
        <ChoiceRow
          icon="Reply"
          label={t("replyPolicy.label")}
          value={replyPolicy}
          offValue="public"
          offLabel={t("replyPolicy.public")}
          options={[
            { value: "followers", label: t("replyPolicy.followers") },
            { value: "following", label: t("replyPolicy.following") },
            { value: "mentioned", label: t("replyPolicy.mentioned") },
          ]}
          onChange={setReplyPolicy}
        />
      )}

      {/* License: off is all rights reserved, on offers Creative Commons.
          Starts at the account's default, same as web. */}
      {!isLiveMode && (
        <ChoiceRow
          icon="CreativeCommons"
          label={t("postLicense.label")}
          value={license}
          offValue="all-rights-reserved"
          offLabel={t("postLicense.allRightsReserved")}
          options={(Object.keys(CC_LICENSE_NAMES) as CcLicense[]).map((id) => ({ value: id, label: CC_LICENSE_NAMES[id] }))}
          onChange={(v) => setLicense(v as PostLicense)}
          hint={t(`postLicense.desc.${license}`)}
        />
      )}

      {MATURE_CONTENT_ENABLED && (
        <TouchableOpacity accessible={false} onPress={() => setIsMature(!isMature)} className="flex-row items-center justify-between min-h-[48px] py-1">
          <View className="flex-row items-center flex-1 mr-3">
            <Icon name="EyeOff" size={18} color="#fff" />
            <Text className="text-white text-sm ml-3">{t("upload.matureContent")}</Text>
            {isMature ? (
              <Text className="text-theme-neutrals-500 text-xs ml-2 flex-1" numberOfLines={1}>{_copy("copy.214371ade41e", { defaultValue: "(not shown on the public feed)" })}</Text>
            ) : null}
          </View>
          <CustomSwitch accessibilityLabel={t("upload.matureContent")} value={isMature} onValueChange={setIsMature} />
        </TouchableOpacity>
      )}
    </View>
  ) : <View style={{ height: 172 }} />;

  const MODE_ON = "text-white text-[13px] font-semibold";
  const MODE_OFF = "text-white/80 text-[13px] font-medium";
  const modeTabs = (
    <>
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !isLiveMode && !isStageMode && !articleMode }}
        onPress={() => { if (isLiveMode) handleToggleLiveMode(); setIsStageMode(false); setArticleMode(false); if (!comicMode) setShowTitle(false); }}>
        <Text className={!isLiveMode && !isStageMode && !articleMode ? MODE_ON : MODE_OFF}>{t("screens.post")}</Text>
      </TouchableOpacity>
      <Text className="text-white/40 text-xs">|</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: isLiveMode }}
        onPress={() => { setIsStageMode(false); setArticleMode(false); setComicMode(false); if (!isLiveMode) handleToggleLiveMode(); }}>
        <Text className={isLiveMode ? MODE_ON : MODE_OFF}>{t("articles.livestream")}</Text>
      </TouchableOpacity>
      {!isQuoteMode && <>
        <Text className="text-white/40 text-xs">|</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: isStageMode }} onPress={() => { if (isLiveMode) handleToggleLiveMode(); setArticleMode(false); setComicMode(false); setIsStageMode(true); setPollEnabled(false); }}>
          <Text className={isStageMode ? MODE_ON : MODE_OFF}>{t("nav.stages")}</Text>
        </TouchableOpacity>
      </>}
      <Text className="text-white/40 text-xs">|</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: articleMode }}
        onPress={() => { if (isLiveMode) handleToggleLiveMode(); setIsStageMode(false); setComicMode(false); setArticleMode(true); setShowTitle(true); setMonetization(emptyMonetization()); }}>
        <Text className={articleMode ? MODE_ON : MODE_OFF}>{t("articles.label")}</Text>
      </TouchableOpacity>
    </>
  );

  const composer = (
    // The sheet is given the whole window: its own ground goes on behind the system buttons.
    <View ref={composerRootRef} collapsable={false} className="flex-1 bg-theme-background" style={COMPOSER_SHEET ? { paddingBottom: safeBottom } : undefined}>
      <SheetFrost />
      <GestureDetector gesture={dismissPan}>
        <View className="flex-row items-center justify-center pt-2 pb-1" collapsable={false}>
          <View className="w-10 h-1 rounded-full bg-white/30" />
        </View>
      </GestureDetector>
      <View className="flex-row items-center justify-between px-4">
        <Avatar
          uri={
            avatarUri && avatarUri !== "default-avatar"
              ? avatarUri
              : undefined
          }
          size={40}
          name={authUser?.displayName}
        />
        {isQuoteMode ? (
          <Text className="flex-1 mx-3 text-white font-semibold" numberOfLines={1}>
            {_copy("copy.6570c039b004", { defaultValue: "Quote post" })}
          </Text>
        ) : (
          // Post / Livestream / Stages / Article share the top bar with the
          // avatar and the X, so the text box starts right under it.
          <View className="flex-1 mx-1 flex-row items-center justify-center flex-wrap" style={{ columnGap: 7, rowGap: 4 }}>{modeTabs}</View>
        )}

        <View className="flex-row items-center">
          <TouchableOpacity
            onPress={handleClose}
            disabled={postInFlight}
            className="w-10 h-10 items-center justify-center"
            accessibilityRole="button"
            accessibilityLabel={t("common.close")}
          >
            <Icon name="X" size={20} color="rgba(255,255,255,0.7)" />
          </TouchableOpacity>
        </View>
      </View>
      {isQuoteMode && <View className="flex-row items-center justify-center px-4 pt-2 pb-1 flex-wrap" style={{ gap: 12 }}>{modeTabs}</View>}
      <GestureDetector gesture={sheet.scroll}>
      <GestureScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={{ flexGrow: 1, paddingBottom: 16 }}
        showsVerticalScrollIndicator={false}
        onScroll={sheet.onScroll}
        scrollEventThrottle={16}
      >
        <Pressable className="flex-1" onPress={Keyboard.dismiss} accessible={false}>
        <View className="px-4 pt-1">
          {(isLiveMode || isStageMode) && (
            // One two-part switch, both halves the same size, so picking a
            // time never moves or resizes anything. The chosen time shows in
            // the "later" half instead of in a chip that popped in under it.
            <View className="mt-3">
              <View
                accessibilityRole="radiogroup"
                className="flex-row rounded-xl border border-white/15 p-1"
                style={{ height: 46, gap: 4, backgroundColor: "rgba(255,255,255,0.04)" }}
              >
                <TouchableOpacity
                  accessibilityRole="radio"
                  accessibilityState={{ selected: !composerSchedule }}
                  onPress={() => { if (isLiveMode) setLiveSettings(prev => ({ ...prev, scheduleEnabled: false, scheduledDate: null })); else setScheduledDate(null); }}
                  activeOpacity={0.8}
                  className="flex-1 flex-row items-center justify-center rounded-lg"
                  style={{ gap: 6, backgroundColor: !composerSchedule ? "rgba(255,255,255,0.14)" : "transparent" }}
                >
                  <Text className={`text-xs font-medium ${!composerSchedule ? "text-white" : "text-white/60"}`} numberOfLines={1}>{t("stages.goLiveNow")}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="radio"
                  accessibilityState={{ selected: !!composerSchedule }}
                  accessibilityLabel={composerSchedule ? t("upload.editSchedule") : scheduleTitle}
                  onPress={() => setShowScheduleSheet(true)}
                  activeOpacity={0.8}
                  className="flex-1 flex-row items-center justify-center rounded-lg"
                  style={{ gap: 6, backgroundColor: composerSchedule ? "rgba(255,255,255,0.14)" : "transparent" }}
                >
                  <Icon name="Calendar" size={14} color={composerSchedule ? "#FFFFFF" : "rgba(255,255,255,0.6)"} />
                  <Text className={`text-xs font-medium ${composerSchedule ? "text-white" : "text-white/60"}`} numberOfLines={1}>
                    {composerSchedule
                      ? composerSchedule.toLocaleString(appLocale(), { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
                      : t("upload.liveTiming.later", { defaultValue: "Schedule for later" })}
                  </Text>
                </TouchableOpacity>
              </View>
              <Text className="text-white/50 text-[11px] mt-1.5" numberOfLines={1} style={{ height: 15 }}>
                {composerSchedule
                  ? t("upload.liveTiming.laterHint", { defaultValue: "Followers get a reminder before you start." })
                  : isStageMode
                    ? ""
                    : liveGame && !liveSettings.useEncoder
                      ? t("live.screenShare.anyApp")
                      : liveSettings.screenOn && picksLiveDevices(liveSettings)
                        ? t("live.screenShare.anyApp")
                      : !liveSettings.cameraOn
                        ? liveSettings.micOn ? t("upload.liveTiming.nowHintMic") : t("goLive.selectDevice")
                        : t("upload.liveTiming.nowHint", { defaultValue: "Your camera comes on as soon as you tap Go Live." })}
              </Text>
              {isLiveMode && picksLiveDevices({ ...liveSettings, scheduleEnabled: false }, liveGame) && (
                // Dimmed, not removed, once a time is picked, so nothing below
                // moves. A scheduled live asks for its devices when it starts.
                <View className="flex-row flex-wrap mt-2" style={{ gap: 8, opacity: composerSchedule ? 0.45 : 1 }}>
                  {([
                    { key: "cameraOn", icon: "Video", label: t("goLive.camera") },
                    { key: "micOn", icon: "Mic", label: t("goLive.microphone") },
                    // One picture at a time: turning the screen on turns the camera off.
                    ...(gameScreenShareSupported() ? [{ key: "screenOn", icon: "Monitor", label: t("live.screenShare.start") }] as const : []),
                  ] as const).map(({ key, icon, label }) => (
                    <View
                      key={key}
                      className="flex-row items-center rounded-xl border border-white/15 px-3"
                      style={{ flexGrow: 1, flexShrink: 1, height: 46, gap: 8, backgroundColor: "rgba(255,255,255,0.04)" }}
                    >
                      <Icon name={icon} size={16} color="#fff" />
                      <Text className="text-white text-xs font-medium" numberOfLines={1} style={{ flexShrink: 1, marginRight: "auto" }}>{label}</Text>
                      <CustomSwitch
                        accessibilityLabel={label}
                        value={!!liveSettings[key]}
                        disabled={!!composerSchedule}
                        onValueChange={on => setLiveSettings(prev => ({ ...prev, [key]: on, ...(key !== "micOn" && on ? { [key === "cameraOn" ? "screenOn" : "cameraOn"]: false } : null) }))}
                      />
                    </View>
                  ))}
                </View>
              )}
              {isLiveMode && !composerSchedule && !!liveSettings.cameraOn && picksLiveDevices(liveSettings, liveGame) && (
                <CameraSideSwitch
                  value={liveSettings.cameraSide ?? "front"}
                  onChange={cameraSide => setLiveSettings(prev => ({ ...prev, cameraSide }))}
                />
              )}
            </View>
          )}

          {composerSchedule && !isLiveMode && !isStageMode && (
            <TouchableOpacity
              onPress={() => setShowScheduleSheet(true)}
              activeOpacity={0.7}
              className="self-end flex-row items-center gap-1.5 px-2.5 py-1 rounded-lg border border-white/15 mt-2"
              accessibilityRole="button"
              accessibilityLabel={t("upload.editSchedule")}
            >
              <Icon name="Clock" size={12} color="#D4D4D8" />
              <Text className="text-white/80 text-xs font-semibold">
                {composerSchedule.toLocaleString(appLocale(), {
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </Text>
            </TouchableOpacity>
          )}

          {/* Space my posts / One post each: where this post will land. */}
          {!isLiveMode && !isStageMode && (dripActive || (!composerSchedule && !!spacing.data?.gapMinutes)) ? (
            <TouchableOpacity
              onPress={() => setShowScheduleSheet(true)}
              activeOpacity={0.7}
              className="self-end flex-row items-center px-2.5 py-1 rounded-lg mt-2 border border-white/15"
              style={{ gap: 6 }}
              accessibilityRole="button"
              testID="post-spacing-chip"
            >
              <Icon name={dripActive ? "Layers" : "AlignLeft"} size={12} color="rgba(255,255,255,0.8)" />
              <Text className="text-xs font-semibold" style={{ color: "rgba(255,255,255,0.8)" }}>
                {dripActive
                  ? t("postSpacing.dripChip", { defaultValue: "{{count}} posts, {{gap}} apart", count: dripCount, gap: gapLabel(dripGap!, t) })
                  : spacing.data?.nextAt
                    ? t("postSpacing.chipAt", { defaultValue: "Spaced · {{time}}", time: formatClockTime(new Date(spacing.data.nextAt)) })
                    : t("postSpacing.chipNow", { defaultValue: "Spaced · now" })}
              </Text>
            </TouchableOpacity>
          ) : null}

          {crossPostOpen && visibility === "public" && !isLiveMode && !isStageMode && !articleMode && !isQuoteMode && (
            <CrossPostPicker onManage={() => setCrossPostSetupOpen(true)} />
          )}

          <View className="mt-3">
            {isLiveMode && React.createElement(require("../components/Upload/ScheduledLivestreams").default, { address: authUser?.walletAddress || authUser?.address || "" })}
            {/* Content warning: shown instead of the post until a viewer opens it. */}
            {!isLiveMode && contentWarning !== null && (
              <View className="mb-2 flex-row items-center rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                <Icon name="TriangleAlert" size={16} color="#FCD34D" />
                <TextInput
                  value={contentWarning}
                  onChangeText={setContentWarning}
                  placeholder={t("contentWarning.placeholder")}
                  placeholderTextColor="rgba(255,255,255,0.5)"
                  maxLength={CONTENT_WARNING_MAX}
                  autoFocus
                  accessibilityLabel={t("contentWarning.label")}
                  className="flex-1 ml-2 text-white text-sm"
                />
              </View>
            )}
            {isLiveMode && liveSettings.externalHls !== undefined && (
              <View className="mb-3 gap-2">
                <Text className="text-white font-semibold">{t("externalLive.source")}</Text>
                <TextInput accessibilityLabel={t("externalLive.url")} keyboardType="url" autoCapitalize="none" autoCorrect={false}
                  value={liveSettings.externalHls} onChangeText={externalHls => setLiveSettings(prev => ({ ...prev, externalHls }))}
                  placeholder="https://live.example.com" placeholderTextColor="#999"
                  className="rounded-[12px] border border-white/10 bg-white/5 p-3 text-white" />
                <Text className="text-xs text-zinc-400">{t("externalLive.hint")}</Text>
              </View>
            )}
            {showTitleInput && !articleMode && (
              <TextInput
                ref={titleRef}
                onFocus={() => { emojiFieldRef.current = "title"; startWriting(); }}
                onBlur={stopWriting}
                value={titleText}
                onChangeText={setTitleText}
                onSelectionChange={(e) => { titleSelectionRef.current = e.nativeEvent.selection; }}
                placeholder={t("features.titleLabel")}
                placeholderTextColor="#6F7174"
                maxLength={TITLE_MAX}
                blurOnSubmit={false}
                returnKeyType={isLiveMode ? "next" : "default"}
                onSubmitEditing={isLiveMode ? () => bodyInputRef.current?.focus() : undefined}
                className="text-white text-lg font-medium mb-1"
              />
            )}
            {!articleMode && <GestureDetector gesture={sheet.text}><ComposerBodyInput
              compact={!isLiveMode && !isStageMode}
              ref={bodyInputRef}
              onFocus={() => { emojiFieldRef.current = "body"; startWriting(); }}
              onBlur={() => {
                stopWriting();
                hideBodySelectionMenu();
              }}
              value={bodyText}
              onChangeText={handleBodyChange}
              onSelectionChange={(e) => {
                updateBodySelection(e.nativeEvent.selection);
                bodyMentions.handleSelectionChange(e);
                bodyAssets.handleSelectionChange(e);
              }}
              placeholder={
                isQuoteMode
                  ? t("feedCard.quoteHint")
                  : showTitleInput
                    ? t("upload.descriptionOptional")
                    : t("upload.whatsHappening")
              }
              placeholderTextColor="#6F7174"
              maxLength={DESCRIPTION_MAX}
              multiline
              blurOnSubmit={false}
              returnKeyType="default"
              className="text-white text-base"
              style={{ textAlignVertical: "top" }}
              autoFocus={!isLiveMode}
              scrollEnabled={false}
            /></GestureDetector>}
            {!articleMode && <PostFormatControls value={bodyText} inputRef={bodyInputRef}
              selectionRef={bodySelectionRef} hasSelection={bodyHasSelection}
              maxLength={DESCRIPTION_MAX} onChangeText={setBodyText} />}
            {articleMode && (
              <ArticleEditor
                look={articleUi}
                title={titleText}
                onTitleChange={setTitleText}
                titleMax={TITLE_MAX}
                body={articleBody}
                onBodyChange={setArticleBody}
                selection={articleSelection}
                onSelectionChange={setArticleSelection}
                onFormat={formatArticle}
                preview={articlePreview}
                onTogglePreview={() => setArticlePreview(v => !v)}
                summary={bodyText}
                onSummaryChange={setBodyText}
                summaryMax={DESCRIPTION_MAX}
                coverUri={articleShareImageUri}
                onPickCover={pickArticleImage}
                onOpenFreeImages={() => setFreeImagesTarget("article-cover")}
                onRemoveCover={() => setArticleCover(null)}
                onCover={setArticleCover}
                me={authUser?.walletAddress || authUser?.address || ""}
                onAddImages={addArticleImages}
                uploadingImages={articleUploads}
                onFocus={startWriting}
                onBlur={stopWriting}
              />
            )}

            {!articleMode && <DraftAssetCards text={previewText} hidden={hideAssetCards} onHiddenChange={setHideAssetCards} />}
            {!articleMode && <LinkPreviewCard text={previewText} hidden={hiddenLinkPreviews} onRemove={closeLinkPreview} />}

            {isLiveMode && (
              <View className="mt-3">
                {liveThumbnailUri ? (
                  <View className="w-full rounded-xl overflow-hidden border border-theme-neutrals-700 relative"
                    style={{ aspectRatio: 16 / 9 }}
                  >
                    <SmartImage
                      source={{ uri: liveThumbnailUri }}
                      recyclingKey={liveThumbnailUri}
                      style={{ width: "100%", height: "100%" }}
                      contentFit="cover"
                    />
                    <View className="absolute top-2 right-2 flex-row">
                      <TouchableOpacity
                        onPress={handlePickLiveThumbnail}
                        activeOpacity={0.7}
                        className="mr-2 w-8 h-8 rounded-xl dark-surface bg-black/60 items-center justify-center border border-white/10"
                        accessibilityRole="button"
                        accessibilityLabel={t("upload.changeThumbnail")}
                      >
                        <Icon name="Pencil" size={14} color="#fff" />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => setLiveThumbnailUri(null)}
                        activeOpacity={0.7}
                        className="w-8 h-8 rounded-xl dark-surface bg-black/60 items-center justify-center border border-white/10"
                        accessibilityRole="button"
                        accessibilityLabel={t("upload.removeThumbnail")}
                      >
                        <Icon name="Trash2" size={14} color="#fff" />
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <TouchableOpacity
                    onPress={handlePickLiveThumbnail}
                    className="h-32 rounded-xl border border-dashed border-theme-neutrals-700 bg-theme-neutrals-800 items-center justify-center"
                  >
                    <Icon name="Image" size={28} color="#A1A1AA" />
                    <Text className="text-theme-neutrals-400 text-xs mt-2">
                      {t("upload.addThumbnail")} <Text className="text-white/80">*</Text>
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {fileOn && postFile ? (
              <PostFileField file={postFile} onChange={setPostFile} hasCover={pickedImages.length > 0} onAddCover={() => { void handlePickMoreImages(); }} />
            ) : null}

            {!isLiveMode && !isQuoteMode && mediaMode === "images" && !attachedSound && pickedImages.length > 0 && (
              <TouchableOpacity
                onPress={() => setShowSoundPicker(true)}
                activeOpacity={0.8}
                className="mt-3 self-start bg-white/10 rounded-lg px-3 h-8 flex-row items-center"
                accessibilityRole="button"
                testID="upload-add-sound"
              >
                <Icon name="Music" size={14} color="#fff" />
                <Text className="text-white text-xs font-semibold ml-1.5">{t("copy.d14064f80f52", { defaultValue: "Add sound" })}</Text>
              </TouchableOpacity>
            )}

            {!isLiveMode && mediaMode === "images" && attachedSound && (
              <View className="mt-3 bg-white/5 rounded-lg px-3 py-2 flex-row items-center">
                <Icon name="Music" size={14} color="#A1A1AA" />
                <Text className="text-white text-xs ml-1.5 flex-1" numberOfLines={1} onPress={() => setShowSoundPicker(true)}>
                  {attachedSound.title} · {attachedSound.creator}{soundPartLabel(attachedSound.url)}
                </Text>
                <TouchableOpacity
                  onPress={clearSound}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel={t("upload.removeSound")}
                >
                  <Icon name="X" size={12} color="#A1A1AA" />
                </TouchableOpacity>
              </View>
            )}

            {!isLiveMode && mediaMode === "images" && (
              // Photos in their real shape on one side-scrolling row: tap to view,
              // Edit opens the studio, hold for alt text, replace, move and remove.
              <GestureScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                scrollEnabled={!draggedPhoto}
                style={{ marginTop: 12, marginHorizontal: -16 }}
                contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
              >
                {pickedImages.map((img, idx) => {
                  const tileW = photoTileWidth(img);
                  return (
                  <View
                    key={`img-${img.assetId || img.uri}-${idx}`}
                    style={[{ width: tileW, height: PHOTO_TILE_H }, draggedPhoto?.index === idx ? { zIndex: 20, transform: [{ translateX: draggedPhoto.x }] } : null]}
                  >
                    <View className="flex-1 rounded-xl overflow-hidden border border-theme-neutrals-700">
                      <TouchableOpacity
                        onPress={() => setFullscreenImageUri(img.uri)}
                        onLongPress={() => setPhotoMenu(idx)}
                        delayLongPress={350}
                        activeOpacity={0.9}
                        style={{ flex: 1 }}
                        accessibilityRole="button"
                        accessibilityLabel={t("upload.viewImageFullscreen")}
                        accessibilityHint={t("upload.photoHoldHint", { defaultValue: "Hold for more options" })}
                      >
                        <SmartImage
                          source={{ uri: img.uri }}
                          recyclingKey={img.uri}
                          style={{ width: "100%", height: "100%" }}
                          contentFit="cover"
                        />
                      </TouchableOpacity>
                      {/* Alt text lives in the photo editor; a GIF has none, so it keeps the pill. */}
                      {(!PhotoStudio || isGifAsset(img)) ? (
                        <AltTextPill
                          hasText={!!img.description}
                          onPress={() => setAltEditor({ kind: "image", index: idx })}
                          className="absolute top-2 left-2"
                        />
                      ) : (
                        <TouchableOpacity
                          onPress={() => handleChangeImage(idx)}
                          className="absolute top-2 left-2 w-7 h-7 rounded-lg items-center justify-center dark-surface bg-black/70"
                          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                          accessibilityRole="button"
                          accessibilityLabel={t("upload.changeImage", { index: idx + 1 })}
                        >
                          <Icon name="Upload" size={14} color="#fff" />
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        onPress={() => handleRemoveImage(idx)}
                        className="absolute top-2 right-2 w-7 h-7 rounded-lg items-center justify-center dark-surface bg-black/70"
                        hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                        accessibilityRole="button"
                        accessibilityLabel={t("upload.removeImage")}
                      >
                        <Icon name="X" size={16} color="#fff" />
                      </TouchableOpacity>
                      {/* One Edit pill opens the studio (crop, looks, adjust, draw). An
                          edit would flatten an animated GIF to one frame, so GIFs get none. */}
                      {PhotoStudio && !isGifAsset(img) && (
                        <TouchableOpacity
                          onPress={() => setImageEdit({ index: idx, tab: "crop" })}
                          className={`absolute bottom-2 right-2 flex-row items-center px-2.5 h-8 rounded-[10px] dark-surface ${img.studio ? "bg-white" : "bg-black/70"}`}
                          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                          accessibilityRole="button"
                          accessibilityLabel={t("upload.editPhoto", { defaultValue: "Edit photo {{n}}", n: idx + 1 })}
                        >
                          <Icon name="Pencil" size={13} color={img.studio ? "#000" : "#fff"} />
                          <Text style={{ color: img.studio ? "#000" : "#fff", fontSize: 12, fontWeight: "600", marginLeft: 5 }}>
                            {img.studio ? t("upload.edited", { defaultValue: "Edited" }) : t("upload.edit", { defaultValue: "Edit" })}
                          </Text>
                        </TouchableOpacity>
                      )}
                      {fileOn && idx === 0 && (
                        <View className="absolute bottom-2 left-2 px-2 rounded-lg dark-surface bg-black/70" style={{ paddingVertical: 3 }} pointerEvents="none">
                          <Text style={{ color: "#fff", fontSize: 12, fontWeight: "600" }}>{t("postFile.cover")}</Text>
                        </View>
                      )}
                      {pickedImages.length > 1 && (
                        <PhotoOrderHandle index={idx} count={pickedImages.length} slotWidth={tileW + 8}
                          onMove={movePhoto} onDrag={onPhotoDrag} />
                      )}
                    </View>
                  </View>
                  );
                })}
                {(fileOn || pickedImages.length < imageLimit) && (
                  <TouchableOpacity
                    onPress={fileOn ? () => { void handleChangeImage(0); } : handlePickMoreImages}
                    style={{ width: 96, height: PHOTO_TILE_H }}
                    className="rounded-xl border border-dashed border-theme-neutrals-700 bg-theme-neutrals-800 items-center justify-center"
                    accessibilityRole="button"
                  >
                    <Icon name={fileOn ? "Image" : "Plus"} size={26} color="#6F7174" />
                    <Text className="text-theme-neutrals-500 text-xs mt-1 text-center">
                      {fileOn ? t("postFile.changeCover") : t("dao.addMore")}
                    </Text>
                  </TouchableOpacity>
                )}
              </GestureScrollView>
            )}

            {comicMode && !isLiveMode && !pickedVideo && !pickedAudio && (
              <ComicPagesList
                pages={pickedImages}
                limit={imageLimit}
                onCaption={(index, caption) => setPickedImages(prev => prev.map((img, i) => (i === index ? { ...img, caption: caption || undefined } : img)))}
                onAlt={index => setAltEditor({ kind: "image", index })}
              />
            )}
            {comicMode && !isLiveMode && !pickedVideo && !pickedAudio && (
              <ComicBorderPicker
                value={comicBorder}
                onChange={setComicBorder}
                cover={pickedImages[0]?.uri}
                title={titleText}
              />
            )}

            {preparingPick && !pickedVideo && pickedImages.length === 0 && (
              <View testID="upload-preparing" accessibilityRole="progressbar" accessibilityLabel={t("upload.draftPreparing")}
                className="mt-3 rounded-xl border border-theme-neutrals-700 bg-theme-neutrals-800 items-center justify-center" style={{ height: 180, borderRadius: 12 }}>
                <DeHubLoader size={28} />
                <Text className="text-theme-neutrals-500 text-xs mt-2">{t("upload.draftPreparing")}</Text>
              </View>
            )}

            {!isLiveMode && mediaMode === "video" && pickedVideo && (
              <View onLayout={videoBox.onLayout}>
              <View className="mt-3 rounded-xl overflow-hidden border border-theme-neutrals-700 relative self-start" style={videoBox.style}>
                {videoPoster ? (
                  <SmartImage
                    source={{ uri: videoPoster }}
                    recyclingKey={videoPoster}
                    style={{ width: "100%", height: "100%", backgroundColor: "#111" }}
                    contentFit="contain"
                  />
                ) : (
                  <VideoView
                    player={player}
                    style={videoBox.video ?? { width: "100%", height: "100%", backgroundColor: "#111" }}
                    contentFit={videoBox.video ? "cover" : "contain"}
                    nativeControls={false}
                  />
                )}
                {/* One button. The whole preview opens the edit screen people see
                    when they first add a video: cover, trim, crop, looks, timer, alt
                    text, sound, replace and remove all live there. */}
                <VideoEditButton
                  onPress={openVideoEditor}
                  hasSound={!!attachedSound}
                  accessibilityLabel={t("upload.editVideo", { defaultValue: "Edit video" })}
                  label={t("upload.editVideo", { defaultValue: "Edit video" })}
                />
                {canMuteCameraVideo() ? (
                  <VideoSoundButton off={soundOff} busy={silencing} onPress={() => { void toggleVideoSound(); }} />
                ) : (
                  <Pressable onPress={() => setIsMuted((m) => !m)} hitSlop={10} testID="upload-video-sound"
                    accessibilityRole="button" accessibilityLabel={isMuted ? t("common.unmute") : t("common.mute")}
                    style={{ position: "absolute", top: 8, right: 8, padding: 2, zIndex: 30 }}>
                    <MediaControlIcon name={isMuted ? "VolumeX" : "Volume2"} size={20} />
                  </Pressable>
                )}
              </View>
              </View>
            )}

            {!isLiveMode && mediaMode === "video" && pickedVideo && (
              <SuggestedCovers
                uri={pickedVideo.uri}
                duration={pickedVideo.duration ? pickedVideo.duration / 1000 : undefined}
                trimStart={videoTrim?.start}
                trimEnd={videoTrim?.end}
                aspect={suggestedCoverAspect}
                coverAt={coverUri ? undefined : videoCoverAt}
                onPick={applySuggestedCover}
              />
            )}

            {!isLiveMode && !isQuoteMode && mediaMode === "video" && pickedVideo && (
              <CoverTitleTest
                uri={pickedVideo.uri}
                duration={pickedVideo.duration ? pickedVideo.duration / 1000 : undefined}
                trimStart={videoTrim?.start}
                trimEnd={videoTrim?.end}
                aspect={suggestedCoverAspect}
                cover={coverUri || thumbnailUri}
                draft={coverTest}
                onChange={setCoverTest}
                finish={finishFrame}
              />
            )}

            {!isLiveMode && mediaMode === "video" && pickedVideo && (
              <DraftVideoProgress draftKey={draftVideoKey} />
            )}

            {!isLiveMode && !isQuoteMode && mediaMode === "video" && pickedVideo && (
              <ExtraVideosStrip
                extras={extraVideos}
                onAdd={() => { void handleAddExtraVideos(); }}
                onRemove={(i) => setExtraVideos((prev) => prev.filter((_, j) => j !== i))}
                onMove={(i, step) => setExtraVideos((prev) => moveExtra(prev, i, step))}
              />
            )}


            {isAudioRecording && (
              <ThemePanel className="mt-3 rounded-xl bg-theme-neutrals-800 border border-theme-neutrals-700 p-4" style={isMinimal ? minimalFlat : undefined}>
                <View className="flex-row items-center">
                  <View className="w-2.5 h-2.5 rounded-full bg-white mr-2" />
                  <Text
                    className="text-white text-sm font-medium mr-3"
                    style={{ fontVariant: ["tabular-nums"] }}
                  >
                    {fmtRecordTime(audioRecordingElapsed)}
                  </Text>
                  <Text className="text-theme-neutrals-500 text-xs mr-1">
                    {t("upload.max60s")}
                  </Text>

                  <TouchableOpacity
                    onPress={handleCancelAudioRecording}
                    activeOpacity={0.7}
                    className="w-9 h-9 rounded-xl bg-theme-neutrals-700 items-center justify-center mr-2 ml-auto"
                    accessibilityRole="button"
                    accessibilityLabel={t("upload.discardRecording")}
                  >
                    <Icon name="Trash2" size={18} color="#F4F4F5" />
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={handleStopAudioRecording}
                    activeOpacity={0.7}
                    className="w-9 h-9 rounded-xl bg-white items-center justify-center"
                    accessibilityRole="button"
                    accessibilityLabel={t("upload.finishRecording")}
                  >
                    <Icon name="Check" size={20} color="#000" />
                  </TouchableOpacity>
                </View>

                <View className="flex-row items-end mt-3" style={{ height: 24 }}>
                  {(() => {
                    const BARS = 35;
                    const display = audioMeterBars.length >= BARS
                      ? audioMeterBars.slice(-BARS)
                      : [...Array(BARS - audioMeterBars.length).fill(0.05), ...audioMeterBars];
                    return display.map((level: number, i: number) => (
                      <View
                        key={i}
                        style={{
                          width: 2.5,
                          height: Math.max(3, level * 22),
                          borderRadius: 1.25,
                          marginRight: i < BARS - 1 ? 1.5 : 0,
                          backgroundColor: "rgba(255,255,255,0.8)",
                        }}
                      />
                    ));
                  })()}
                </View>

                <View className="h-1 bg-theme-neutrals-700 rounded-full mt-3 overflow-hidden">
                  <View
                    className="h-full rounded-full bg-white"
                    style={{ width: `${Math.min(100, (audioRecordingElapsed / MAX_AUDIO_DURATION_MS) * 100)}%` }}
                  />
                </View>
              </ThemePanel>
            )}

            {!isLiveMode && mediaMode === "audio" && pickedAudio && !isAudioRecording && (
              <ThemePanel className="mt-3 rounded-xl bg-theme-neutrals-800 border border-theme-neutrals-700 p-4" style={isMinimal ? minimalFlat : undefined}>
                <View className="flex-row items-center">
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={isAudioPreviewPlaying ? t("audioPost.pause") : t("audioPost.play")}
                    onPress={handleToggleAudioPreview}
                    activeOpacity={0.7}
                    className="w-10 h-10 rounded-xl bg-theme-neutrals-700 items-center justify-center mr-3"
                  >
                    <Icon
                      name={isAudioPreviewPlaying ? "Pause" : "Play"}
                      size={20}
                      color="#fff"
                    />
                  </TouchableOpacity>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={t("upload.uploadCover")}
                    className="w-10 h-10 rounded-xl overflow-hidden bg-theme-neutrals-700 items-center justify-center mr-3"
                    onPress={async () => {
                      try {
                        await runWithPermissions(["photos"], async () => {
                          const uri = await openCroppedImagePicker({ width: 1080, height: 1080, quality: 0.9, forceJpg: true });
                          if (uri) setCoverUri(uri);
                        });
                      } catch {
                        toastError(t("common.failedToLoad"));
                      }
                    }}
                  >
                    {audioPoster ? (
                      <SmartImage source={{ uri: audioPoster }} recyclingKey={audioPoster} style={{ width: 40, height: 40 }} contentFit="cover" />
                    ) : <Icon name="Image" size={20} color="#fff" />}
                  </TouchableOpacity>
                  <View className="flex-1">
                    <Text className="text-white text-sm font-medium" numberOfLines={1}>
                      {pickedAudio.name}
                    </Text>
                    {pickedAudio.durationMs != null && (
                      <Text className="text-theme-neutrals-400 text-xs mt-0.5">
                        {fmtRecordTime(pickedAudio.durationMs)}
                      </Text>
                    )}
                  </View>
                  <TouchableOpacity
                    onPress={handleRemoveAudio}
                    className="w-8 h-8 rounded-xl dark-surface bg-black/60 items-center justify-center"
                    hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel={t("upload.removeAudio")}
                  >
                    <Icon name="X" size={16} color="#fff" />
                  </TouchableOpacity>
                </View>
              </ThemePanel>
            )}

            {!isLiveMode && !isAudioRecording && ((mediaMode === "audio" && pickedAudio) || (mediaMode === "video" && musicVideo)) && (
              <TextInput
                value={lyrics}
                onChangeText={setLyrics}
                placeholder={t("audioPost.lyrics")}
                accessibilityLabel={t("audioPost.lyrics")}
                placeholderTextColor="#8B8D90"
                maxLength={LYRICS_MAX}
                multiline
                textAlignVertical="top"
                className="mt-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-white text-sm"
                style={{ minHeight: 64, maxHeight: 200 }}
              />
            )}

            {isQuoteMode && quotedTokenId != null && (
              <View>
                <View pointerEvents="none">
                  <QuotedPostEmbed key={quotedTokenId} quotedPost={quotedPost} quotedTokenId={quotedTokenId} />
                </View>
                <TouchableOpacity
                  onPress={handleRemoveQuoteEmbed}
                  className="self-end justify-center min-h-10 px-1"
                  accessibilityRole="button"
                >
                  <Text className="text-white/70 text-sm">{t("upload.removeQuotedPost")}</Text>
                </TouchableOpacity>
              </View>
            )}

            {!isLiveMode && !articleMode && pollEnabled && (
              <ThemePanel className="mt-3 rounded-xl bg-theme-neutrals-800 border border-theme-neutrals-700 p-4" style={isMinimal ? minimalFlat : undefined}>
                <View className="flex-row items-center justify-between mb-3">
                  <Text className="text-white font-semibold text-sm">{t("publicChat.poll")}</Text>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("common.remove")} onPress={handleTogglePoll} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                    <Icon name="X" size={16} color="#6F7174" />
                  </TouchableOpacity>
                </View>

                <TextInput
                  value={pollQuestion}
                  onChangeText={setPollQuestion}
                  placeholder={t("upload.pollQuestion")}
                  placeholderTextColor="#6F7174"
                  maxLength={200}
                  className="border border-white/10 bg-white/5 rounded-[12px] px-3 py-2.5 text-white text-sm mb-3"
                />

                {pollOptions.map((opt, idx) => (
                  <View key={idx} className="flex-row items-center mb-2">
                    <View className="flex-1 flex-row items-center border border-white/10 bg-white/5 rounded-xl px-3 py-2.5">
                      <Text className="text-theme-neutrals-500 text-xs w-4">{idx + 1}</Text>
                      <TextInput
                        value={opt}
                        onChangeText={(t) => {
                          const next = [...pollOptions];
                          next[idx] = t;
                          setPollOptions(next);
                        }}
                        placeholder={_copy("copy.c553678c42d5", { defaultValue: "Option {{value1}}", value1: idx + 1 })}
                        placeholderTextColor="#6F7174"
                        maxLength={60}
                        className="flex-1 text-white text-sm ml-2"
                      />
                    </View>
                    {pollOptions.length > 2 && (
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("common.remove")}
                        onPress={() => setPollOptions((prev) => prev.filter((_, i) => i !== idx))}
                        className="ml-2"
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      >
                        <Icon name="X" size={14} color="#6F7174" />
                      </TouchableOpacity>
                    )}
                  </View>
                ))}

                {pollOptions.length < 4 && (
                  <TouchableOpacity
                    onPress={() => setPollOptions((prev) => [...prev, ""])}
                    className="flex-row items-center px-3 py-2.5 rounded-xl border border-dashed border-theme-neutrals-600 mb-3"
                  >
                    <Icon name="Plus" size={14} color="#6F7174" />
                    <Text className="text-theme-neutrals-500 text-sm ml-2">{t("upload.addOption")}</Text>
                  </TouchableOpacity>
                )}

                <TickRow checked={pollIsMultiple} onChange={setPollIsMultiple} label={t("publicChat.multipleChoice")} />

                <Text className="text-theme-neutrals-500 text-xs mb-1.5">{t("filters.duration")}</Text>
                <PollDurationChips
                  options={[{ label: _copy("copy.fa665d95d29e", { defaultValue: "1 day" }), hours: 24 }, { label: _copy("copy.360719440e92", { defaultValue: "3 days" }), hours: 72 }, { label: _copy("copy.7f920bb639c9", { defaultValue: "7 days" }), hours: 168 }]}
                  value={pollDurationHours}
                  onChange={setPollDurationHours}
                  custom={{ label: t("earnings.custom"), daysLabel: t("composerKit.days"), hoursLabel: t("composerKit.hours") }}
                />
              </ThemePanel>
            )}

          </View>
        </View>
        </Pressable>
        {inlineOptions && (
          <View
            className="mt-4 px-4 pt-2"
            style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: articleUi.line }}
          >
            {postOptions}
          </View>
        )}
      </GestureScrollView>
      </GestureDetector>
      {/* Character count sits under the scrolling editor, not inside it, so it
          stays in view however many lines the post runs to. */}
      {/* The former 2.5rem buttons and padding used 42 points on the 14-point root. */}
      {(!isLiveMode || (translatedDraft && !postInFlight)) && <View
        className={`flex-row items-center px-4 ${isLiveMode || isStageMode ? "py-1" : "-my-[1px]"}`}
      >
        <View className={`flex-row items-center mr-auto ${!isLiveMode && !isStageMode ? "-ml-[6px]" : ""}`}>
          {!isLiveMode && !isStageMode && !activeIsUploading && (
            <TouchableOpacity
              onPress={formHasContent ? handleDraftButton : () => nav.navigate(ScreenNames.Drafts)}
              className="w-[44px] h-[44px] items-center justify-center"
              accessibilityRole="button"
              accessibilityLabel={t("settings.drafts")}
            >
              <Icon name="Save" size={18} color="rgba(255,255,255,0.7)" />
            </TouchableOpacity>
          )}
          {!isLiveMode && !isStageMode && (
            <TouchableOpacity
              onPress={() => setShowScheduleSheet(true)}
              className="w-[44px] h-[44px] items-center justify-center"
              accessibilityRole="button"
              accessibilityLabel={composerSchedule ? t("upload.editSchedule") : scheduleTitle}
            >
              <Icon name="Calendar" size={18} color={composerSchedule ? "#FFFFFF" : "rgba(255,255,255,0.7)"} />
            </TouchableOpacity>
          )}
        </View>
        {!articleMode && <>
          {translatedDraft && !postInFlight ? (
            <TranslatedDraftNote
              fromName={translatedFromName}
              onUndo={() => { setBodyText(translatedDraft.original); setDraftTranslation(null); }}
            />
          ) : null}
          {!isLiveMode && !isStageMode && !postInFlight && !isAudioRecording && !showAudioMenu && !!(authUser?.walletAddress || authUser?.address) && (
            <PostDictationButton
              key={JSON.stringify([authUser.walletAddress || authUser.address, draftScope])}
              wallet={(authUser.walletAddress || authUser.address)!}
              atLimit={bodyText.length >= DESCRIPTION_MAX}
              setText={setBodyText}
              maxChars={DESCRIPTION_MAX}
            />
          )}
          {!isLiveMode && charCounter}
        </>}
      </View>}
      {!inlineOptions && (
        <Animated.View className="border-t border-white/10" style={optionsRoomStyle}>
          <ScrollView
            contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 4 }}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {postOptions}
          </ScrollView>
        </Animated.View>
      )}

      {isLiveMode && (
        <Animated.View
          style={liveSettingsAnimStyle}
          accessibilityElementsHidden={!showLiveSettings}
          importantForAccessibility={showLiveSettings ? "auto" : "no-hide-descendants"}
        >
          <LiveSettingsPanel
            draftScope={draftScope}
            state={liveSettings}
            onChange={handleLiveSettingsChange}
          />
        </Animated.View>
      )}
      {isLiveMode ? <ReplayKeepsLine quota={postQuota} whole={effectiveShouldMint} /> : null}
      {!isLiveMode && !isStageMode && visibility === "public" ? <HomePostsWarning quota={postQuota} text={!hasMedia} /> : null}


      {/* People (@) and ticker ($) picks sit just above the toolbar, so they
          ride on top of the keyboard like the comment box's list does.
          Inside the writing area they landed below the fold, under the keys. */}
      {(bodyMentions.showSuggestions || bodyAssets.showSuggestions) && (
        <View className="px-3 pt-1">
          <MentionSuggestions
            visible={bodyMentions.showSuggestions}
            suggestions={bodyMentions.suggestions}
            onSelect={bodyMentions.selectMention}
            loading={bodyMentions.loading}
          />

          {/* Ticker picker — `$` opens tokens and stocks. Cannot be open at
              the same time as the mention list: `@` and `$` are different
              triggers at the same caret. */}
          <AssetSuggestions
            visible={bodyAssets.showSuggestions}
            suggestions={bodyAssets.suggestions}
            onSelect={bodyAssets.selectAsset}
            loading={bodyAssets.loading}
          />
        </View>
      )}

      <View className="h-px bg-white/10" />

      <Animated.View style={toolbarLiftStyle}>
      <View className="flex-row items-center justify-between px-4 py-2" style={{ zIndex: 100 }}>
        {/* Left cluster. Web sets every control on this row in a 36pt square —
            a 20pt glyph inside 8pt of padding — with the squares almost
            touching, so the whole row reads as one strip rather than six loose
            icons. The 24pt glyphs and 16pt gutters this used to carry were the
            single biggest reason the bar looked like a different app. */}
        {/* zIndex travels with the cluster: the audio menu opens upward out of
            this row, and on Android a popup that loses its stacking context to
            an intermediate view renders behind the composer. */}
        <View className="flex-row items-center" style={{ zIndex: 100, marginLeft: -8 }}>
          {/* Camera — leftmost, as on web */}
          {showCameraButton && (
            <TouchableOpacity
              onPress={handleCaptureMedia}
              activeOpacity={0.7}
              className="w-9 h-9 rounded-xl items-center justify-center mr-0.5"
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={t("upload.takePhotoOrVideo")}
            >
              <Icon name="Camera" size={20} color="#fff" />
            </TouchableOpacity>
          )}

          {/* One attach button for photos and videos — web's paperclip, which
              says "image or video" where a photo glyph only ever said photos. */}
          {showMediaButton && (
            <TouchableOpacity
              onPress={handlePickMedia}
              activeOpacity={0.7}
              className="w-9 h-9 rounded-xl items-center justify-center mr-0.5"
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={t("upload.addPhotosOrVideo")}
            >
              <Icon name="Paperclip" size={20} color="#fff" />
            </TouchableOpacity>
          )}

          {/* Audio: upload, record and sound search all live behind one button,
              the same grouping web uses for its Music popover. */}
          {showAudioButton && (
            <View className="mr-0.5" style={{ position: "relative", zIndex: 100 }}>
              <TouchableOpacity
                onPress={() => setShowAudioMenu((prev) => !prev)}
                activeOpacity={0.7}
                className="w-9 h-9 rounded-xl items-center justify-center"
                hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                style={{
                  backgroundColor:
                    pickedAudio || attachedSound ? "rgba(255,255,255,0.2)" : "transparent",
                }}
                accessibilityRole="button"
                accessibilityLabel={t("upload.audioOptions")}
              >
                <Icon name="Music" size={20} color="#fff" />
              </TouchableOpacity>

              {showAudioMenu && (
                <>
                  <Pressable
                    onPress={() => setShowAudioMenu(false)}
                    style={{
                      position: "absolute",
                      top: -1000,
                      left: -1000,
                      right: -1000,
                      bottom: -1000,
                      zIndex: 98,
                    }}
                  />
                  <View
                    className="bg-theme-neutrals-800 border border-theme-neutrals-700 rounded-xl"
                    style={{
                      position: "absolute",
                      bottom: 44,
                      left: -8,
                      zIndex: 99,
                      minWidth: 160,
                      shadowColor: "#000",
                      shadowOffset: { width: 0, height: 4 },
                      shadowOpacity: 0.4,
                      shadowRadius: 8,
                      elevation: 8,
                    }}
                  >
                    {!audioDisabled && (
                      <>
                        <TouchableOpacity
                          onPress={handlePickAudioFile}
                          activeOpacity={0.7}
                          className="flex-row items-center px-4 py-3"
                        >
                          <Icon name="CloudUpload" size={20} color="#fff" />
                          <Text className="text-white text-sm ml-3">{t("upload.uploadAudio")}</Text>
                        </TouchableOpacity>
                        <View className="h-px bg-theme-neutrals-700 mx-3" />
                        <TouchableOpacity
                          onPress={handleStartAudioRecording}
                          activeOpacity={0.7}
                          className="flex-row items-center px-4 py-3"
                        >
                          <Icon name="Mic" size={20} color="#fff" />
                          <Text className="text-white text-sm ml-3">{t("upload.recordVoice")}</Text>
                        </TouchableOpacity>
                      </>
                    )}
                    {soundtrackEnabled && (
                      <>
                        {!audioDisabled && <View className="h-px bg-theme-neutrals-700 mx-3" />}
                        <TouchableOpacity
                          onPress={() => {
                            setShowAudioMenu(false);
                            setShowSoundPicker(true);
                          }}
                          activeOpacity={0.7}
                          className="flex-row items-center px-4 py-3"
                        >
                          <Icon name="Search" size={20} color="#fff" />
                          <Text className="text-white text-sm ml-3">{t("upload.searchSounds")}</Text>
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                </>
              )}
            </View>
          )}

          {showLiveButton && (
            <TouchableOpacity
              onPress={() => {
                if (isLiveMode) {
                  handleToggleLiveMode();
                } else {
                  setShowLiveOptions(true);
                }
              }}
              activeOpacity={0.7}
              className="w-9 h-9 rounded-xl items-center justify-center mr-0.5"
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityState={{ selected: isLiveMode }}
              accessibilityRole="button"
              accessibilityLabel={isLiveMode ? t("upload.exitLiveMode") : t("upload.liveFeatures")}
            >
              <Icon name="Radio" size={20} color="#fff" />
            </TouchableOpacity>
          )}

          {/* Emoji — always available, as on web */}
          <TouchableOpacity
            onPress={() => setShowEmojiSheet(true)}
            activeOpacity={0.7}
            className="w-9 h-9 rounded-xl items-center justify-center mr-0.5"
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
            accessibilityRole="button"
            accessibilityLabel={t("upload.insertEmoji")}
          >
            <Icon name="Smile" size={20} color="#fff" />
          </TouchableOpacity>
          {showGifButton && (
            <TouchableOpacity
              onPress={() => setShowGifs(true)}
              activeOpacity={0.7}
              className="w-9 h-9 rounded-xl items-center justify-center mr-0.5"
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={t("comments.addGif")}
            >
              <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>GIF</Text>
            </TouchableOpacity>
          )}
          {(isLiveMode || isStageMode) && !activeIsUploading && (
            <TouchableOpacity
              onPress={formHasContent ? handleDraftButton : () => nav.navigate(ScreenNames.Drafts)}
              activeOpacity={0.7}
              className="w-9 h-9 rounded-xl items-center justify-center mr-0.5"
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={t("settings.drafts")}
            >
              <Icon name="Save" size={20} color="#fff" />
            </TouchableOpacity>
          )}
          {!isLiveMode && (
            <TouchableOpacity
              onPress={() => { setShowAudioMenu(false); setShowPostOptions(true); }}
              activeOpacity={0.7}
              className="w-9 h-9 rounded-xl items-center justify-center mr-0.5"
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              style={{ backgroundColor: pollEnabled || fileOn || comicMode || contentWarning !== null || crossPostCount > 0 ? "rgba(255,255,255,0.2)" : "transparent" }}
              accessibilityRole="button"
              accessibilityLabel={t("player.moreOptions")}
              accessibilityState={{ expanded: showPostOptions }}
            >
              <Icon name="Ellipsis" size={20} color="#fff" />
              {crossPostCount > 0 && (
                <View className="absolute h-4 min-w-4 rounded-full bg-white items-center justify-center px-1" style={{ top: -2, right: -2 }}>
                  <Text className="text-black font-semibold" style={{ fontSize: 10 }}>{formatCount(crossPostCount)}</Text>
                </View>
              )}
            </TouchableOpacity>
          )}

        </View>

        {/* Right cluster: the tools that act on the whole post. A post ends the
            row with its own button; live and Stage give theirs a full row below. */}
        <View className="flex-row items-center" style={{ marginRight: isLiveMode || isStageMode ? -8 : 0 }}>
          {isLiveMode && <View className="mr-2">{charCounter}</View>}
          {isLiveMode && (
            <TouchableOpacity
              onPress={toggleLiveSettings}
              activeOpacity={0.7}
              className="w-9 h-9 rounded-xl items-center justify-center mr-0.5"
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityState={{ expanded: showLiveSettings }}
              accessibilityLabel={t("upload.livestreamSettings")}
            >
              <Icon name="Settings" size={20} color="#fff" />
            </TouchableOpacity>
          )}

          <TouchableOpacity
            onPress={() => setShowEnhanceSheet(true)}
            disabled={(!bodyText.trim() && !pickedVideo) || isEnhancing}
            activeOpacity={0.7}
            className={`w-9 h-9 rounded-xl items-center justify-center ${isLiveMode || isStageMode ? "" : "mr-0.5"}`}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
            style={{ opacity: (!bodyText.trim() && !pickedVideo) || isEnhancing ? 0.5 : 1 }}
            accessibilityRole="button"
            accessibilityLabel={t("upload.enhanceText")}
          >
            {isEnhancing ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Icon name="Sparkles" size={20} color="#fff" />
            )}
          </TouchableOpacity>

          {!isQuoteMode && !isLiveMode && !isStageMode && !articleMode && !pickedAudio && !pollIsValid && canPost && !postInFlight && (
            <TouchableOpacity
              onPress={() => setShowPreview(true)}
              activeOpacity={0.7}
              className="w-9 h-9 rounded-xl items-center justify-center mr-0.5"
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={t("upload.preview.title")}
            >
              <Icon name="Eye" size={20} color="#fff" />
            </TouchableOpacity>
          )}

          {!isLiveMode && !isStageMode && (
            <TouchableOpacity
              onPress={handlePost}
              disabled={!postingChainReady || !canPost || postInFlight}
              activeOpacity={0.8}
              className="h-9 px-4 ml-1.5 rounded-[10px] items-center justify-center"
              // The slop carries the button to a target over 48pt, so the
              // most-pressed control on the screen isn't a precision tap.
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={composerSchedule ? t("upload.schedule") : t("aiChat.post")}
              style={{
                backgroundColor: canPost
                  ? (scheduledDate ? '#D4D4D8' : '#fff')
                  : 'rgba(255,255,255,0.1)',
              }}
            >
              {/* Spins from the tap, not from the queue: the wait that invited a
                  second tap happens entirely before there is a job to report on. */}
              {postInFlight ? (
                <ActivityIndicator size="small" color={canPost ? '#000' : '#6F7174'} />
              ) : (
                <Icon name={composerSchedule ? "Calendar" : "Send"} size={16} color={canPost ? '#000' : '#6F7174'} />
              )}
            </TouchableOpacity>
          )}
        </View>
      </View>

      {(isLiveMode || isStageMode) && (
        <View className="px-4 pb-2">
          {/* Stays tappable while something is missing, so the tap can say what
              (handleGoLive); it looks dimmed until ready. */}
          {composerSchedule ? (
            <PrimaryButton
              title={t("upload.schedule")}
              icon="Calendar"
              onPress={handlePost}
              loading={postInFlight}
              style={{ opacity: (isLiveMode ? canGoLive : canPost) ? 1 : 0.7 }}
            />
          ) : (
            <TouchableOpacity
              onPress={handlePost}
              disabled={postInFlight}
              activeOpacity={0.8}
              className="rounded-xl items-center justify-center"
              accessibilityRole="button"
              accessibilityLabel={t("upload.goLive")}
              style={{
                height: 44,
                borderRadius: 12,
                flexDirection: "row",
                gap: 8,
                backgroundColor: '#DC2626',
                opacity: (isLiveMode ? canGoLive : canPost) ? 1 : 0.7,
              }}
            >
              {/* White on red in every theme: the light pass would turn the words to ink. */}
              <KeepDarkScope>
                {postInFlight ? <ActivityIndicator size="small" color="#fff" /> : <Icon name="Radio" size={18} color="#fff" />}
                <Text className="font-semibold text-sm" style={{ color: '#fff' }} numberOfLines={1}>{t("upload.goLive")}</Text>
              </KeepDarkScope>
            </TouchableOpacity>
          )}
        </View>
      )}
      </Animated.View>

      {/* The sheets and drawers below are all closed on open; they mount once
          the composer is up so the first frame stays light. */}
      {sheet.extrasReady && <>
      <WhenOpened open={photoMenu !== null}>
        {() => (
          <GlassModal visible={photoMenu !== null} onClose={() => setPhotoMenu(null)} presentation="bottom" scrollable>
            {photoMenu !== null && pickedImages[photoMenu] ? (() => {
              const idx = photoMenu;
              const img = pickedImages[idx];
              const canEdit = !!PhotoStudio && !isGifAsset(img);
              const rows: { key: string; icon: IconName; label: string; run: () => void; danger?: boolean }[] = [
                ...(canEdit
                  ? [
                      { key: "edit", icon: "SlidersHorizontal" as IconName, label: t("upload.studio.looksAdjust", { defaultValue: "Looks and adjust" }), run: () => setImageEdit({ index: idx, tab: "looks" }) },
                      { key: "crop", icon: "Crop" as IconName, label: t("upload.cropRotate"), run: () => setImageEdit({ index: idx, tab: "crop" }) },
                      { key: "draw", icon: "Pencil" as IconName, label: t("upload.drawWrite"), run: () => setImageEdit({ index: idx, tab: "draw" }) },
                    ]
                  : []),
                { key: "alt", icon: "Captions" as IconName, label: img.description ? t("upload.editAltText", { defaultValue: "Edit alt text" }) : t("upload.addAltText", { defaultValue: "Add alt text" }), run: () => setAltEditor({ kind: "image", index: idx }) },
                { key: "replace", icon: "Upload" as IconName, label: t("upload.changeImage", { index: idx + 1 }), run: () => handleChangeImage(idx) },
                ...(idx > 0 ? [{ key: "left", icon: "ArrowLeft" as IconName, label: t("upload.moveEarlier", { defaultValue: "Move earlier" }), run: () => movePhoto(idx, idx - 1) }] : []),
                ...(idx < pickedImages.length - 1 ? [{ key: "right", icon: "ArrowRight" as IconName, label: t("upload.moveLater", { defaultValue: "Move later" }), run: () => movePhoto(idx, idx + 1) }] : []),
                { key: "remove", icon: "Trash2" as IconName, label: t("upload.removeImage"), run: () => handleRemoveImage(idx), danger: true },
              ];
              return (
                <View className="pt-2 pb-4">
                  <SheetTitle>{t("upload.photoN", { defaultValue: "Photo {{n}} of {{total}}", n: idx + 1, total: pickedImages.length })}</SheetTitle>
                  {rows.map((r) => (
                    <SheetRow key={r.key} icon={r.icon} label={r.label} danger={r.danger} onPress={() => { setPhotoMenu(null); r.run(); }} />
                  ))}
                </View>
              );
            })() : null}
          </GlassModal>
        )}
      </WhenOpened>

      <WhenOpened open={showPreview}>
        {() => (
          <GlassModal visible={showPreview} onClose={() => setShowPreview(false)} presentation="bottom" scrollable>
            {showPreview ? (
              <View className="pt-2 pb-4">
                <SheetTitle>{t("upload.preview.title")}</SheetTitle>
                <View pointerEvents="none" className="px-4 pt-1">
                  <FeedCard item={previewItem} isVisible={false} isAutoplayActive={false} enablePreview={false} disablePress />
                </View>
              </View>
            ) : null}
          </GlassModal>
        )}
      </WhenOpened>

      {filePickerOpen ? (
        <PostFilePicker
          first={sellFile}
          onClose={() => { setFilePickerOpen(false); setSellFile(null); }}
          onMedia={addFileAsMedia}
          onPick={(file) => {
            setFilePickerOpen(false);
            setSellFile(null);
            // Another file keeps the price already typed.
            setPostFile((was) => ({ ...file, price: was?.price ?? "" }));
          }}
        />
      ) : null}
      <WhenOpened open={showPostOptions}>
        {() => (
          <GlassModal visible={showPostOptions} onClose={() => setShowPostOptions(false)} presentation="bottom" scrollable>
            <View className="pt-2 pb-4">
              <SheetTitle>{t("player.moreOptions")}</SheetTitle>
              {takesFile && (
                <SheetRow
                  icon="File"
                  label={postFile ? t("postFile.change") : t("postFile.option")}
                  on={!!postFile}
                  onPress={() => { setShowPostOptions(false); setFilePickerOpen(true); }}
                />
              )}
              {showPollButton && (
                <SheetRow
                  icon="ChartBarBig"
                  label={t("upload.addPoll")}
                  on={pollEnabled}
                  onPress={() => { setShowPostOptions(false); handleTogglePoll(); }}
                />
              )}
              {/* Comic lives here, under Polls, rather than as a top tab. */}
              {!isLiveMode && !isStageMode && !articleMode && !pickedVideo && !pickedAudio && !pollEnabled && !fileOn && (
                <SheetRow
                  icon="BookOpen"
                  label={t("comic.tab")}
                  on={comicMode}
                  onPress={() => {
                    setShowPostOptions(false);
                    if (comicMode) { setComicMode(false); setShowTitle(false); }
                    else { setShowTitle(true); setComicMode(true); setPollEnabled(false); setMonetization(emptyMonetization()); }
                  }}
                />
              )}
              {/* Painting sits beside Comic: it paints a picture and adds it as a photo. */}
              {PaintingStudio && !isLiveMode && !isStageMode && !articleMode && !pickedVideo && !pickedAudio && pickedImages.length < imageLimit && (
                <SheetRow icon="Paintbrush" label={t("painting.title")} onPress={() => { setShowPostOptions(false); setPaintingOpen(true); }} />
              )}
              {!isLiveMode && !isStageMode && !articleMode && !pickedVideo && !pickedAudio && pickedImages.length < imageLimit && (
                <SheetRow icon="Image" label={t("freeImages.title")} onPress={() => { setShowPostOptions(false); setFreeImagesTarget("post"); }} />
              )}
              {/* NFT: opens the create / mint NFT flow. Back returns to this draft. */}
              {DIGITAL_PURCHASES_ENABLED && !isLiveMode && !isStageMode && (
                <SheetRow
                  icon={<ThemeIcon icon="nfts" size={20} />}
                  label={t("nftMarket.createNft", { defaultValue: "NFT" })}
                  opens
                  onPress={() => { setShowPostOptions(false); nav.navigate(ScreenNames.Fractions, { tab: "nfts", view: "create" }); }}
                />
              )}
              {!isLiveMode && (
                <SheetRow
                  icon="TriangleAlert"
                  label={contentWarning !== null ? t("contentWarning.remove") : t("contentWarning.add")}
                  onPress={() => { setShowPostOptions(false); setContentWarning(prev => prev === null ? "" : null); }}
                />
              )}
              {visibility === "public" && !isLiveMode && !isStageMode && !articleMode && !isQuoteMode && (
                <CrossPostRow
                  onToggle={() => { setShowPostOptions(false); setCrossPostOpen(v => !v); }}
                  onManage={() => { setShowPostOptions(false); setCrossPostSetupOpen(true); }}
                />
              )}
            </View>
          </GlassModal>
        )}
      </WhenOpened>

      <MultiPostSheet visible={crossPostSetupOpen} onClose={() => { setCrossPostSetupOpen(false); setCrossPostOpen(true); }} />

      <WhenOpened open={categoryOpen}>
        {() => (
          <CategoryDrawer
            visible={categoryOpen}
            onClose={() => setCategoryOpen(false)}
            categories={categories}
            allCategories={allCategories}
            min={CATEGORIES_MIN}
            max={CATEGORIES_MAX}
            onAdd={addCategory}
            onRemove={removeCategory}
            type="feed"
          />
        )}
      </WhenOpened>

      <WhenOpened open={communityOpen}>
        {() => (
          <CommunityDrawer
            visible={communityOpen}
            onClose={() => setCommunityOpen(false)}
            communities={userCommunities}
            selectedSlug={selectedCommunity?.slug}
            onSelect={handleSelectCommunity}
            onClear={handleClearCommunity}
          />
        )}
      </WhenOpened>

      {/*
        Live only. Posting no longer confirms anything, but going live blocks
        the screen while the stream mints and this modal is the only thing
        rendering that progress.
      */}
      <ConfirmUploadModal
        visible={showConfirm && isLiveMode}
        onClose={() => {
          if (!activeIsUploading) setShowConfirm(false);
        }}
        onConfirm={handleConfirmGoLive}
        confirmText={confirmText}
        stage={activeUploadStage}
        title={t("upload.confirmLivestream")}
      />

      <WhenOpened open={showSaveDraftModal}>
        {() => (
          <GlassModal
            visible={showSaveDraftModal}
            onClose={() => setShowSaveDraftModal(false)}
            presentation="center"
            maxHeight="40%"
          >
            <View className="p-5">
              <Text className="text-lg font-bold text-center mb-2" style={DIALOG_INK}>
                {t("drafts.saveTitle")}
              </Text>
              <Text className="text-sm text-center mb-4" style={DIALOG_MUTED}>
                {t("drafts.savePrompt")}
              </Text>
              <View style={ASK_ROW}>
                <KitButton fit variant="quiet" style={ASK_HALF} label={t("common.cancel")} onPress={() => setShowSaveDraftModal(false)} />
                <KitButton fit style={ASK_HALF} label={t("common.save")} onPress={() => void handleConfirmSaveDraft()} />
              </View>
            </View>
          </GlassModal>
        )}
      </WhenOpened>

      {/* Made for kids — confirm before arming, never before clearing.
          The three lines are the three things a creator can get wrong about
          this switch: who it adds, what it costs, and who can reply. */}
      <WhenOpened open={forKidsConfirmOpen}>
        {() => (
          <GlassModal
            visible={forKidsConfirmOpen}
            onClose={() => setForKidsConfirmOpen(false)}
            presentation="center"
            maxHeight="55%"
          >
            <View className="p-5">
              <Text className="text-lg font-bold text-center mb-3" style={DIALOG_INK}>
                {t("upload.madeForKidsConfirmTitle")}
              </Text>
              <Text className="text-sm mb-2" style={DIALOG_MUTED}>
                {t("upload.madeForKidsConfirmAudience")}
              </Text>
              <Text className="text-sm mb-2" style={DIALOG_MUTED}>
                {t("upload.madeForKidsConfirmReach")}
              </Text>
              <Text className="text-sm mb-4" style={DIALOG_MUTED}>
                {t("upload.madeForKidsConfirmComments")}
              </Text>
              <View style={ASK_ROW}>
                <KitButton fit variant="quiet" style={ASK_HALF} label={t("common.cancel")} onPress={() => setForKidsConfirmOpen(false)} />
                <KitButton
                  fit
                  style={ASK_HALF}
                  label={t("upload.madeForKidsConfirmYes")}
                  onPress={() => {
                    setIsForKids(true);
                    setForKidsConfirmOpen(false);
                  }}
                />
              </View>
            </View>
          </GlassModal>
        )}
      </WhenOpened>

      <WhenOpened open={showEnhanceSheet}>
        {() => (
          <EnhanceSheet
            visible={showEnhanceSheet}
            onClose={() => setShowEnhanceSheet(false)}
            onEnhance={handleEnhanceText}
            onGenerateContent={handleGenerateContent}
            onTranslate={handleTranslateDraft}
            videoSuggest={pickedVideo && !isLiveMode ? {
              loading: videoSuggestLoading,
              result: videoSuggestions,
              onSuggest: handleSuggestVideo,
              title: titleText,
              text: bodyText,
              onUseTitle: (s) => setTitleText(s.slice(0, TITLE_MAX)),
              // An empty draft takes the description; words already typed stay, with it below.
              onUseDescription: (d) => setBodyText((cur) => (cur.trim() ? `${cur.replace(/\s+$/, "")}\n\n${d}` : d).slice(0, DESCRIPTION_MAX)),
              onToggleHashtag: (tag) => setBodyText((cur) => (hasHashtag(cur, tag) ? withoutHashtag(cur, tag) : withHashtags(cur, [tag])).slice(0, DESCRIPTION_MAX)),
              onAddAllHashtags: (tags) => setBodyText((cur) => withHashtags(cur, tags).slice(0, DESCRIPTION_MAX)),
            } : undefined}
          />
        )}
      </WhenOpened>

      <WhenOpened open={showEmojiSheet}>
        {() => (
          <EmojiSheet
            visible={showEmojiSheet}
            onClose={() => setShowEmojiSheet(false)}
            onSelect={handleInsertEmoji}
          />
        )}
      </WhenOpened>

      <WhenOpened open={showGifs}>
        {() => <GifPicker visible={showGifs} onClose={() => setShowGifs(false)} onPick={(url) => void handleGifPick(url)} />}
      </WhenOpened>

      {/* Inside the video edit screen while it is open (its Sound tab), else here. */}
      {!(showVideoTrim && pickedVideo) && soundPickerSheet}

      {/* Live options sheet — camera, encoder or stage. Sized for three
          rows: at 35% the third sat below the fold, so adding the encoder
          route would have buried Stages the way the encoder itself was. */}
      <WhenOpened open={showLiveOptions}>
        {() => (
          <GlassModal scrollable
            visible={showLiveOptions}
            onClose={() => setShowLiveOptions(false)}
            presentation="bottom"
            maxHeight="65%"
          >
            <View className="pt-2 pb-4">
              <SheetTitle>{t("upload.liveFeaturesTitle")}</SheetTitle>
              <SheetRow
                icon="Radio"
                label={t("upload.goLive")}
                onPress={() => {
                  setShowLiveOptions(false);
                  setLiveSettings((prev) => ({ ...prev, externalHls: undefined, useEncoder: false }));
                  handleToggleLiveMode();
                }}
              />
              <SheetRow
                icon="MonitorPlay"
                label={t("upload.encoderTitle")}
                onPress={() => {
                  setShowLiveOptions(false);
                  setLiveSettings((prev) => ({ ...prev, externalHls: undefined, useEncoder: true }));
                  handleToggleLiveMode();
                }}
              />
              <SheetRow
                icon="Link"
                label={t("externalLive.own")}
                onPress={() => {
                  setShowLiveOptions(false);
                  setLiveSettings(prev => ({ ...prev, useEncoder: false, externalHls: '', scheduleEnabled: false, scheduledDate: null }));
                  handleToggleLiveMode();
                }}
              />
              <SheetRow
                icon="Mic"
                label={t("upload.joinStage")}
                opens
                onPress={() => {
                  setShowLiveOptions(false);
                  // Navigate only after this sheet has dismissed, so the push does
                  // not race the dismissal animation.
                  setTimeout(() => openStages("browse"), 250);
                }}
              />
            </View>
          </GlassModal>
        )}
      </WhenOpened>

      <WhenOpened open={showScheduleSheet}>
        {() => (
          <ScheduleSheet
            visible={showScheduleSheet}
            onClose={() => setShowScheduleSheet(false)}
            scheduledDate={composerSchedule}
            title={scheduleTitle}
            minimumMinutes={isLiveMode ? 30 : 0}
            kind={isStageMode ? "stage" : isLiveMode ? "live" : "post"}
            onSchedule={(date) => {
              if (isLiveMode) setLiveSettings(prev => ({ ...prev, scheduleEnabled: !!date, scheduledDate: date }));
              else setScheduledDate(date);
            }}
            dripCount={dripCount}
            dripGap={dripGap}
            onDripChange={setDripGap}
          />
        )}
      </WhenOpened>

      <ShopSheet
        draftScope={draftScope}
        visible={shopSheetVisible}
        onClose={() => setShopSheetVisible(false)}
        value={{ links: shopLinks, listingIds: shopListingIds }}
        onSave={(next: ShopBoardDraft) => {
          setShopLinks(next.links);
          setShopListingIds(next.listingIds);
        }}
        allowance={shopAllowance.allowance}
        tier={shopAllowance.tier}
      />

      <WhenOpened open={showDiscardModal}>
        {() => (
          <GlassModal
            visible={showDiscardModal}
            onClose={() => setShowDiscardModal(false)}
            presentation="center"
            maxHeight="45%"
            dismissible={false}
          >
            <View className="p-5">
              <Text className="text-lg font-bold text-center mb-2" style={DIALOG_INK}>
                {t("upload.discardPostTitle")}
              </Text>
              <Text className="text-sm text-center mb-4" style={DIALOG_MUTED}>
                {t("upload.discardPostBody")}
              </Text>
              <View style={ASK_STACK}>
                <KitButton fit label={t("upload.saveToDrafts")} onPress={() => void handleDiscardSaveDraft()} />
                <KitButton fit variant="quiet" label={t("upload.discard")} onPress={handleDiscard} />
                <KitButton fit variant="quiet" label={t("common.cancel")} onPress={() => setShowDiscardModal(false)} />
              </View>
            </View>
          </GlassModal>
        )}
      </WhenOpened>

      <PlanFormSheet
        visible={showPlanForm}
        onClose={() => setShowPlanForm(false)}
        onSuccess={() => {
          void queryClient.invalidateQueries({ queryKey: ["cc-creator-plans"] });
        }}
        onPublished={() => {
          setMonetization((current) => ({ ...current, subscribersEnabled: true }));
        }}
      />

      <Modal
        visible={fullscreenImageUri !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setFullscreenImageUri(null)}
      >
        <View className="flex-1 bg-black items-center justify-center">
          {fullscreenImageUri && (
            <SmartImage
              source={{ uri: fullscreenImageUri }}
              style={{ width: "100%", height: "100%" }}
              contentFit="contain"
            />
          )}
          <TouchableOpacity
            onPress={() => setFullscreenImageUri(null)}
            className="absolute top-12 right-4 w-10 h-10 rounded-xl dark-surface bg-black/70 border border-white/20 items-center justify-center"
            accessibilityRole="button"
            accessibilityLabel={t("upload.closeFullscreenImage")}
          >
            <Icon name="X" size={20} color="#fff" />
          </TouchableOpacity>
        </View>
      </Modal>


      {showVideoTrim && pickedVideo && (() => {
        const dur = pickedVideo.duration ? pickedVideo.duration / 1000 : player.duration || 0;
        return (
          <DmVideoStudio
            visible
            uri={pickedVideo.uri}
            duration={dur}
            width={pickedVideo.width || undefined}
            height={pickedVideo.height || undefined}
            size={pickedVideo.fileSize || undefined}
            options={videoEditOpts}
            onOptionsChange={(o) => {
              // A picked frame takes over from an uploaded cover picture.
              if (o.coverAt != null && o.coverAt !== videoEditOpts.coverAt) setCoverPictureDraft(null);
              setVideoEditOpts(o);
            }}
            destruct={null}
            onDestructChange={() => undefined}
            allowTimer={false}
            onlyTabs={["cover", "trim", "text", "crop", "speed", "looks", "adjust", "expire", "alt", "sound"]}
            onRemove={() => { setShowVideoTrim(false); handleRemoveVideo(); }}
            onReplace={() => {
              setShowVideoTrim(false);
              // Let the edit screen finish closing before the picker opens over it.
              setTimeout(() => { void handleChangeVideo(); }, Platform.OS === "ios" ? 450 : 0);
            }}
            sound={isQuoteMode ? undefined : {
              title: attachedSound?.title,
              creator: attachedSound?.creator,
              onPick: () => setShowSoundPicker(true),
              onClear: clearSound,
              mix: attachedSound ? soundMix(attachedSound.url) : undefined,
              onMixChange: (mix) => { if (attachedSound) selectSound({ ...attachedSound, url: withSoundMix(attachedSound.url, mix) }); },
            }}
            crop={videoCropDraft}
            onCropChange={setVideoCropDraft}
            pieces={{ ...videoPiecesDraft, onChange: setVideoPiecesDraft }}
            texts={videoTextLib ? { value: videoTextsDraft, onChange: setVideoTextsDraft } : undefined}
            initialTab="cover"
            colour={videoColourDraft}
            onColourChange={setVideoColourDraft}
            postTimer={{ value: videoDestructDraft, onChange: setVideoDestructDraft }}
            alt={{ value: videoAltDraft, onChange: setVideoAltDraft }}
            coverPictureUri={coverPictureDraft}
            onUploadCover={async () => {
              try {
                await runWithPermissions(["photos"], async () => {
                  const picked = await openCroppedImagePicker({ width: 640, height: 360, quality: 0.9, forceJpg: true });
                  if (picked) { setCoverPictureDraft(picked); setVideoEditOpts((o) => ({ ...o, coverAt: undefined })); }
                });
              } catch (err) {
                console.error("[UploadScreen] cover image pick error:", err);
              }
            }}
            onClose={() => setShowVideoTrim(false)}
            onConfirm={async () => {
              // Capture only the confirmed time. Earlier scrub gestures and Cancel
              // must never write a different frame into the draft.
              const request = ++pendingFrame.current;
              const at = videoEditOpts.coverAt;
              let raw = rawThumbRef.current;
              if (!coverPictureDraft && at != null && (at !== videoCoverAt || !raw || coverUri)) {
                const time = Math.max(0, Math.min(Math.floor(at * 1000), Math.ceil(dur * 1000) - 1));
                const frame = await VideoThumbnails.getThumbnailAsync(pickedVideo.uri, { time, quality: 0.9 }).catch(() => null);
                if (request !== pendingFrame.current) return;
                if (!frame) {
                  toastError(t("upload.coverFrameFailed", { defaultValue: "Couldn’t load that frame. Try choosing it again." }));
                  return;
                }
                raw = frame.uri;
                rawThumbRef.current = raw;
              }
              const revision = raw || at != null ? ++coverRevision.current : coverRevision.current;
              // Split / Delete: the kept pieces, and the trim that holds them.
              const plan = keepPlan(videoEditOpts.trimStart ?? 0, videoEditOpts.trimEnd ?? dur, videoPiecesDraft.splits, videoPiecesDraft.dropped);
              const start = plan.trimStart;
              const end = plan.trimEnd;
              const whole = start < 0.05 && dur - end < 0.05;
              const texts = cleanVideoTexts(videoTextsDraft);
              setVideoTrim(whole ? null : { start, end });
              setVideoCoverAt(videoEditOpts.coverAt);
              const edits: PostVideoEdits = {
                mirror: videoEditOpts.mirror || undefined,
                rotate: (videoEditOpts.rotate || undefined) as PostVideoEdits["rotate"],
                look: videoColourDraft.look && videoColourDraft.look !== "normal" ? videoColourDraft.look : undefined,
                strength: videoColourDraft.strength,
                adjust: videoColourDraft.adjust,
                crop: videoCropDraft.rect,
                cropRatio: videoCropDraft.rect ? videoCropDraft.ratio : undefined,
                speed: videoEditOpts.speed && videoEditOpts.speed !== 1 ? videoEditOpts.speed : undefined,
                splits: videoPiecesDraft.splits?.length ? videoPiecesDraft.splits : undefined,
                dropped: videoPiecesDraft.splits?.length ? videoPiecesDraft.dropped : undefined,
                keep: plan.keep,
                texts,
                textAspect: texts ? finishedAspect(pickedVideo.width || 9, pickedVideo.height || 16, videoEditOpts.rotate, videoCropDraft.rect) : undefined,
              };
              const keep = videoEditsPayload(edits) ? edits : null;
              setVideoEdits(hasVideoEdits(edits) ? edits : null);
              // The words go up as a see-through picture the server lays over the video.
              if (texts && videoTextLib) {
                void videoTextLib.renderVideoTextOverlay(texts, edits.textAspect ?? 9 / 16)
                  .then((file) => { if (file) setVideoEdits((cur) => (cur && cur.texts === texts ? { ...cur, overlayUri: file.uri } : cur)); })
                  .catch(() => undefined);
              }
              setVideoDestruct(videoDestructDraft);
              const description = videoAltDraft.trim() || undefined;
              setPickedVideo((prev) => (prev ? { ...prev, description } : prev));
              setCoverUri(coverPictureDraft);
              if (!coverPictureDraft && raw) setThumbnailUri(raw);
              setShowVideoTrim(false);
              // The cover shows the edits too: paint them on the plain frame.
              if (!coverPictureDraft && raw && keep && studioPaintLib) {
                const base = studioPaintLib.defaultEdits();
                const e = keep ?? {};
                void studioPaintLib.bakeStudio(raw, {
                  ...base,
                  crop: { ...base.crop, quarter: (e.rotate ?? 0) / 90, flipX: !!e.mirror, ...(e.crop ? { ratio: "free" as const, rect: e.crop } : null) },
                  lookId: e.look ?? "normal",
                  strength: e.strength ?? 100,
                  adjust: e.adjust ?? base.adjust,
                }, "image/jpeg").then((r) => {
                  if (revision !== coverRevision.current) return;
                  bakedThumbs.current.add(r.uri);
                  setThumbnailUri(r.uri);
                }).catch(() => undefined);
              }
            }}
          >
            {soundPickerSheet}
          </DmVideoStudio>
        );
      })()}
      <FreeImagesSheet
        visible={freeImagesTarget !== null}
        onClose={() => setFreeImagesTarget(null)}
        initialQuery={freeImagesTarget === "post" ? bodyText : titleText}
        forArticleCover={freeImagesTarget === "article-cover"}
        onPick={handleFreeImagePick}
      />
      {PaintingStudio && paintingOpen && (
        <PaintingStudio onClose={() => setPaintingOpen(false)} onDone={handlePaintingDone} />
      )}
      {PhotoStudio && imageEdit && pickedImages[imageEdit.index] && (() => {
        // GIFs stay out: drawing one flattens it to a single frame.
        const editable = pickedImages.map((img, i) => ({ img, i })).filter(({ img }) => !isGifAsset(img));
        const start = Math.max(0, editable.findIndex(({ i }) => i === imageEdit.index));
        return (
          <PhotoStudio
            photos={editable.map(({ img }) => ({ baseUri: img.editBaseUri ?? img.uri, mimeType: img.mimeType, edits: img.studio }))}
            startIndex={start}
            startTab={imageEdit.tab}
            descriptions={editable.map(({ img }) => img.description ?? "")}
            onDescriptions={(d) => setPickedImages((prev) => prev.map((img, i) => {
              const k = editable.findIndex((e) => e.i === i);
              return k >= 0 ? { ...img, description: d[k] || undefined } : img;
            }))}
            onClose={() => setImageEdit(null)}
            onDone={(results) => handleStudioDone(results.map((r) => ({ ...r, index: editable[r.index].i })))}
          />
        );
      })()}

      {altShown && (
        <AltTextSheet
          visible={!!altEditor}
          onClose={() => setAltEditor(null)}
          kind={altShown.kind}
          previewUri={altShown.kind === "image" ? pickedImages[altShown.index]?.uri : undefined}
          initial={altShown.kind === "image" ? pickedImages[altShown.index]?.description : pickedVideo?.description}
          onSave={(text) => {
            const description = text || undefined;
            if (altShown.kind === "video") {
              setPickedVideo(prev => (prev ? { ...prev, description } : prev));
            } else {
              const index = altShown.index;
              setPickedImages(prev => prev.map((img, i) => (i === index ? { ...img, description } : img)));
            }
          }}
        />
      )}
      </>}
    </View>
  );

  perfMark("upload:jsx-done");
  if (!COMPOSER_SHEET) return composer;
  return (
    <View style={{ flex: 1 }}>
      <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#000" }, sheet.dimStyle]} />
      <GestureDetector gesture={sheet.sheetPan}>
        <Animated.View style={[{ flex: 1, marginTop: safeTop, borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: "hidden", borderTopWidth: 1, borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.14)" }, sheet.sheetStyle]}>{composer}</Animated.View>
      </GestureDetector>
    </View>
  );
}
