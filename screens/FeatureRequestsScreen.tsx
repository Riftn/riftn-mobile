import { CharCount } from "../components/ui/CharCount";
import { Modal as NightOfficeModal } from "react-native";
import type * as DeskSpeechModule from "expo-speech";
import { speechAvailable as deskSpeechAvailable } from "../hooks/useVoiceDub";
import { WebView as NightOffice } from "react-native-webview";
import { MenuViewport } from "../components/Chat/MenuViewport";
import { usePanelScrollEvents } from "../hooks/useFeedScrollLifecycle";
import ThemePanel from '../components/ui/ThemePanel';
import { FrostCard } from '../components/theme/CardFrost';
import RequestComments from '../components/FeatureRequests/RequestComments';
import RequestVideoEditor from '../components/FeatureRequests/RequestVideoEditor';
import { openMessageReport } from '../components/common/MessageReportHost';
import { useTranslation as _useCopy } from 'react-i18next';
import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
import { SEARCH_INPUT_CLEAR, useSearchFieldMaterial } from '../hooks/useSearchFieldMaterial';
/**
 * FeatureRequestsScreen
 * =====================
 * Native port of the web FeaturesPage (/app/features), laid out to match what
 * that page renders at a 375pt viewport: one dark bento holding the title,
 * search, the Requests / Shipping / Shipped tabs, the category pills and the
 * sort tabs — then a list of cards below it.
 *
 * Sizes here are the measured web values, not eyeballed: bento 16pt padding /
 * 16pt radius, search 40pt tall, tab strip 48pt with 40pt tabs, chips 32pt tall
 * at 12pt horizontal padding, cards 12pt padding on a rgba(255,255,255,0.03)
 * fill with a rgba(255,255,255,0.12) hairline.
 *
 * Chips keep their natural size in a scrolling strip. The status tabs share
 * a single row, letting longer translations use more of the available space.
 *
 * Not ported from web: the Bookmark / Tips /
 * Post-info actions in the shared post ActionBar — none of them have a
 * feature-request row behind them, so they would ship as dead buttons.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TouchableOpacity,
  FlatList,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
  Dimensions,
  Keyboard,
  type LayoutChangeEvent,
} from "react-native";
import { ClientSource } from "./ClientSource";
import { BuildActivity } from './BuildActivity';
import ShareToDmSheet from "../components/DM/ShareToDmSheet";
import { shareWithRef } from "../libs/shareRef";
import { isAuthorBlocked, useBlockedAuthorsVersion } from "../libs/blocked-authors";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import SkeletonBlock from "../components/Feed/SkeletonBlock";
import { skeletonFill } from "../libs/skeleton-fill";
import { avatarRadius } from "../libs/avatar-shape";
import { useRouteBusy } from "../context/RouteBusyContext";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { mixWhileSilent } from "../libs/videoAudioMixing";
import * as ImagePicker from "expo-image-picker";
import { captureVideoCover } from "../libs/videoCover";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { getAccountSummaries } from "../services/user.service";
import { useNavigation, useRoute } from "@react-navigation/native";
import Icon from "../components/ui/Icon";
import PrimaryButton from "../components/ui/PrimaryButton";
import AccentButtonGradient from "../components/ui/AccentButtonGradient";
import CustomSwitch from "../components/ui/CustomSwitch";
import Avatar from "../components/common/Avatar";
import { TopBuildersCard, TopBuildersProvider } from "../components/FeatureRequests/TopBuilders";
import GlassModal from "../components/ui/GlassModal";
import GlassTipSheet from "../components/Tip/GlassTipSheet";
import { TipGemIcon } from "../components/Home/TipGemIcon";
import { useRequestTips } from "../hooks/useRequestTips";
import BuildPersonPicker from "../components/FeatureRequests/BuildPersonPicker";
import { runWithPermissions } from "../libs/permissions.util";
import { toastWarning } from "../libs/toast";
import { useComposeTranslate, languageLabel } from "../hooks/useComposeTranslate";
import LanguageSelectModal from "../components/Settings/LanguageSelectModal";
import type { DraftSetter } from "../hooks/useDraftState";
import { localFileSize } from "../libs/storage-upload";
import { requestCommentScroll, featureInputScrollOffset, postedCommentShift, promptSection, featurePromptFields, FEATURE_PROMPT_MAX_LENGTH as DESC_MAX } from "../libs/feature-prompt";
import { optionalSkia } from "../libs/skia";
import type { StudioEdits } from "../components/Upload/studioPaint";
import { theme } from "../theme";
import { FIELD_TEXT } from "../theme/inputs";
import { getAvatarUrl } from "../libs/misc";
import { formatCompactNumber } from "../libs";
import { useUser, useAuthState } from "../context/AuthContext";
import { getAuthToken } from "../libs/auth.utils";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import { useAppTheme } from "../context/ThemeContext";
import { useMetaGrey } from "../theme/metaGrey";
import { useFlatStyles } from "../components/page/openPage";
import { themePageIcon } from "../theme/pageIcons";
import ScreenHeader from '../components/ScreenHeader';
import { PageTabs } from '../components/page/PageKit';
import NavPillSurface from '../components/ui/NavPillSurface';
import {
  MINIMAL_TAB_TEXT,
  MINIMAL_TAB_TEXT_ACTIVE,
  minimalRow,
  minimalTabActive,
  minimalTabStrip,
} from "../theme/minimal";
import { ScreenNames } from "../navigation/ScreenNames";
import { useCanGoBack } from "../hooks/useCanGoBack";
import { useSelfLiftingComposer } from "../hooks/useComposerKeyboard";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import { useNoPageSwipeWhileTyping } from "../hooks/useNoPageSwipeWhileTyping";
import { useTranslation } from "react-i18next";
import { useTranslation as useAutoTranslate } from "../hooks/useTranslation";
import TranslateButton from "../components/ui/TranslateButton";
import type { TFunction } from "i18next";
import {
  useBoardRefresh,
  useFeatureRequests,
  useFeatureRequest,
  useShippedFeatures,
  useInProgressFeatures,
  useOptionFeatures,
  useNotFeasibleFeatures,
  useFeatureCounts,
  useUserVotes,
  useVoteFeatureRequest,
  useSubmitFeatureRequest,
  useSetFeaturePrivate,
  usePrivateFeatureRequests,
  useEditFeatureRequest,
  useDeleteFeatureRequest,
  useSetFeatureStatus,
  isFeatureStatusEditor,
  useFeatureDeviceInfoIds,
  useSavedFeatureRows,
  featureAttachments,
  isVideoAttachment,
  MAX_FEATURE_ATTACHMENTS,
  MAX_FEATURE_ATTACHMENT_BYTES,
  type FeatureAttachment,
  CATEGORY_LABELS,
  STATUS_LABELS,
  type FeatureCategory,
  type FeatureRequest,
  type FeatureSort,
  type FeatureStatus,
} from "../hooks/useFeatureRequests";
import { featureRequestList } from "../libs/feature-request-list";
import { useSavedFeatureRequests } from "../libs/saved-feature-requests";
import { Collapsible, CollapsibleChevron } from "../components/ui/Collapsible";
import DeviceInfoPanel from "../components/FeatureRequests/DeviceInfoPanel";
import { usePromptExpansion } from "../hooks/usePromptExpansion";
import HoldToTalkButton from "../components/FeatureRequests/HoldToTalkButton";
import RequestStatusRow from "../components/FeatureRequests/RequestStatusRow";
import { useOpenSignIn } from "../hooks/useOpenSignIn";

import { formatCount } from '../libs/format-count';
import { BoldText } from "../libs/bold-markup";
import { personHandle, someone } from "../libs/person-name";
import { PAGE_LEAD } from "../libs/pageLead";
import { PUT_AWAY } from "../libs/put-away";
import { usePersonHandle } from "../hooks/usePersonName";
import { wallRows } from "../components/common/RowWall";
import { OnPaneContext } from "../components/page/openPage";
import { SceneGlass, useTilePane } from "../components/page/tileGlass";
const TITLE_MAX = 100;
const DEVICE_MAX = 300;

const NO_ROWS: FeatureRequest[] = [];
type PageTab = "requests" | "options" | "shipping" | "shipped";

/**
 * The last chip on the Requests tab, after "Other": requests the board owners
 * ruled out. A status view, not a category, so it swaps the open list for the
 * Not feasible one and disappears on the other tabs. Mirrors web.
 */
const NOT_FEASIBLE = "not_feasible" as const;
type CategoryChip = FeatureCategory | "all" | typeof NOT_FEASIBLE;



const SORTS: { key: FeatureSort; labelKey: string }[] = [
  { key: "most_voted", labelKey: "features.mostVoted" },
  { key: "newest", labelKey: "features.newest" },
];

const CATEGORY_I18N: Record<FeatureCategory, string> = {
  ui_ux: "features.uiUx",
  performance: "features.performance",
  new_feature: "features.newFeature",
  bug_fix: "features.bugFix",
  integration: "features.integration",
  other: "features.other",
};

const CATEGORY_KEYS = Object.keys(CATEGORY_LABELS) as FeatureCategory[];
const FILTER_GAP = 4;

// Leave the first overflowing filter just beyond the viewport. Measure the
// translated labels themselves so changing text size or author works too.
function usePromptStrip(enabled: boolean, showSorts: boolean) {
  const [widths, setWidths] = useState<Record<string, number>>({});
  const measure = (key: string) => ({ nativeEvent }: LayoutChangeEvent) => {
    const width = nativeEvent.layout.width;
    setWidths(old => old[key] === width ? old : { ...old, [key]: width });
  };
  let remaining = widths.viewport;
  let edge: string | undefined;
  const keys = showSorts ? [...SORTS.map(sort => sort.key), "divider"] : [];
  if (enabled && remaining) {
    for (const key of [...keys, "all", ...CATEGORY_KEYS, NOT_FEASIBLE]) {
      if (widths[key] == null || remaining <= 0) break;
      if (widths[key] > remaining) {
        // A single oversized control must still be scrollable from its start.
        if (remaining < widths.viewport) edge = key;
        break;
      }
      remaining -= widths[key] + FILTER_GAP;
    }
  }
  return {
    measure,
    viewport: enabled ? widths.viewport : undefined,
    inset: (key: string) => key === edge ? { marginStart: remaining } : undefined,
  };
}

/**
 * Rows predate the current category set, so a stored value can be one this
 * build has never heard of. Fall back to `other` rather than handing `t()` an
 * undefined key.
 */
function categoryLabel(t: TFunction, category: FeatureCategory): string {
  const key = CATEGORY_I18N[category] ?? CATEGORY_I18N.other;
  return t(key, CATEGORY_LABELS[category] ?? CATEGORY_LABELS.other);
}

function timeAgo(iso: string, t: TFunction): string {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return t("features.justNow");
  const m = Math.floor(s / 60);
  if (m < 60) return t("features.minutesAgo", { count: m });
  const h = Math.floor(m / 60);
  if (h < 24) return t("features.hoursAgo", { count: h });
  const d = Math.floor(h / 24);
  if (d < 30) return t("features.daysAgo", { count: d });
  return t("features.monthsAgo", { count: Math.floor(d / 30) });
}


// ── Attachments ─────────────────────────────────────────────────────────────

/**
 * A request's attachments: one fills the card, several tile two-up so a
 * multi-screenshot bug report stays scannable. Mirrors web's FeatureAttachments.
 */
const Attachments: React.FC<{ feature: FeatureRequest }> = ({ feature }) => {
  const urls = featureAttachments(feature);
  const { width } = useWindowDimensions();
  const navigation = useNavigation<any>();
  const look = useAppTheme();
  // Dark stays a dark well; on a light page that was a grey slab.
  const well = look.isLight ? { backgroundColor: skeletonFill(look, "panel") } : null;
  if (urls.length === 0) return null;

  // Card is screen − 16 (page gutters) − 24 (card padding); two-up splits it.
  const tile = (width - 40 - 6) / 2;
  // Screenshots open full screen; videos play where they are.
  const images = urls.filter(u => !isVideoAttachment(u));
  const openImage = (url: string) => navigation.navigate(ScreenNames.ImageViewer, {
    images, galleryKey: `request-${feature.id}`, initialIndex: Math.max(0, images.indexOf(url)),
  });
  const media = (url: string, fit: "contain" | "cover", badge: number) => isVideoAttachment(url)
    ? <RequestVideo url={url} badge={badge} />
    : (
      <Pressable onPress={() => openImage(url)} style={StyleSheet.absoluteFill} accessibilityRole="imagebutton">
        <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit={fit} transition={200} />
      </Pressable>
    );

  if (urls.length === 1) {
    return <View style={[styles.mediaSingle, well]}>{media(urls[0], "contain", 16)}</View>;
  }

  return (
    <View style={styles.mediaGrid}>
      {urls.map((url) => (
        <View key={url} style={[styles.mediaTile, well, { width: tile, height: tile * 0.5625 }]}>
          {media(url, "cover", 14)}
        </View>
      ))}
    </View>
  );
};

/**
 * A video attached to a request. It used to be handed to the image view,
 * which can't draw a video, so it showed black and never played. No player
 * is made on the board itself, so a long board doesn't open one per video.
 */
const RequestVideo: React.FC<{ url: string; badge: number }> = ({ url, badge }) => {
  const navigation = useNavigation<any>();
  // Tiles are small, so a tap opens the clip full screen with the normal
  // player controls; closing it lands back on the same card.
  const open = () => navigation.navigate(ScreenNames.FullscreenVideo, { videoUrl: url, downloadUrl: url, startTime: 0, noShorts: true });
  return (
    <Pressable onPress={open} style={StyleSheet.absoluteFill} accessibilityRole="button">
      <View className="dark-surface" style={styles.playBadge}>
        <Icon name="Play" size={badge} color="#FFFFFF" />
      </View>
    </Pressable>
  );
};

const RequestVideoPlayer: React.FC<{ url: string }> = ({ url }) => {
  const player = useVideoPlayer(url, p => { mixWhileSilent(p); p.play(); });
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls />;
};

/**
 * A video picked into the request composer. The image view can't draw a
 * video, so the tile stayed blank; this shows a real frame from the clip and
 * plays it in place on tap, so the poster can check what they're sending.
 */
const PromptVideoPreview: React.FC<{ uri: string }> = ({ uri }) => {
  const [cover, setCover] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    let alive = true;
    setCover(null);
    captureVideoCover(uri, 0.5).then((frame) => { if (alive) setCover(frame); }).catch(() => {});
    return () => { alive = false; };
  }, [uri]);
  if (playing) return <RequestVideoPlayer url={uri} />;
  return (
    <Pressable onPress={() => setPlaying(true)} style={StyleSheet.absoluteFill} accessibilityRole="button">
      {cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" /> : <View style={[StyleSheet.absoluteFill, styles.promptVideoBlank]} />}
      <View className="dark-surface" style={styles.promptPlay}>
        <Icon name="Play" size={14} color="#FFFFFF" />
      </View>
    </Pressable>
  );
};

/** Requests on their way, in the shape of the cards that replace them. */
const BoardSkeleton: React.FC<{ count?: number; below?: boolean }> = ({ count = 3, below = false }) => {
  useRouteBusy(!below);
  const { skin } = useAppTheme();
  const flatCard = useFlatStyles().row;
  return (
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.boardSkeleton}>
      {Array.from({ length: count }, (_, i) => (
        <FrostCard key={i} style={[styles.card, skin?.card, flatCard && styles.minimalCard]}>
          <View style={styles.cardHead}>
            <SkeletonBlock style={{ width: 36, height: 36, borderRadius: avatarRadius(36) }} />
            <View style={{ flex: 1, gap: 6 }}>
              <SkeletonBlock style={{ width: "40%", height: 12 }} />
              <SkeletonBlock style={{ width: "28%", height: 10 }} />
            </View>
          </View>
          <View style={{ gap: 9, paddingTop: 10 }}>
            <SkeletonBlock style={{ width: "70%", height: 12 }} />
            <SkeletonBlock style={{ width: "92%", height: 12 }} />
            <SkeletonBlock style={{ width: "56%", height: 12 }} />
          </View>
          <View style={[styles.actionRow, { paddingTop: 16 }]}>
            {[32, 20, 32, 32].map((width, n) => <SkeletonBlock key={n} style={{ width, height: 16 }} />)}
          </View>
        </FrostCard>
      ))}
    </View>
  );
};

// ── Card ────────────────────────────────────────────────────────────────────

const ActionButton: React.FC<{
  icon: React.ComponentProps<typeof Icon>["name"];
  label: string;
  count?: number;
  active?: boolean;
  onPress: () => void;
}> = ({ icon, label, count, active, onPress }) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={count === undefined ? label : `${label}, ${formatCount(count)}`}
    accessibilityState={active === undefined ? undefined : { selected: active }}
    // Vertical slop takes the 18pt icon to a 44pt tap height without changing
    // layout; horizontal stays small so neighbouring buttons don't steal taps.
    hitSlop={{ top: 13, bottom: 13, left: 6, right: 6 }}
    style={styles.actionBtn}
  >
    <Icon
      name={icon}
      size={18}
      color={active ? "#FFFFFF" : "#A1A1AA"}
      fill={active ? "#FFFFFF" : undefined}
      strokeWidth={active ? 2.4 : 1.8}
    />
    {count !== undefined && (
      <Text style={[styles.actionCount, active && { color: "#FFFFFF" }]}>
        {formatCompactNumber(count)}
      </Text>
    )}
  </Pressable>
);


const FeatureCard: React.FC<{
  feature: FeatureRequest;
  authorDisplayName?: string | null;
  /** The name is still on its way: its line waits empty instead of showing the handle first. */
  nameLoading?: boolean;
  myVote: number | undefined;
  onVote: (voteType: 1 | -1) => void;
  isAuthed: boolean;
  /** Open the thread on mount — set by a comment notification's deep link. */
  defaultCommentsOpen?: boolean;
  /** The comment a notification pointed at — ringed in the thread. */
  highlightCommentId?: string | null;
  onHighlightMeasured?: (windowY: number, height: number) => void;
  /** Where the comment just posted landed, so the list can show it. */
  onPostedMeasured?: (windowY: number, height: number) => void;
  /** On Options anyone may answer, so every card gets the button. */
  offerPick?: boolean;
}> = ({ feature, authorDisplayName, nameLoading = false, myVote, onVote, isAuthed, defaultCommentsOpen = false, highlightCommentId, onHighlightMeasured, onPostedMeasured, offerPick = false }) => {
  const { t } = useTranslation();
  const { isSaved, toggle: toggleSaved } = useSavedFeatureRequests();
  const saved = isSaved(feature.id);
  const { isMinimal, skin, colors, theme } = useAppTheme();
  const metaGrey = useMetaGrey();
  // The usual grey sinks into the Winter picture behind the card.
  const cardIcon = theme === "winter" ? metaGrey : "#808089";
  const flatCard = useFlatStyles().row;
  const user = useUser() as any;
  const { showUserProfile } = useUserProfileSheet();
  const [showComments, setShowComments] = useState(defaultCommentsOpen);
  const [editing, setEditing] = useState(false);
  const { tips, waiting: tipsWaiting, addTip } = useRequestTips(feature.id, feature.author_wallet_address);
  const [tipOpen, setTipOpen] = useState(false);
  // Bumps on each tip sent from here, replaying the gem's swirl.
  const [tipBurst, setTipBurst] = useState(0);
  const openSignIn = useOpenSignIn();

  const editMutation = useEditFeatureRequest();
  const deleteMutation = useDeleteFeatureRequest();

  const myWallet: string = (user?.walletAddress || user?.address || "").toLowerCase();
  const isAuthor = !!myWallet && myWallet === feature.author_wallet_address.toLowerCase();
  // Choices from @assistant nobody has answered yet: the poster gets a nudge.
  const { data: optionRows } = useOptionFeatures();
  const awaitingPick = (offerPick || isAuthor) && !!optionRows?.some((row) => row.id === feature.id);
  // The board's owners can move anyone's request to Queued or Shipped.
  const canSetStatus = isFeatureStatusEditor(myWallet);
  const { data: deviceInfoIds } = useFeatureDeviceInfoIds();
  const hasDeviceInfo = canSetStatus && !!deviceInfoIds?.has(feature.id);
  const statusMutation = useSetFeatureStatus();
  const privacyMutation = useSetFeaturePrivate();

  const displayName = authorDisplayName?.trim();
  const handle = usePersonHandle(feature.author_wallet_address, { username: feature.author_username });

  const [editTitle, setEditTitle] = useSurfaceDraft("screens/FeatureRequestsScreen.tsx:editTitle", feature.title, feature.id);
  const [editDescription, setEditDescription] = useSurfaceDraft("screens/FeatureRequestsScreen.tsx:editDescription", feature.description, feature.id);
  // A saved request may also include the optional Device & OS line.
  const editDescriptionLimit = Math.max(DESC_MAX, feature.description.length);
  const [editCategory, setEditCategory] = useState<FeatureCategory>(feature.category);
  // Attachments while editing: the saved ones still kept, plus new picks.
  const [editKeep, setEditKeep] = useState<string[]>(() => featureAttachments(feature));
  const [editNew, setEditNew] = useState<FeatureAttachment[]>([]);
  // Who sees it, changeable while editing too (Requests 1f66279c).
  const [editPrivate, setEditPrivate] = useState(!!feature.is_private);
  const editCount = editKeep.length + editNew.length;
  const pickEditMedia = useCallback(async () => {
    if (editMutation.isPending || editCount >= MAX_FEATURE_ATTACHMENTS) return;
    await runWithPermissions(["photos"], async () => {
      const pick = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images", "videos"], quality: 0.85,
        allowsMultipleSelection: true, selectionLimit: MAX_FEATURE_ATTACHMENTS - editCount,
      });
      if (pick.canceled) return;
      const assets = pick.assets ?? [];
      const accepted: FeatureAttachment[] = [];
      for (const asset of assets) {
        if (!asset.uri) continue;
        const size = typeof asset.fileSize === "number" ? asset.fileSize : await localFileSize(asset.uri);
        if (size !== null && size > MAX_FEATURE_ATTACHMENT_BYTES) continue;
        accepted.push({ uri: asset.uri, mimeType: asset.mimeType || (asset.type === "video" ? "video/mp4" : undefined), fileName: asset.fileName });
      }
      if (accepted.length < assets.length) toastWarning(t("features.attachmentTooLarge", "Each file must be under 200MB"));
      setEditNew(prev => [...prev, ...accepted].slice(0, Math.max(0, MAX_FEATURE_ATTACHMENTS - editKeep.length)));
    });
  }, [editMutation.isPending, editCount, editKeep.length, t]);

  // Same auto-translate as posts: a request in another language reads in the
  // reader's own, with the usual "Translated from ... / Show original" line.
  const translationTexts = useMemo(() => ({ title: feature.title || "", description: feature.description || "", statusNote: feature.status_note?.trim() || "" }),
    [feature.title, feature.description, feature.status_note]);
  const translation = useAutoTranslate(translationTexts, undefined, true, true, feature.id);
  const shownTitle = translation.isTranslated ? (translation.translatedTexts.title || feature.title) : feature.title;
  const shownDescription = translation.isTranslated
    ? (translation.translatedTexts.description || feature.description)
    : feature.description;

  const statusNote = (translation.isTranslated && translation.translatedTexts.statusNote) || feature.status_note?.trim() || "";
  const isNotFeasible = feature.status === "declined";
  const notFeasibleReason = isNotFeasible ? statusNote : "";
  // Owner typing the optional Not feasible reason; null when closed.
  const [reasonDraft, setReasonDraft] = useState<string | null>(null);
  const saveNotFeasible = () =>
    statusMutation.mutate(
      { id: feature.id, status: "declined" as const, note: reasonDraft ?? "" },
      { onSuccess: () => setReasonDraft(null) },
    );

  const openMenu = useCallback(() => {
    const isQueued = feature.status === "in_progress";
    const isShipped = feature.status === "shipped" || feature.status === "completed";
    const statusButtons = canSetStatus
      ? [
          ...(!isQueued
            ? [{
                text: t("copy.63eb38b938b8", { defaultValue: "Mark Queued" }),
                onPress: () => statusMutation.mutate({ id: feature.id, status: "in_progress" as const }),
              }]
            : []),
          ...(!isShipped
            ? [{
                text: t("copy.2fffca525795", { defaultValue: "Mark Shipped" }),
                onPress: () => statusMutation.mutate({ id: feature.id, status: "shipped" as const }),
              }]
            : []),
          {
            text: feature.status === "declined"
              ? t("copy.0d24977e6943", { defaultValue: "Edit reason" })
              : t("copy.465fe84f18fc", { defaultValue: "Mark Not feasible" }),
            onPress: () => setReasonDraft(feature.status === "declined" ? feature.status_note?.trim() || "" : ""),
          },
          ...(isQueued || isShipped || feature.status === "declined"
            ? [{
                text: t("copy.3ee050a08bfa", { defaultValue: "Back to Build" }),
                onPress: () => statusMutation.mutate({ id: feature.id, status: "open" as const }),
              }]
            : []),
        ]
      : [];
    if (!isAuthor) {
      Alert.alert(feature.title, undefined, [
        ...statusButtons,
        // Anyone signed in can report somebody else's request (App Review
        // 1.2). It reaches moderators as a report on the author with the
        // request attached, like a reported chat message. The board's owners
        // moderate it directly, so their menu stays as it was.
        ...(isAuthed && !canSetStatus
          ? [{
              text: t("postOptions.report"),
              style: "destructive" as const,
              onPress: () => openMessageReport({
                userId: feature.author_wallet_address,
                userName: feature.author_username || undefined,
                where: "Feature request",
                messageId: feature.id,
                text: `${feature.title}\n\n${feature.description || ""}`,
              }),
            }]
          : []),
        { text: t("common.cancel", "Cancel"), style: "cancel" },
      ]);
      return;
    }
    Alert.alert(feature.title, undefined, [
      ...statusButtons,
      {
        text: t("features.edit", "Edit"),
        onPress: () => {
          setEditTitle(feature.title);
          setEditDescription(feature.description);
          setEditCategory(feature.category);
          setEditKeep(featureAttachments(feature));
          setEditNew([]);
          setEditPrivate(!!feature.is_private);
          setEditing(true);
        },
      },
      {
        text: t("common.delete", "Delete"),
        style: "destructive",
        onPress: () =>
          Alert.alert(
            t("features.deleteRequestTitle", "Delete this request?"),
            t("features.deleteRequestDescription", "This can't be undone."),
            [
              { text: t("common.cancel", "Cancel"), style: "cancel" },
              {
                text: t("common.delete", "Delete"),
                style: "destructive",
                onPress: () => deleteMutation.mutate(feature.id),
              },
            ],
          ),
      },
      { text: t("common.cancel", "Cancel"), style: "cancel" },
    ]);
  }, [feature, t, deleteMutation, statusMutation, canSetStatus, isAuthor, isAuthed, setEditDescription, setEditTitle]);

  // The poster's own button shows what came in; it has nobody to pay.
  const handleTip = () => {
    if (!isAuthed) openSignIn();
    else if (isAuthor) toastWarning(t("tip.cannotTipSelf", "You can't tip yourself"));
    else setTipOpen(true);
  };

  const [shareOpen, setShareOpen] = useState(false);
  const shareUrl = feature.is_private === false && !privacyMutation.isPending
    ? `https://riftn.com/build?feature=${encodeURIComponent(feature.id)}`
    : null;
  const systemShare = () => {
    if (shareUrl) void shareWithRef({ message: `${feature.title}\n${shareUrl}` });
  };

  return (
    <FrostCard style={[styles.card, skin?.card, flatCard && styles.minimalCard]}>
      {/* Header — avatar, name, @handle · time, author menu */}
      <View style={styles.cardHead}>
        <Pressable
          onPress={() => showUserProfile?.(feature.author_username || feature.author_wallet_address)}
          style={{ flexShrink: 0 }}
        >
          <Avatar uri={getAvatarUrl(feature.author_avatar)} size={36} name={displayName || handle} />
        </Pressable>
        <View style={styles.cardHeadText}>
          <Text style={[styles.authorName, { color: colors.cardForeground }]} numberOfLines={1}>
            {displayName || (nameLoading ? " " : handle)}
          </Text>
          <View style={styles.handleRow}>
            {(!!displayName || nameLoading) && !!feature.author_username && (
              <>
                <Text style={[styles.handle, { color: colors.mutedForeground }]} numberOfLines={1}>
                  {handle}
                </Text>
                <Text style={styles.dot}>·</Text>
              </>
            )}
            <Text style={styles.time}>{timeAgo(feature.status === "in_progress" ? feature.updated_at || feature.created_at : feature.created_at, t)}</Text>
          </View>
        </View>
        {!editing && (
          <Pressable
            onPress={() => toggleSaved(feature.id)}
            hitSlop={8}
            style={styles.menuBtn}
            accessibilityRole="button"
            accessibilityState={{ selected: saved }}
            accessibilityLabel={saved ? t("buildSaved.unsave") : t("buildSaved.save")}
          >
            <Icon name="Bookmark" size={16} color={saved ? "#E4E4E7" : cardIcon} fill={saved ? "#E4E4E7" : undefined} />
          </Pressable>
        )}
        {(isAuthor || canSetStatus || isAuthed) && !editing && (
          <Pressable
            onPress={openMenu}
            hitSlop={10}
            style={styles.menuBtn}
            accessibilityRole="button"
            accessibilityLabel={t("features.requestOptions")}
          >
            <Icon name="EllipsisVertical" size={16} color={cardIcon} />
          </Pressable>
        )}
      </View>

      {!!feature.is_private && (
        <View style={styles.privateBanner} accessibilityRole="summary">
          <Icon name="Lock" size={14} color="#D4D4D8" />
          <Text style={styles.privateBannerText}>{isAuthor
            ? t("features.private.bannerMine", "Private. Only you and the team can see this.")
            : t("features.private.bannerTeam", "Private. Only the poster and the team can see this.")}</Text>
          {(isAuthor || canSetStatus) && (
            <PrimaryButton size="sm" title={t("features.private.makePublic", "Make public")}
              loading={privacyMutation.isPending}
              onPress={() => privacyMutation.mutate({ id: feature.id, isPrivate: false })} />
          )}
        </View>
      )}

      {reasonDraft !== null && (
        <View style={styles.reasonBox}>
          <Text style={styles.editLabel}>{t("copy.0a54f1d10336", { defaultValue: "Why is this not feasible? (optional)" })}</Text>
          <TextInput
            value={reasonDraft}
            onChangeText={(v) => setReasonDraft(v.slice(0, 280))}
            placeholder={t("copy.3d024b567634", { defaultValue: "Short reason people will see" })}
            placeholderTextColor="#52525B"
            style={styles.input}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={saveNotFeasible}
          />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <PrimaryButton size="sm" title={t("copy.465fe84f18fc", { defaultValue: "Mark Not feasible" })}
              onPress={saveNotFeasible} loading={statusMutation.isPending} style={styles.spacedAction} />
            <Pressable accessibilityRole="button" onPress={() => setReasonDraft(null)} style={styles.ghostBtnSm}>
              <Text style={styles.ghostBtnText}>{t("common.cancel", "Cancel")}</Text>
            </Pressable>
          </View>
        </View>
      )}

      {editing ? (
        <View style={{ gap: 10, paddingTop: 4 }}>
          <View>
            <Text style={styles.editLabel}>{t("features.titleLabel")}</Text>
            <TextInput
              value={editTitle}
              onChangeText={(v) => setEditTitle(v.slice(0, TITLE_MAX))}
              style={styles.input}
              placeholderTextColor="#52525B"
            />
          </View>
          <View>
            <Text style={styles.editLabel}>{t("features.descriptionLabel")}</Text>
            <TextInput
              value={editDescription}
              onChangeText={setEditDescription}
              maxLength={editDescriptionLimit}
              style={[styles.input, styles.textarea]}
              multiline
              placeholderTextColor="#52525B"
            />
          </View>
          <View>
            <Text style={styles.editLabel}>{t("features.categoryLabel")}</Text>
            <View style={styles.catWrap}>
              {CATEGORY_KEYS.map((key) => {
                const active = editCategory === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => setEditCategory(key)}
                    accessibilityRole="button"
                    accessibilityLabel={t(CATEGORY_I18N[key])}
                    accessibilityState={{ selected: active }}
                    style={[styles.sheetChip, active && styles.sheetChipActive]}
                  >
                    <Text style={[styles.sheetChipText, active && styles.sheetChipTextActive]}>
                      {active ? "✓ " : ""}
                      {t(CATEGORY_I18N[key])}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View>
            {editCount > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.promptPreviews}>
                {[
                  ...editKeep.map((url, index) => ({ key: `keep-${url}`, uri: url, video: isVideoAttachment(url), remove: () => setEditKeep(prev => prev.filter((_, i) => i !== index)) })),
                  ...editNew.map((file, index) => ({ key: `new-${file.uri}-${index}`, uri: file.uri, video: !!file.mimeType?.startsWith("video/"), remove: () => setEditNew(prev => prev.filter((_, i) => i !== index)) })),
                ].map((item, index) => (
                  <View key={item.key} style={styles.promptAttachment}>
                    <ThemePanel style={styles.promptThumbnail}>
                      {item.video
                        ? <PromptVideoPreview uri={item.uri} />
                        : <Image source={{ uri: item.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />}
                      <Pressable className="dark-surface" style={styles.pickRemove} disabled={editMutation.isPending} hitSlop={8}
                        onPress={item.remove}
                        accessibilityRole="button" accessibilityLabel={t("features.removePromptAttachment", "Remove {{name}}", { name: String(index + 1) })}>
                        <View style={styles.pickChip}><Icon name="X" size={13} color="#FFFFFF" strokeWidth={2.4} /></View>
                      </Pressable>
                    </ThemePanel>
                  </View>
                ))}
              </ScrollView>
            )}
            <Pressable onPress={pickEditMedia} disabled={editMutation.isPending || editCount >= MAX_FEATURE_ATTACHMENTS}
              accessibilityRole="button" style={[styles.promptAttach, { marginTop: 6 }, (editMutation.isPending || editCount >= MAX_FEATURE_ATTACHMENTS) && styles.disabled]}>
              <Icon name="ImagePlus" size={16} color="#A1A1AA" />
              <Text style={styles.promptAttachText}>{t("features.promptAttach", "Attach images")}</Text>
            </Pressable>
          </View>
          {(isAuthor || canSetStatus) && (
            <View testID="feature-edit-private" style={styles.privateRow}>
              <CustomSwitch value={editPrivate} onValueChange={setEditPrivate} disabled={editMutation.isPending}
                accessibilityLabel={t("features.private.switchLabel", "Private: only you and the team see it")} />
              <Icon name="Lock" size={16} color="#A1A1AA" />
              <View style={{ flex: 1 }}>
                <Text style={styles.privateTitle}>{t("features.private.switch", "Private")}</Text>
                <Text style={styles.promptCount}>{t("features.private.hint", "Only you and the team will see it. Make it public on Build whenever you want.")}</Text>
              </View>
            </View>
          )}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <PrimaryButton
              size="sm"
              title={t("common.save", "Save")}
              onPress={() =>
                editMutation.mutate(
                  {
                    id: feature.id,
                    title: editTitle,
                    description: editDescription,
                    category: editCategory,
                    keepUrls: editKeep,
                    newFiles: editNew,
                  },
                  {
                    onSuccess: () => {
                      setEditNew([]);
                      setEditing(false);
                      if (editPrivate !== !!feature.is_private) privacyMutation.mutate({ id: feature.id, isPrivate: editPrivate });
                    },
                  },
                )
              }
              disabled={!editTitle.trim() || !editDescription.trim() || editDescription.length > editDescriptionLimit}
              loading={editMutation.isPending}
              style={styles.spacedAction}
            />
            <Pressable accessibilityRole="button" onPress={() => setEditing(false)} style={styles.ghostBtnSm}>
              <Text style={styles.ghostBtnText}>{t("common.cancel", "Cancel")}</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={{ paddingTop: 4, gap: 8 }}>
          {/* Keyed by which words they show: on iPhone a text swapped to its
              translation in place keeps the old line breaks and runs off the card. */}
          <Text key={translation.isTranslated ? `title-${shownTitle.length}` : "title"} style={styles.cardTitle}><BoldText text={shownTitle} heavy /></Text>
          {!!feature.description && feature.description !== feature.title && <Text key={translation.isTranslated ? `text-${shownDescription.length}` : "text"} style={styles.cardDesc}><BoldText text={shownDescription} /></Text>}
          {translation.shouldShow && (
            <TranslateButton
              showTranslateLabel
              isTranslated={translation.isTranslated}
              isLoading={translation.isLoading}
              detectedLanguage={translation.sourceLang}
              onTranslate={translation.handleTranslate}
              onShowOriginal={translation.handleShowOriginal}
            />
          )}

          <Attachments feature={feature} />

          <RequestStatusRow
            status={feature.status}
            note={statusNote}
            earlyAccessUntil={feature.early_access_until}
            isPoster={isAuthor}
            shippedModel={feature.shipped_model}
            awaitingPick={awaitingPick}
            onPick={() => setShowComments(true)}
            categoryChip={
              <View style={styles.catBadge}>
                <Text style={styles.catBadgeText}>{categoryLabel(t, feature.category)}</Text>
              </View>
            }
          />

          {/* The owners' reason for ruling it out. */}
          {!!notFeasibleReason && (
            <Text style={styles.reasonText}>
              <Text style={styles.reasonLabel}>{t("copy.ad389aa4c08e", { defaultValue: "Why:" })}</Text> {notFeasibleReason}
            </Text>
          )}

          {/* Board owners only: where it was sent from, to reproduce bugs. */}
          {hasDeviceInfo && <DeviceInfoPanel featureId={feature.id} />}

          {/* Below the mark, only the poster sees how far along they are. */}
          {isAuthor && tips?.shipped !== undefined && tips.shipped < tips.needed && (
            <Text style={styles.reasonText}>
              {t("features.tipsProgress", {
                defaultValue: "{{shipped}} of {{needed}} shipped builds. Tips open for you at {{needed}}.",
                shipped: tips.shipped,
                needed: tips.needed,
              })}
            </Text>
          )}

          {/* Actions — tip · dislike · share · comment · like, spread edge to
              edge exactly as the feed's FeedActionBar does. */}
          <View pointerEvents={tipsWaiting ? "none" : "auto"} style={[styles.actionRow, tipsWaiting && styles.actionRowWaiting]}>
            {tips?.open && (
              <Pressable
                onPress={handleTip}
                accessibilityRole="button"
                accessibilityLabel={`${t("tip.title", "Send tip")}, ${formatCount(tips.total)}`}
                hitSlop={{ top: 13, bottom: 13, left: 6, right: 6 }}
                style={styles.actionBtn}
              >
                <TipGemIcon tipped={tips.mine || tipBurst > 0} burstKey={tipBurst} size={18} color="#A1A1AA" counted />
                <Text style={styles.actionCount}>{formatCompactNumber(tips.total)}</Text>
              </Pressable>
            )}
            <ActionButton
              icon="ThumbsDown"
              label={t("comments.dislike")}
              count={feature.dislike_count ?? 0}
              active={myVote === -1}
              onPress={() => onVote(-1)}
            />
            {shareUrl && (
              <ActionButton icon="Share2" label={t("postOptions.share")}
                onPress={isAuthed ? () => setShareOpen(true) : systemShare} />
            )}
            <ActionButton
              icon="MessageSquare"
              label={t("postInfo.comments")}
              count={feature.comment_count ?? 0}
              active={showComments}
              onPress={() => setShowComments((s) => !s)}
            />
            <ActionButton
              icon="ThumbsUp"
              label={t("reactionInfo.labels.like")}
              count={feature.like_count ?? 0}
              active={myVote === 1}
              onPress={() => onVote(1)}
            />
          </View>
        </View>
      )}

      <GlassTipSheet
        visible={tipOpen}
        onClose={() => setTipOpen(false)}
        toAddress={feature.author_wallet_address}
        recipientName={displayName || handle}
        tipContext="user"
        requestId={feature.id}
        onSuccess={(amount) => {
          addTip(amount);
          setTipBurst((n) => n + 1);
        }}
      />

      {shareOpen && isAuthed && shareUrl && (
        <ShareToDmSheet visible url={shareUrl} onClose={() => setShareOpen(false)}
          onSystemShare={systemShare} />
      )}

      {showComments && !editing && (
        <RequestComments
          featureId={feature.id}
          featureTitle={feature.title}
          authorAddress={feature.author_wallet_address}
          isAuthed={isAuthed}
          isPrivate={!!feature.is_private}
          highlightCommentId={highlightCommentId}
          onHighlightMeasured={onHighlightMeasured}
          onPostedMeasured={onPostedMeasured}
        />
      )}
    </FrostCard>
  );
};

// ── Submit sheet ────────────────────────────────────────────────────────────

/**
 * Crop, rotate, draw & write from the composer, so a screenshot can be cut
 * down and marked up before it is sent. The post composer's photo editor.
 * Skia, so older installs skip it.
 */
const PhotoStudio = optionalSkia(
  () => require("../components/Upload/PhotoStudio").default as typeof import("../components/Upload/PhotoStudio").default,
);

function TranslateRequestField({ text, setText, limit, disabled }: {
  text: string;
  setText: DraftSetter<string>;
  limit: number;
  disabled: boolean;
}) {
  const { t, i18n } = useTranslation();
  const translator = useComposeTranslate(text, translated => {
    if (translated.length > limit) {
      toastWarning(t("articles.bodyTooLong", { count: translated.length - limit }));
      return;
    }
    setText(current => current === text ? translated : current);
  }, i18n.language?.split("-")[0] || "en");
  if (!text.trim()) return null;
  return (
    <>
      <Pressable accessibilityRole="button" onPress={translator.openPicker}
        disabled={disabled || translator.busy} style={styles.promptDetails}>
        {translator.busy ? <ActivityIndicator color="#A1A1AA" size="small" /> : <Icon name="Languages" size={16} color="#808089" />}
        <Text style={styles.promptHint}>{t("common.translate")} · {languageLabel(translator.lang)}</Text>
      </Pressable>
      {translator.pickerOpen && <LanguageSelectModal visible selected={translator.lang}
        title={t("common.translate")} subtitle="" onClose={translator.closePicker} onSelect={translator.choose} />}
    </>
  );
}

const PromptComposer: React.FC<{
  focusRequest: number;
  bugReportFocus: number;
  onInputFocus: () => void;
  onSubmit: (v: { title: string; description: string; category: FeatureCategory; attachments: FeatureAttachment[]; isPrivate: boolean }) => Promise<unknown>;
  submitting: boolean;
}> = ({ focusRequest, bugReportFocus, onInputFocus, onSubmit, submitting }) => {
  const { t } = useTranslation();
  const { skin } = useAppTheme();
  const [title, setTitle] = useSurfaceDraft("screens/FeatureRequestsScreen.tsx:title", "");
  const [description, setDescription] = useSurfaceDraft("screens/FeatureRequestsScreen.tsx:description", "");
  const [device, setDevice] = useSurfaceDraft("screens/FeatureRequestsScreen.tsx:device", "");
  const [category, setCategory] = useState<FeatureCategory>("new_feature");
  const [isPrivate, setIsPrivate] = useState(false);
  const [attachments, setAttachments] = useState<FeatureAttachment[]>([]);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [markupIndex, setMarkupIndex] = useState<number | null>(null);
  // The original picture and the edits behind each edited one, keyed by the
  // edited file, so opening it again picks up where you left off.
  const [studioBase, setStudioBase] = useState<Record<string, { baseUri: string; edits: StudioEdits }>>({});
  const inputRef = React.useRef<TextInput>(null);
  React.useEffect(() => { if (focusRequest) inputRef.current?.focus(); }, [focusRequest]);
  React.useEffect(() => {
    if (!bugReportFocus) return;
    setCategory("bug_fix");
    setDetailsOpen(true);
  }, [bugReportFocus]);
  const { isSignedIn, needsUsername } = useAuthState();
  const user = useUser();
  const navigation = useNavigation<any>();
  const openSignIn = useOpenSignIn();
  const { flat: boxless } = useFlatStyles();
  const expansion = usePromptExpansion(description, setDescription, () => toastWarning(t("conversation.coach.rewriteFailed")));
  const valid = description.trim().length > 0 && description.length <= DESC_MAX && !expansion.busy;
  const addSpoken = useCallback((spoken: string) => {
    setDescription(previous => {
      if (previous.length >= DESC_MAX) return previous;
      const spacer = previous && !/\s$/.test(previous) ? " " : "";
      return (previous + spacer + spoken).slice(0, DESC_MAX);
    });
    // No refocus: the keyboard would come back up over the Post button.
  }, [setDescription]);

  const pickMedia = useCallback(async () => {
    if (submitting || attachments.length >= MAX_FEATURE_ATTACHMENTS) return;
    await runWithPermissions(["photos"], async () => {
      const pick = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images", "videos"], quality: 0.85,
        allowsMultipleSelection: true, selectionLimit: MAX_FEATURE_ATTACHMENTS - attachments.length,
      });
      if (pick.canceled) return;
      const assets = pick.assets ?? [];
      const accepted: FeatureAttachment[] = [];
      for (const asset of assets) {
        if (!asset.uri) continue;
        const size = typeof asset.fileSize === "number" ? asset.fileSize : await localFileSize(asset.uri);
        if (size !== null && size > MAX_FEATURE_ATTACHMENT_BYTES) continue;
        accepted.push({ uri: asset.uri, mimeType: asset.mimeType || (asset.type === "video" ? "video/mp4" : undefined), fileName: asset.fileName });
      }
      if (accepted.length < assets.length) toastWarning(t("features.attachmentTooLarge", "Each file must be under 200MB"));
      setAttachments(prev => [...prev, ...accepted].slice(0, MAX_FEATURE_ATTACHMENTS));
    });
  }, [attachments.length, submitting, t]);

  const handleSubmit = async () => {
    if (!valid || submitting) return;
    if (!isSignedIn || needsUsername) { openSignIn(); return; }
    const prompt = description.trim();
    Keyboard.dismiss();
    try {
      await onSubmit({
        ...featurePromptFields(prompt, title, device),
        category, attachments, isPrivate,
      });
      setTitle.complete(title, "");
      setDescription.complete(description, "");
      setDevice.complete(device, "");
      setAttachments([]); setCategory("new_feature");
    } catch { /* Keep the prompt and attachments available for retry. */ }
  };

  return (
    <ThemePanel frost style={[styles.promptPanel, Platform.OS === "android" && skin?.card, boxless]}>
      <Text style={styles.promptHeading}>{t("features.promptHeading", "What should we build next?")}</Text>
      <TextInput ref={inputRef} value={description} onChangeText={setDescription}
        accessibilityLabel={t("features.promptLabel", "Your prompt")}
        placeholder={t("features.promptPlaceholder", "Describe an idea, improvement, or bug…")}
        placeholderTextColor="#808089" multiline maxLength={DESC_MAX} editable={!submitting}
        onFocus={onInputFocus} scrollEnabled
        style={[styles.input, styles.promptInput]} textAlignVertical="top" />
      {!!description.trim() && (
        <View style={styles.promptWritingTools}>
          <Pressable accessibilityRole="button" style={styles.promptDetails} disabled={submitting || expansion.busy}
            onPress={() => {
              if (!isSignedIn || needsUsername) { openSignIn(); return; }
              void expansion.toggle();
            }}>
            {expansion.busy ? <ActivityIndicator color="#A1A1AA" size="small" /> : <Icon name={expansion.canUndo ? "Undo2" : "Sparkles"} size={16} color="#A1A1AA" />}
            <Text style={styles.promptHint}>{t(expansion.canUndo ? "common.undo" : "calls.expand")}</Text>
          </Pressable>
          <TranslateRequestField text={description} setText={setDescription} limit={DESC_MAX} disabled={submitting || expansion.busy} />
        </View>
      )}
      {attachments.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.promptPreviews}>
        {attachments.map((attachment, index) => <View key={`${attachment.uri}-${index}`} style={styles.promptAttachment}>
          <ThemePanel style={styles.promptThumbnail}>
            {attachment.mimeType?.startsWith("video/")
              ? <PromptVideoPreview uri={attachment.uri} />
              : <Image source={{ uri: attachment.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />}
            <Pressable className="dark-surface" style={styles.pickRemove} disabled={submitting} hitSlop={8}
              onPress={() => setAttachments(prev => prev.filter((_, i) => i !== index))}
              accessibilityRole="button" accessibilityLabel={t("features.removePromptAttachment", "Remove {{name}}", { name: attachment.fileName || String(index + 1) })}>
              <View style={styles.pickChip}><Icon name="X" size={13} color="#FFFFFF" strokeWidth={2.4} /></View>
            </Pressable>
            {attachment.mimeType?.startsWith("video/") ? (
              <Pressable className="dark-surface" style={styles.pickMarkup} disabled={submitting} hitSlop={8}
                onPress={() => setMarkupIndex(index)} testID="request-video-edit"
                accessibilityRole="button" accessibilityLabel={t("upload.editVideo", "Edit video")}>
                <View style={styles.pickChip}><Icon name="SlidersHorizontal" size={13} color="#FFFFFF" /></View>
              </Pressable>
            ) : PhotoStudio && attachment.mimeType !== "image/gif" && (
              <Pressable className="dark-surface" style={styles.pickMarkup} disabled={submitting} hitSlop={8}
                onPress={() => setMarkupIndex(index)} testID="request-photo-edit"
                accessibilityRole="button" accessibilityLabel={t("upload.cropRotate")}>
                <View style={styles.pickChip}><Icon name="Crop" size={13} color="#FFFFFF" strokeWidth={2.2} /></View>
              </Pressable>
            )}
          </ThemePanel>
          <Text numberOfLines={1} style={styles.promptFilename}>{attachment.fileName || t("features.promptAttachment", "Attachment {{number}}", { number: index + 1 })}</Text>
        </View>)}
      </ScrollView>}
      {markupIndex !== null && attachments[markupIndex]?.mimeType?.startsWith("video/") ? (
        <RequestVideoEditor file={attachments[markupIndex]} onClose={() => setMarkupIndex(null)}
          onSave={file => {
            setAttachments(prev => prev.map((a, index) => index === markupIndex ? file : a));
            setMarkupIndex(null);
          }} />
      ) : PhotoStudio && markupIndex !== null && attachments[markupIndex] && (() => {
        const current = attachments[markupIndex];
        const base = studioBase[current.uri];
        return (
          <PhotoStudio
            photos={[{ baseUri: base?.baseUri ?? current.uri, mimeType: current.mimeType, edits: base?.edits }]}
            startIndex={0}
            startTab="crop"
            onClose={() => setMarkupIndex(null)}
            onDone={(results) => {
              const index = markupIndex;
              const r = results[0];
              setMarkupIndex(null);
              if (!r) return;
              setStudioBase(prev => ({ ...prev, [r.uri]: { baseUri: base?.baseUri ?? current.uri, edits: r.edits } }));
              setAttachments(prev => prev.map((a, i) => (i === index ? { uri: r.uri, mimeType: r.mimeType, fileName: r.fileName } : a)));
            }}
          />
        );
      })()}
      <View style={styles.promptToolbar}>
        <Pressable onPress={pickMedia} disabled={submitting || attachments.length >= MAX_FEATURE_ATTACHMENTS}
          accessibilityRole="button" style={[styles.promptAttach, (submitting || attachments.length >= MAX_FEATURE_ATTACHMENTS) && styles.disabled]}>
          <Icon name="ImagePlus" size={16} color="#A1A1AA" />
          <Text style={styles.promptAttachText}>{t("features.promptAttach", "Attach images")}</Text>
        </Pressable>
        <HoldToTalkButton wallet={user ? (user.walletAddress || user.address)?.toLowerCase() : undefined}
          disabled={submitting || description.length >= DESC_MAX}
          beforeStart={() => { if (isSignedIn && !needsUsername) return false; openSignIn(); return true; }}
          onText={addSpoken} />
        <View style={{ flex: 1 }} />
        <CharCount style={styles.promptCount} length={description.length} max={DESC_MAX} />
      </View>
      <View style={styles.privateRow}>
        <View style={{ transform: [{ scale: 0.87 }] }}>
          <CustomSwitch value={isPrivate} onValueChange={setIsPrivate} disabled={submitting}
            accessibilityLabel={t("features.private.switchLabel", "Private: only you and the team see it")} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.privateTitle}>{t("features.private.switch", "Private")}</Text>
          <Text style={styles.promptCount}>{t("features.private.hint", "Only you and the team will see it. Make it public on Build whenever you want.")}</Text>
        </View>
      </View>
      <Text style={[styles.promptCount, { marginBottom: 8 }]}>{t("features.deviceInfoNote", "Device info is attached to help us fix bugs.")}</Text>
      <PrimaryButton title={t("features.promptPost", "Post prompt")} icon="ArrowUp"
        onPress={handleSubmit} disabled={!valid} loading={submitting} style={styles.spacedAction} />
      <Pressable onPress={() => setDetailsOpen(value => !value)} accessibilityRole="button" accessibilityState={{ expanded: detailsOpen }} style={styles.promptDetails}>
        <Text style={styles.promptHint}>{t("features.promptDetails", "Optional details")}</Text>
        <CollapsibleChevron open={detailsOpen} size={14} color="#808089" />
      </Pressable>
      <Collapsible open={detailsOpen}>
        <Text style={styles.fieldLabel}>{t("features.titleLabel")}</Text>
        <TextInput value={title} onChangeText={setTitle} onFocus={onInputFocus} maxLength={TITLE_MAX} editable={!submitting} style={styles.input} />
        <TranslateRequestField text={title} setText={setTitle} limit={TITLE_MAX} disabled={submitting} />
        <Text style={styles.fieldLabel}>{t("features.categoryLabel")}</Text>
        <View style={styles.catWrap}>{CATEGORY_KEYS.map(key => <Pressable key={key} onPress={() => setCategory(key)} disabled={submitting}
          accessibilityRole="button" accessibilityState={{ selected: category === key }} style={[styles.sheetChip, category === key && styles.sheetChipActive]}>
          <Text style={[styles.sheetChipText, category === key && styles.sheetChipTextActive]}>{category === key ? "✓ " : ""}{t(CATEGORY_I18N[key])}</Text>
        </Pressable>)}</View>
        <Text style={styles.fieldLabel}>{t("features.promptDevice", "Device & OS (for bugs)")}</Text>
        <TextInput value={device} onChangeText={setDevice} onFocus={onInputFocus} maxLength={DEVICE_MAX} editable={!submitting} style={styles.input} />
      </Collapsible>
    </ThemePanel>
  );
};
export default function FeatureRequestsScreen() {
  return <TopBuildersProvider><FeatureRequestsBoard /></TopBuildersProvider>;
}

function FeatureRequestsBoard() {
  const [sourceOpen, setSourceOpen] = useState(false);
  const { t } = useTranslation();
  // Minimal: the header bento and request cards become edge-to-edge hairline
  // groups, the Requests/Shipping/Shipped strip becomes file tabs. Search,
  // chips and buttons keep their fill.
  const { isMinimal, skin, theme: themeName } = useAppTheme();
  const scroller = themeName === "scroller";
  // Scroller fills the picked chip, like every other filter row there.
  const chipOn = scroller && skin ? { backgroundColor: skin.centre.backgroundColor } : styles.chipActive;
  const chipTextOn = scroller && skin ? { color: skin.centreIcon } : styles.chipTextActive;
  const savedInk = scroller && skin ? skin.centreIcon : "#FFFFFF";
  const { flat } = useFlatStyles();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const openSignIn = useOpenSignIn();
  // Opened from the menu, a render-time canGoBack() is still false; this
  // follows the stack once the push is saved.
  const canPop = useCanGoBack();
  const { isSignedIn, needsUsername, isLoading: isSigningIn } = useAuthState();
  const isAuthed = isSignedIn && !needsUsername;
  const user = useUser();
  const wallet = isAuthed ? (user?.walletAddress || user?.address)?.toLowerCase() : undefined;
  const [mineOnly, setMineOnly] = useState(false);
  // Saved: the requests bookmarked on this device, on every tab.
  const [savedOnly, setSavedOnly] = useState(false);
  const { savedIds, loadState, retryLoad } = useSavedFeatureRequests();
  const savedRows = useSavedFeatureRows(savedIds, savedOnly && loadState === "ready");
  // "By person": one poster's prompts on every tab. Wins over My prompts.
  const [person, setPerson] = useState<{ wallet: string; username: string | null } | null>(null);
  const [personPickerOpen, setPersonPickerOpen] = useState(false);
  const authorWallet = person?.wallet ?? (mineOnly ? wallet : undefined);

  const [tab, setTab] = useState<PageTab>("requests");
  const [sort, setSort] = useState<FeatureSort>("newest");
  const [category, setCategory] = useState<CategoryChip>("all");
  const showNotFeasible = tab === "requests" && category === NOT_FEASIBLE;
  const strip = usePromptStrip(tab === "requests", !showNotFeasible);
  const { fontScale } = useWindowDimensions();
  const chipHeight = { height: tab === "requests" ? Math.max(32, Math.ceil(18 * fontScale) + 8) : 32 };
  // A real category for the queries: the Not feasible chip filters by status.
  const listCategory: FeatureCategory | "all" = category === NOT_FEASIBLE ? "all" : category;
  // Not feasible only lives on the Requests tab; leaving it falls back to All.
  const queryClient = useQueryClient();
  const changeTab = useCallback((next: PageTab) => {
    setTab(next);
    // Requests answered since the last look leave the Options list now.
    if (next === "options") void queryClient.refetchQueries({ queryKey: ["feature-requests-options"], stale: true });
    if (next !== "requests") setCategory((current) => (current === NOT_FEASIBLE ? "all" : current));
  }, [queryClient]);
  const [search, setSearch] = useSurfaceDraft("screens/FeatureRequestsScreen.tsx:search", "");
  const scenePane = useTilePane();
  const searchField = useSearchFieldMaterial(!scenePane);
  const searchLabel = t("common.search", "Search");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [composerFocus, setComposerFocus] = useState(0);
  const [bugReportFocus, setBugReportFocus] = useState(0);
  const listRef = React.useRef<FlatList<FeatureRequest>>(null);
  const listContentRef = React.useRef<View>(null!);
  const listViewportHeight = React.useRef(0);
  const keyboardOffset = useKeyboardOffset();
  const isIOS = Platform.OS === "ios";
  useSelfLiftingComposer(listContentRef);
  useNoPageSwipeWhileTyping();
  // The list is still at the top when a notification opens it, so the row's
  // place on screen is its offset: scroll until it sits a third of the way down.
  const scrollOffsetRef = React.useRef(0);

  // iOS's automatic keyboard inset scrolls the list to the selection's text
  // coordinates. For a long prompt those may be far below its visible box.
  // Reveal the input frame once, then let the input scroll its own caret.
  const revealListInput = useCallback((shortOnly?: unknown) => {
    if (!isIOS || listViewportHeight.current <= 0) return;
    const input = TextInput.State.currentlyFocusedInput();
    const content = listContentRef.current;
    if (!input || !content) return;
    input.measureLayout(content, (_x, y, _width, height) => {
      if (!height || TextInput.State.currentlyFocusedInput() !== input) return;
      // On growth, only boxes that fit on screen: a long prompt scrolls its own caret.
      if (shortOnly === true && height > listViewportHeight.current - 16) return;
      const current = scrollOffsetRef.current;
      const offset = featureInputScrollOffset(current, listViewportHeight.current, y, height);
      if (Math.abs(offset - current) > 1) listRef.current?.scrollToOffset({ offset, animated: false });
    }, () => {});
  }, [isIOS]);
  const onListLayout = useCallback((event: LayoutChangeEvent) => {
    listViewportHeight.current = event.nativeEvent.layout.height;
    revealListInput();
  }, [revealListInput]);
  const scrollToFocusedComment = React.useCallback((windowY: number, height: number) => {
    const target = scrollOffsetRef.current + windowY - Dimensions.get("window").height * 0.35 + height / 2;
    if (target > 0) listRef.current?.scrollToOffset({ offset: target, animated: true });
  }, []);
  // A comment just posted: move only as far as it takes to show it.
  const showPostedComment = React.useCallback((windowY: number, height: number) => {
    const bottom = Dimensions.get("window").height - (Keyboard.metrics()?.height ?? 0);
    const by = postedCommentShift(windowY, height, bottom);
    if (by) listRef.current?.scrollToOffset({ offset: Math.max(0, scrollOffsetRef.current + by), animated: true });
  }, []);
  const [iconFailed, setIconFailed] = useState(false);

  // 300ms to match web's useDebouncedValue(searchInput, 300) on FeaturesPage.
  React.useEffect(() => {
    const id = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(id);
  }, [search]);

  useBoardRefresh();
  const requests = useFeatureRequests(sort, listCategory, debouncedSearch, authorWallet);
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } = requests;


  // While a search or category chip is on, Queued and Shipped count only what
  // matches, so a prompt that moved off Prompts shows where it went.
  const countsFollowFilters = debouncedSearch.trim().length > 0 || listCategory !== "all";
  const shipped = useShippedFeatures(authorWallet, tab === "shipped" || countsFollowFilters);
  // The newest rows alone can't answer a search, a category or Most liked.
  const needsAllShipped = !shipped.complete && !shipped.isLoadingError && (countsFollowFilters || sort === "most_voted");
  const inProgress = useInProgressFeatures(authorWallet);
  const options = useOptionFeatures();
  const notFeasible = useNotFeasibleFeatures(authorWallet);
  const { data: counts } = useFeatureCounts(authorWallet);
  const { data: votes } = useUserVotes();
  const voteMutation = useVoteFeatureRequest();
  const submitMutation = useSubmitFeatureRequest();

  // A notification about one request pins it above the board. The list query
  // can't be relied on to hold it — it may be shipped, declined, outside the
  // active category, or pages down the infinite scroll — so it is fetched by id
  // and rendered on its own, then dropped from whichever list would repeat it.
  const route = useRoute<any>();
  const focusedRequestId: string | undefined = route.params?.requestId;
  const focusedCommentId: string | undefined = route.params?.commentId;
  const commentScroll = useMemo(
    () => requestCommentScroll(scrollToFocusedComment),
    [focusedRequestId, focusedCommentId, scrollToFocusedComment],
  );
  const panelEvents = usePanelScrollEvents({ onScrollBeginDrag: commentScroll.onScrollBeginDrag });
  // A block hides requests both ways. The team still sees every one.
  const blockedVersion = useBlockedAuthorsVersion();
  const seesEveryone = isFeatureStatusEditor(wallet);
  const mayShow = useCallback(
    (row: FeatureRequest) => seesEveryone || !isAuthorBlocked(row.author_wallet_address),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seesEveryone, blockedVersion],
  );
  const { data: linkedRequest } = useFeatureRequest(authorWallet || savedOnly ? undefined : focusedRequestId);
  const focusedRequest = linkedRequest && mayShow(linkedRequest) ? linkedRequest : undefined;
  const { data: privateData, refetch: refreshPrivate } = usePrivateFeatureRequests();
  // "View shipped requests" on the shipped-feedback notice opens on that tab.
  const initialTab: PageTab | "git" | undefined = route.params?.tab;
  React.useEffect(() => {
    if (initialTab === "git") {
      setSourceOpen(true);
      navigation.setParams({ tab: undefined });
      return;
    }
    if (initialTab) changeTab(initialTab);
  }, [initialTab, changeTab, navigation]);

  const linkedSection = !savedOnly && focusedRequest?.is_private ? promptSection(focusedRequest.status) : null;
  React.useEffect(() => {
    if (!linkedSection) return;
    changeTab(linkedSection === "declined" ? "requests" : linkedSection);
    setCategory(linkedSection === "declined" ? NOT_FEASIBLE : "all");
  }, [focusedRequestId, linkedSection, changeTab]);

  const requestItems = useMemo(() => data?.pages.flat() ?? [], [data]);
  // Shipped and Shipping arrive as whole arrays rather than a paged query, so
  // the search box and category chips filter them here. The term only ever
  // reached useFeatureRequests, so typing on either tab did nothing -- the
  // same bug web fixed in dehubweb#1427. Plain equality on category matches
  // what this screen's own list query does.
  const matchesFilters = useCallback(
    (row: FeatureRequest) => {
      if (listCategory !== "all" && row.category !== listCategory) return false;
      const q = debouncedSearch.trim().toLowerCase();
      if (!q) return true;
      const handle = (row.author_username || "").toLowerCase();
      // "@usd" finds that person's prompts; plain words also match a handle.
      if (q.startsWith("@")) return q.length > 1 && handle.startsWith(q.slice(1));
      return row.title.toLowerCase().includes(q) || row.description.toLowerCase().includes(q) || (!!handle && handle.includes(q));
    },
    [listCategory, debouncedSearch],
  );
  // Queued and Shipped keep their ship-date order on Newest; Most liked
  // re-sorts the rows already loaded.
  const sortRows = useCallback(
    (rows: FeatureRequest[]) => sort === "most_voted"
      ? [...rows].sort((a, b) => (b.vote_count ?? 0) - (a.vote_count ?? 0))
      : rows,
    [sort],
  );
  const isFiltering = savedOnly || !!authorWallet || debouncedSearch.trim().length > 0 || listCategory !== "all";
  const privateByStatus = useMemo(() => {
    const groups: Record<ReturnType<typeof promptSection>, FeatureRequest[]> = {
      requests: [], shipping: [], shipped: [], declined: [],
    };
    for (const row of privateData ?? []) {
      if (authorWallet && row.author_wallet_address.toLowerCase() !== authorWallet.toLowerCase()) continue;
      groups[promptSection(row.status)].push(row);
    }
    return groups;
  }, [privateData, authorWallet]);
  const section = showNotFeasible ? "declined" : tab;
  const privateRows = section === "options" ? NO_ROWS : privateByStatus[section];
  // Options repeats rows that live on Prompts or Queued, so nothing is pinned there.
  const showLinked = !savedOnly && section !== "options" && !!focusedRequest && (!linkedSection || linkedSection === section);
  const privateRequests = useMemo(
    // Saved rows already include the private ones that were saved.
    () => savedOnly ? [] : sortRows(privateRows.filter(row => row.id !== focusedRequest?.id && matchesFilters(row))),
    [savedOnly, privateRows, focusedRequest?.id, matchesFilters, sortRows],
  );
  const optionRows = useMemo(
    () => (options.data ?? []).filter((row) => !authorWallet || row.author_wallet_address.toLowerCase() === authorWallet.toLowerCase()),
    [options.data, authorWallet],
  );
  const rawItems = useMemo(
    () =>
      section === "options"
        ? sortRows(optionRows.filter(row => (!savedOnly || savedIds.includes(row.id)) && matchesFilters(row)))
        :
      savedOnly
        // Unsaving a card takes it off this list straight away.
        ? sortRows((savedRows.data ?? []).filter(row => savedIds.includes(row.id) && promptSection(row.status) === section && matchesFilters(row)))
        : showNotFeasible
        ? (notFeasible.data ?? []).filter(matchesFilters)
        : tab === "shipped"
          ? sortRows((shipped.data ?? []).filter(matchesFilters))
          : tab === "shipping"
            ? sortRows((inProgress.data ?? []).filter(matchesFilters))
            : requestItems,
    [savedOnly, savedRows.data, savedIds, section, optionRows, showNotFeasible, notFeasible.data, tab, shipped.data, inProgress.data, requestItems, matchesFilters, sortRows],
  );
  const items = useMemo(
    () => rawItems.filter((f) => mayShow(f) && !(showLinked && f.id === focusedRequest?.id)),
    [rawItems, showLinked, focusedRequest?.id, mayShow],
  );


  const authorWallets = useMemo(() => {
    const wallets = new Set(items.map((feature) => feature.author_wallet_address.toLowerCase()));
    for (const row of privateRequests) wallets.add(row.author_wallet_address.toLowerCase());
    if (showLinked && focusedRequest) wallets.add(focusedRequest.author_wallet_address.toLowerCase());
    return [...wallets].sort();
  }, [items, privateRequests, showLinked, focusedRequest]);
  const { data: authorDisplayNames, isFetching: namesFetching } = useQuery({
    queryKey: ["feature-request-author-names", authorWallets],
    queryFn: async () => {
      const accounts = await getAccountSummaries(authorWallets);
      return Object.fromEntries(accounts.map((account) => [account.address.toLowerCase(), account.displayName]));
    },
    enabled: authorWallets.length > 0,
    staleTime: 5 * 60_000,
    retry: 1,
    // Another tab or page asks for more people; the names already here stay.
    placeholderData: keepPreviousData,
  });
  const nameLoading = useCallback((wallet: string) => namesFetching && !(authorDisplayNames && wallet.toLowerCase() in authorDisplayNames),
    [namesFetching, authorDisplayNames]);

  const openCount = (counts?.open ?? requestItems.length) + privateByStatus.requests.length;
  const tabCount = (rows: FeatureRequest[] | undefined, privateRows: FeatureRequest[]) => countsFollowFilters
    ? (rows ?? []).filter(matchesFilters).length + privateRows.filter(matchesFilters).length
    : (rows?.length ?? 0) + privateRows.length;
  // The newest rows alone say nothing about how many there are.
  const shippedCount = countsFollowFilters
    ? tabCount(shipped.data, privateByStatus.shipped)
    : (counts?.shipped ?? 0) + privateByStatus.shipped.length;
  const inProgressCount = tabCount(inProgress.data, privateByStatus.shipping);
  const optionsCount = tabCount(options.data && optionRows, NO_ROWS);
  const notFeasibleCount = (notFeasible.data?.length ?? 0) + privateByStatus.declined.length;

  const handleVote = useCallback(
    (feature: FeatureRequest, voteType: 1 | -1) => {
      if (!isAuthed) {
        openSignIn();
        return;
      }
      voteMutation.mutate({
        featureRequestId: feature.id,
        voteType,
        currentVote: votes?.[feature.id],
      });
    },
    [isAuthed, navigation, voteMutation, votes],
  );

  const renderItem = useCallback(
    ({ item }: { item: FeatureRequest }) => (
      <FeatureCard
        feature={item}
        authorDisplayName={authorDisplayNames?.[item.author_wallet_address.toLowerCase()]}
        nameLoading={nameLoading(item.author_wallet_address)}
        myVote={votes?.[item.id]}
        onVote={(v) => handleVote(item, v)}
        isAuthed={isAuthed}
        onPostedMeasured={showPostedComment}
        offerPick={tab === "options"}
      />
    ),
    [votes, handleVote, isAuthed, authorDisplayNames, nameLoading, tab, showPostedComment],
  );

  const keyExtractor = useCallback((f: FeatureRequest) => f.id, []);

  const { loading, refreshing, onRefresh, showListError, paged } = featureRequestList(
    section, savedOnly,
    {
      requests, options, shipping: inProgress, declined: notFeasible, saved: savedRows,
      shipped: { ...shipped, isLoading: shipped.isLoading || needsAllShipped },
    },
    { loadState, retryLoad }, wallet ? refreshPrivate : undefined,
  );

  const [office, setOffice] = useState(false);
  const [floor, setFloor] = useState("");
  const [officeReady, setOfficeReady] = useState(false);
  const [recipient, setRecipient] = useState("");
  const [officeText, setOfficeText] = useState("");
  const officeView = React.useRef<NightOffice>(null);
  const requestId = React.useRef("");
  const readingToken = React.useRef(0);
  const speaking = React.useRef<typeof DeskSpeechModule | null>(null);
  const [reading, setReading] = useState(false);
  const stopReading = useCallback(() => {
    requestId.current = "";
    readingToken.current++;
    void speaking.current?.stop().catch(() => {});
    speaking.current = null;
    setReading(false);
  }, []);
  React.useEffect(() => () => stopReading(), [stopReading]);
  const closeOffice = () => {
    stopReading();
    setOffice(false);
    setFloor("");
    setOfficeReady(false);
    setRecipient("");
    setOfficeText("");
  };
  const openSheet = useCallback(() => {
    changeTab("requests");
    setCategory((current) => (current === NOT_FEASIBLE ? "all" : current));
    listRef.current?.scrollToOffset({ offset: 0, animated: !isIOS });
    setComposerFocus(value => value + 1);
  }, [changeTab, isIOS]);

  // HQ is for people with an account. Signed in goes straight in; anyone else signs in first and lands there.
  const enterOffice = useCallback(() => openSignIn(() => setOffice(true)), [openSignIn]);

  // Joining someone from the activity bar goes straight to the floor they are on.
  const hqFloor = route.params?.hqFloor;
  React.useEffect(() => {
    // A link can open the app before the saved account is back.
    if (!hqFloor || isSigningIn) return;
    navigation.setParams({ hqFloor: undefined });
    if (/^[A-Z0-9]{4,8}$/.test(hqFloor)) setFloor(hqFloor);
    enterOffice();
  }, [hqFloor, navigation, enterOffice, isSigningIn]);
  const officeUrl = "https://riftn.com/build?hq=app" + (floor && `&floor=${floor}`);

  const composeRequest = route.params?.composeRequest;
  React.useEffect(() => {
    if (composeRequest) {
      navigation.setParams({ composeRequest: undefined });
      openSheet();
      if (composeRequest === "bug") setBugReportFocus(value => value + 1);
    }
  }, [composeRequest, navigation, openSheet]);

  // The open tab is always whole: its count can come in after the tap and push
  // the end of it off the strip.
  const tabScroll = useRef<ScrollView>(null);
  const tabView = useRef(0);
  const tabEnds = useRef<Partial<Record<PageTab, number>>>({});
  const revealTab = useCallback((animated: boolean) => {
    const end = tabEnds.current[tab];
    if (end && tabView.current) tabScroll.current?.scrollTo({ x: Math.max(0, end - tabView.current), animated });
  }, [tab]);
  useEffect(() => { revealTab(true); }, [revealTab]);

  const TABS: { key: PageTab; label: string; count: number }[] = [
    { key: "requests", label: t("features.prompts", "Prompts"), count: openCount },
    { key: "options", label: t("features.options"), count: optionsCount },
    { key: "shipping", label: t("features.queued", "Queued"), count: inProgressCount },
    { key: "shipped", label: t("features.shipped"), count: shippedCount },
  ];

  // A search or chip that matches nothing must not read as the board having
  // lost rows, so the filtered tabs get "no matches" rather than "nothing yet".
  const noMatchCopy = debouncedSearch.trim()
    ? { title: t("features.noSearchResults"), body: "" }
    : { title: t("filters.noMatches"), body: "" };
  const emptyCopy: { title: string; body?: string } = savedOnly
    ? savedIds.length ? noMatchCopy : { title: t("buildSaved.empty"), body: t("buildSaved.emptyHint") }
    : showNotFeasible
    ? debouncedSearch.trim()
      ? noMatchCopy
      : {
          title: t("copy.78b3ae9561ee", { defaultValue: "Nothing ruled out" }),
          body: t("copy.89b4d1850766", { defaultValue: "Requests we can't build right now show here, with the reason." }),
        }
    : tab === "shipped"
      ? isFiltering
        ? noMatchCopy
        : { title: t("features.noShippedYet") }
      : tab === "options"
        ? isFiltering
          ? noMatchCopy
          : { title: t("features.optionsEmptyTitle") }
      : tab === "shipping"
        ? isFiltering
          ? noMatchCopy
          : { title: t("features.noShippingYet", "Nothing in progress") }
        : isFiltering
          ? noMatchCopy
          : { title: t("features.noRequestsYet") };

  // The root SafeAreaView above the navigator already pays the status bar
  // inset; paying it again here pushed the header down a second band.
  const officeModal = (
    <>
        {office && <NightOfficeModal visible onRequestClose={closeOffice} animationType="slide">
          <View style={{flex:1, backgroundColor:"#080e23",paddingTop:insets.top,paddingBottom:insets.bottom}}>
            {!officeReady && <Pressable accessibilityRole="button" onPress={closeOffice} style={{padding:12}}>
              <Text style={{color:"#fff"}}>{t("hq.return","Back to Build")}</Text>
            </Pressable>}
            <NightOffice ref={officeView} source={{uri:officeUrl}}
              style={{flex:1,backgroundColor:"#080e23"}} startInLoadingState
              overScrollMode="never" bounces={false} scrollEnabled={true} allowsBackForwardNavigationGestures={false}
              onError={() => setOfficeReady(false)}
              renderLoading={() => <View style={[StyleSheet.absoluteFill, {backgroundColor:"#080e23",justifyContent:"center",alignItems:"center"}]}>
                <ActivityIndicator color="#90eaff" size="large" />
                <Text style={{color:"white",marginTop:16,fontWeight:"600",letterSpacing:3}}>{t("hq.short", "HQ")}</Text>
              </View>}
              originWhitelist={["https://riftn.com"]}
              onShouldStartLoadWithRequest={({url}) => url === officeUrl || url === "about:blank"}
              onMessage={({nativeEvent:{url,data}}) => {
                if (!url.startsWith("https://riftn.com/build?") || typeof data !== "string") return;
                if (data === "hq:walk") { setOfficeReady(true); stopReading(); setRecipient(""); return; }
                if (data.startsWith("{") && data.length < 3500 && requestId.current) {
                  try {
                    const event = JSON.parse(data);
                    if (event?.type !== "hq:reply" || event.requestId !== requestId.current ||
                        event.desk !== recipient || typeof event.text !== "string") return;
                    requestId.current = "";
                    if (event.listed === true) setOfficeText("");
                    // HQ already said this one in the robot's own voice.
                    if (event.spoken === true || !deskSpeechAvailable) return;
                    const voice: typeof DeskSpeechModule = require("expo-speech");
                    const token = ++readingToken.current;
                    const finish = () => {
                      if (token !== readingToken.current) return;
                      speaking.current = null;
                      setReading(false);
                    };
                    speaking.current = voice;
                    setReading(true);
                    voice.speak(event.text.slice(0,420), { onDone: finish, onError: finish, onStopped: finish });
                  } catch { stopReading(); }
                  return;
                }
                if (data === "hq:exit") { closeOffice(); return; }
                // Chat in HQ uses this account. Only the HQ page itself is answered.
                if (data === "hq:token") {
                  void (isAuthed ? getAuthToken() : Promise.resolve(null)).then((token) => {
                    // Signed in with no token yet: say nothing, the page asks again.
                    if (token || !isAuthed) officeView.current?.postMessage(JSON.stringify({ type: "hq:auth", token: token || "" }));
                  });
                  return;
                }
                if (data === "hq:signin") {
                  closeOffice();
                  if (!isAuthed) { setFloor(floor); enterOffice(); }
                  return;
                }
                if (!/^hq:draft:(Echo|Mira|Kai|Juno|Atlas|Alan|Legal)$/.test(data)) return;
                stopReading();
                setRecipient(data.slice(9));
              }} />
            {!!recipient && <View style={{padding:14, gap:10}}>
              <Text style={{color:"#aff"}}>{recipient}</Text>
              <TextInput value={officeText} onChangeText={setOfficeText} maxLength={DESC_MAX}
                placeholder={t("hq.prompt","Describe a change for the team…")} placeholderTextColor="#adbcca"
                style={{color:"#fff", fontSize:16, padding:10, backgroundColor:"#142636",borderRadius:12}} />
              <View style={{flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between",alignItems:"center"}}>
                <HoldToTalkButton wallet={user ? (user.walletAddress || user.address)?.toLowerCase() : undefined}
                  beforeStart={() => { stopReading(); if (isAuthed) return false; closeOffice(); openSignIn(); return true; }}
                  disabled={officeText.length >= DESC_MAX}
                  onText={text => setOfficeText(prev => (prev + " " + text).trim().slice(0, DESC_MAX))} />
                <Pressable style={{padding:10}} onPress={() => {
                  stopReading();
                  if (reading) return;
                  requestId.current = String(Date.now());
                  officeView.current?.postMessage(JSON.stringify({
                    type:"hq:ask", desk:recipient, requestId:requestId.current, question:officeText.slice(0,1500), live:true,
                  }));
                }}>
                  <Text style={{color:"#aff"}}>{reading ? t("assistantCards.confirmStop") : t("notifications.catchUp.ask")}</Text>
                </Pressable>
                <Pressable disabled={!officeText.trim()} style={{padding:10}} onPress={() => {
                  // Straight on the list, without leaving the room.
                  stopReading();
                  requestId.current = String(Date.now());
                  officeView.current?.postMessage(JSON.stringify({
                    type:"hq:list", desk:recipient, requestId:requestId.current, question:officeText.trim().slice(0,1500),
                  }));
                }}>
                  <Text style={{color:officeText.trim() ? "#aff" : "#aaa"}}>{t("hq.putOnList","Put on the list")}</Text>
                </Pressable>
              </View>
            </View>}
          </View>
        </NightOfficeModal>}
    </>
  );
  return (
    <View className="bg-theme-background" style={[styles.root, { paddingTop: scroller ? 0 : 6 }]}>
      {/* Scroller: the shared title row and underlined tabs. */}
      {scroller && <>
        <ScreenHeader
          title={t("features.promptPageTitle", "Build")}
          rightContent={<>
            <Pressable onPress={enterOffice} style={styles.scrollerAction} accessibilityRole="button" accessibilityLabel={t("hq.enter", "Enter HQ")}>
              <Text style={styles.scrollerActionText}>{t("hq.short", "HQ")}</Text>
            </Pressable>
            <Pressable onPress={openSheet} style={styles.scrollerAction} accessibilityRole="button" accessibilityLabel={t("features.submitDrawerTitle")}>
              <Icon name="Plus" size={22} color="#FFFFFF" />
            </Pressable>
          </>}
          tabs={<PageTabs value={tab} onChange={changeTab} tabs={TABS.map(({ key, label, count }) => ({ id: key, label, count: count > 0 ? count : undefined }))} />}
        />
        {officeModal}
      </>}
      {/* Back sits above the bento, not inside it. Web's app shell carries the
          back affordance in its own chrome; folding it into the title row here
          cost ~40pt and left "Feature Requests" one device width from
          truncating. */}
      {canPop && !scroller && (
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={10}
          style={styles.backRow}
          accessibilityRole="button"
          accessibilityLabel={t("common.goBack")}
        >
          <Icon name="ArrowLeft" size={20} color="#FAFAFA" />
        </Pressable>
      )}

      {/* Header bento — the whole page header on web at this width. */}
      <View style={[styles.bento, { backgroundColor: 'transparent', overflow: 'hidden' }, scroller && styles.scrollerBento]}>
        {scroller ? null : scenePane ? <SceneGlass radius={16} /> : <NavPillSurface borderRadius={16} />}
        <OnPaneContext.Provider value={!!scenePane}>
        {!scroller && <View style={styles.bentoTop}>
          {iconFailed ? (
            <View style={styles.headerIconFallback}>
              <Icon name="Lightbulb" size={26} color="#FAFAFA" />
            </View>
          ) : (
            <Image
              source={themePageIcon(themeName, 'features')}
              style={styles.headerIcon}
              contentFit="contain"
              transition={150}
              onError={() => setIconFailed(true)}
            />
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.pageTitle} numberOfLines={1}>
              {t("features.promptPageTitle", "Build")}
            </Text>
          </View>
          <PrimaryButton neutral size="sm" title={t("hq.short", "HQ")} accessibilityLabel={t("hq.enter", "Enter HQ")}
            onPress={enterOffice} style={styles.headerAddBtn} />
          {officeModal}
          <PrimaryButton
            size="icon"
            title={t("features.submitDrawerTitle")}
            icon="Plus"
            onPress={openSheet}
            hitSlop={8}
            style={styles.headerAddBtn}
          />
        </View>}

        {/* Search */}
        <View style={styles.searchRow}>
          <View style={[styles.searchWrap, searchField.surface]}>
            <SceneGlass />
            <Icon name="Search" size={16} color="#A1A1AA" />
            <TextInput
              value={search}
              onChangeText={setSearch}
              accessibilityLabel={searchLabel}
              placeholder={searchLabel}
              multiline={false}
              numberOfLines={1}
              placeholderTextColor="#A1A1AA"
              style={[styles.searchInput, FIELD_TEXT, SEARCH_INPUT_CLEAR]}
              returnKeyType="search"
              onFocus={searchField.onFocus}
              onBlur={searchField.onBlur}
            />
            {search.length > 0 && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("sidebar.clearSearch")}
                onPress={() => setSearch.complete(search, "")}
                hitSlop={8}
              >
                <Icon name="X" size={15} color="#A1A1AA" />
              </Pressable>
            )}
          </View>
          {!!wallet && (
            <Pressable
              accessibilityRole="togglebutton"
              accessibilityState={{ checked: mineOnly }}
              onPress={() => { setPerson(null); setSavedOnly(false); setMineOnly(previous => !previous); }}
              style={styles.mineFilter}
            >
              <AccentButtonGradient neutral style={[styles.searchFilter, mineOnly && (scroller ? chipOn : styles.searchFilterActive)]}>
                <Text numberOfLines={1} style={[styles.searchFilterText, scroller && mineOnly && chipTextOn]}>
                  {t("features.myRequests", "My prompts")}
                </Text>
                {mineOnly && <View pointerEvents="none" style={[styles.searchFilterLine, { backgroundColor: savedInk }]} />}
              </AccentButtonGradient>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="togglebutton"
            accessibilityState={{ checked: savedOnly }}
            onPress={() => { setPerson(null); setMineOnly(false); setSavedOnly(previous => !previous); }}
            style={styles.savedFilter}
          >
            <AccentButtonGradient neutral style={[styles.searchFilter, savedOnly && (scroller ? chipOn : styles.searchFilterActive)]}>
              <Text numberOfLines={1} style={[styles.searchFilterText, scroller && savedOnly && chipTextOn]}>
                {t("buildSaved.chip")}
              </Text>
              {savedOnly && <View pointerEvents="none" style={[styles.searchFilterLine, { backgroundColor: savedInk }]} />}
            </AccentButtonGradient>
          </Pressable>
        </View>

        {/* Keep the row style static. An active-only class becomes a style
            callback that can lose its layout in the light theme. */}
        {!scroller && <View style={[styles.tabStrip, isMinimal && styles.minimalTabStrip]}>
          <ScrollView ref={tabScroll} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabRow}
            onLayout={(e) => { tabView.current = e.nativeEvent.layout.width; revealTab(false); }}>
          {TABS.map((tabDef) => {
            const active = tab === tabDef.key;
            return (
              <TouchableOpacity
                key={tabDef.key}
                activeOpacity={0.7}
                onPress={() => changeTab(tabDef.key)}
                onLayout={(e) => {
                  const { x, width } = e.nativeEvent.layout;
                  tabEnds.current[tabDef.key] = x + width;
                  if (active) revealTab(false);
                }}
                style={[
                  styles.tab,
                  active && styles.tabActive,
                  isMinimal && (active ? minimalTabActive : styles.minimalTabIdle),
                ]}
                accessibilityRole="tab"
                accessibilityLabel={tabDef.count > 0 ? `${tabDef.label}, ${formatCount(tabDef.count)}` : tabDef.label}
                accessibilityState={{ selected: active }}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.tabText,
                    active && styles.tabTextActive,
                    isMinimal && { color: active ? MINIMAL_TAB_TEXT_ACTIVE : MINIMAL_TAB_TEXT },
                  ]}
                >
                  {tabDef.label}
                </Text>
                {tabDef.count > 0 && (
                  <View style={styles.tabBadge}>
                    <Text numberOfLines={1} style={styles.tabBadgeText}>{formatCompactNumber(tabDef.count)}</Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
          </ScrollView>
        </View>}

        {/* Keep the author filter reachable when the sort/category strip scrolls. */}
        <View style={styles.bentoFooter}>
          <Pressable
            onPress={() => (person ? setPerson(null) : setPersonPickerOpen(true))}
            accessibilityRole="button"
            accessibilityLabel={person ? t("features.clearPerson", "Show everyone") : t("features.byPerson", "By person")}
            accessibilityState={{ selected: !!person }}
            testID="build-by-person"
            style={[styles.chip, chipHeight, styles.chipRow, styles.personFilter, !!person && chipOn]}
          >
            {!!person && <Icon name="X" size={13} color={scroller && skin ? skin.centreIcon : "#FFFFFF"} />}
            <Text numberOfLines={1} style={[styles.chipText, { flexShrink: 1 }, !!person && chipTextOn]}>
              {person ? personHandle(person, someone()) : t("features.byPerson", "By person")}
            </Text>
          </Pressable>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          // flexGrow: 0 — without it the strip expands to fill the column
          // and squashes the list underneath it.
          onLayout={strip.measure("viewport")}
          style={[styles.strip, styles.bentoFooterSorts]}
          contentContainerStyle={[styles.stripContent, styles.sorts]}
        >
          {!showNotFeasible && <>
            {SORTS.map((s) => (
              <Pressable
                key={s.key}
                onPress={() => setSort(s.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: sort === s.key }}
                onLayout={strip.measure(s.key)}
                style={[
                  styles.chip, chipHeight, strip.inset(s.key), styles.sortChip,
                  strip.viewport && s.key === "most_voted"
                    ? { maxWidth: strip.viewport, minHeight: chipHeight.height, height: "auto" }
                    : null,
                  sort === s.key && chipOn,
                ]}
              >
                <Text style={[styles.chipText, sort === s.key && chipTextOn]}>
                  {t(s.labelKey)}
                </Text>
              </Pressable>
            ))}
            <View onLayout={strip.measure("divider")} style={[styles.filterDivider, strip.inset("divider")]} />
          </>}
          <Pressable
            onPress={() => setCategory("all")}
            accessibilityRole="button"
            accessibilityState={{ selected: category === "all" }}
            onLayout={strip.measure("all")}
            style={[styles.chip, chipHeight, strip.inset("all"), category === "all" && chipOn]}
          >
            <Text style={[styles.chipText, category === "all" && chipTextOn]}>
              {t("features.all")}
            </Text>
          </Pressable>
          {CATEGORY_KEYS.map((key) => (
            <Pressable
              key={key}
              onPress={() => setCategory(key)}
              accessibilityRole="button"
              accessibilityState={{ selected: category === key }}
              onLayout={strip.measure(key)}
              style={[styles.chip, chipHeight, strip.inset(key), category === key && chipOn]}
            >
              <Text style={[styles.chipText, category === key && chipTextOn]}>
                {t(CATEGORY_I18N[key])}
              </Text>
            </Pressable>
          ))}
          {tab === "requests" && (
            <Pressable
              onPress={() => setCategory(NOT_FEASIBLE)}
              accessibilityRole="button"
              accessibilityState={{ selected: category === NOT_FEASIBLE }}
              onLayout={strip.measure(NOT_FEASIBLE)}
              style={[styles.chip, chipHeight, strip.inset(NOT_FEASIBLE), category === NOT_FEASIBLE && chipOn, styles.chipRow]}
            >
              <Text style={[styles.chipText, category === NOT_FEASIBLE && chipTextOn]}>
                {t("copy.2ab63e6ced90", { defaultValue: "Not feasible" })}
              </Text>
              {notFeasibleCount > 0 && (
                <View style={styles.tabBadge}>
                  <Text style={styles.tabBadgeText}>{formatCompactNumber(notFeasibleCount)}</Text>
                </View>
              )}
            </Pressable>
          )}
        </ScrollView>
          <Pressable onPress={() => setSourceOpen(true)} accessibilityRole="button" hitSlop={8} style={styles.sourceLink}>
            <Text style={styles.chipText}>{t('nav.riftnGit')}</Text>
          </Pressable>
        </View>
        </OnPaneContext.Provider>
      </View>

      {/* Content */}
      <MenuViewport>
      <KeyboardAvoidingView style={styles.root} enabled={isIOS} behavior="padding" keyboardVerticalOffset={keyboardOffset}>
        <FlatList
          ref={listRef}
          {...panelEvents}
          // Keep the composer mounted but avoid mounting ten attachment-heavy
          // cards in a single Android batch while the first swipe is starting.
          initialNumToRender={Platform.OS === "android" ? 5 : undefined}
          maxToRenderPerBatch={Platform.OS === "android" ? 3 : undefined}
          windowSize={Platform.OS === "android" ? 7 : undefined}
          innerViewRef={listContentRef}
          onLayout={onListLayout}
          // A reply box grows after it is focused (a picked video's preview
          // sizes itself once loaded, the reply bar, more lines), which pushed
          // the field back under the keyboard. Reveal it again on every growth.
          onContentSizeChange={() => revealListInput(true)}
          onScroll={(e) => { scrollOffsetRef.current = e.nativeEvent.contentOffset.y; }}
          scrollEventThrottle={16}
          keyboardDismissMode="on-drag"
          data={loading || showListError ? [] : items}
          keyExtractor={keyExtractor}
          renderItem={wallRows(renderItem, "requests")}
          // Minimal: rows run edge to edge and butt up — the hairline is the gap.
          contentContainerStyle={{
            paddingHorizontal: flat ? 0 : 8,
            paddingBottom: insets.bottom + 24,
            paddingTop: flat ? 0 : 8,
            gap: flat ? 0 : 12,
          }}
          ListHeaderComponent={<>
            <View collapsable={false} style={tab !== "requests" || showNotFeasible ? PUT_AWAY : undefined}>
              <PromptComposer focusRequest={composerFocus} bugReportFocus={bugReportFocus} onInputFocus={revealListInput} submitting={submitMutation.isPending} onSubmit={async v => {
                const result = await submitMutation.mutateAsync(v);
                setPerson(null); setCategory("all"); setSearch.complete(search, ""); setSort("newest");
                return result;
              }} />
            </View>
            {tab === "options" && items.length > 0 && <Text style={styles.optionsIntro}>{t("features.optionsIntro")}</Text>}
            {tab === "requests" && !isFiltering && !showNotFeasible && <TopBuildersCard compact />}
            {tab === "requests" && !isFiltering && !showNotFeasible && (
              <BuildActivity preview />
            )}
            {privateRequests.length > 0 && (
              <View style={{ gap: 12, marginBottom: 12 }}>
                <View style={styles.privateSectionTitle}>
                  <Icon name="Lock" size={16} color="#E4E4E7" />
                  <Text style={styles.privateTitle}>{t("features.private.sectionTitle", "Private")}</Text>
                </View>
                {privateRequests.map((row) => (
                  <FeatureCard key={row.id} feature={row}
                    authorDisplayName={authorDisplayNames?.[row.author_wallet_address.toLowerCase()]} nameLoading={nameLoading(row.author_wallet_address)} myVote={votes?.[row.id]}
                    onVote={v => handleVote(row, v)} isAuthed={isAuthed} onPostedMeasured={showPostedComment} />
                ))}
              </View>
            )}
            {showLinked && focusedRequest && <FeatureCard feature={focusedRequest}
              authorDisplayName={authorDisplayNames?.[focusedRequest.author_wallet_address.toLowerCase()]} nameLoading={nameLoading(focusedRequest.author_wallet_address)} myVote={votes?.[focusedRequest.id]}
              onVote={v => handleVote(focusedRequest, v)} isAuthed={isAuthed} defaultCommentsOpen={!!focusedCommentId} highlightCommentId={focusedCommentId} onHighlightMeasured={commentScroll.onHighlightMeasured} onPostedMeasured={showPostedComment} />}
          </>}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <DeHubRefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.colors.accent}
            />
          }
          onEndReachedThreshold={PAGE_LEAD}
          onEndReached={() => {
            if (paged && hasNextPage && !isFetchingNextPage) void fetchNextPage();
          }}
          ListFooterComponent={
            (paged && isFetchingNextPage) || (section === "shipped" && !savedOnly && !loading && !showListError && !shipped.complete && items.length > 0) ? (
              <BoardSkeleton count={1} below />
            ) : null
          }
          ListEmptyComponent={(privateRequests.length > 0 || showLinked) && !showListError ? null : loading ? <BoardSkeleton /> : showListError ? (
            <ThemePanel frost style={[styles.emptyBento, Platform.OS === "android" && skin?.card, flat]}>
              <Text style={styles.emptyTitle}>{t("features.loadFailed")}</Text>
              <PrimaryButton title={t("common.retry")} onPress={onRefresh} style={styles.spacedAction} />
            </ThemePanel>
          ) : <ThemePanel frost style={[styles.emptyBento, Platform.OS === "android" && skin?.card, flat]}>
              <Icon name="Lightbulb" size={44} color="#3F3F46" />
              <Text style={styles.emptyTitle}>{emptyCopy.title}</Text>
              {!!emptyCopy.body && <Text style={styles.emptyBody}>{emptyCopy.body}</Text>}
              {/* A filtered prompt that moved to Queued or Shipped is one tap away. */}
              {paged && isFiltering && (inProgressCount > 0 || shippedCount > 0) && (
                <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8, marginTop: 12 }}>
                  {inProgressCount > 0 && (
                    <Pressable accessibilityRole="button" onPress={() => changeTab("shipping")} style={styles.ghostBtnSm}>
                      <Text style={styles.ghostBtnText}>{`${t("features.queued", "Queued")} · ${formatCount(inProgressCount)}`}</Text>
                    </Pressable>
                  )}
                  {shippedCount > 0 && (
                    <Pressable accessibilityRole="button" onPress={() => changeTab("shipped")} style={styles.ghostBtnSm}>
                      <Text style={styles.ghostBtnText}>{`${t("features.shipped")} · ${formatCount(shippedCount)}`}</Text>
                    </Pressable>
                  )}
                </View>
              )}
              {tab === "requests" && !debouncedSearch && (
                <PrimaryButton title={t("features.submitFeatureRequest")} icon="Plus" onPress={openSheet}
                  style={styles.spacedAction} />
              )}
            </ThemePanel>
          }
        />
      </KeyboardAvoidingView>
      </MenuViewport>
      <DeHubRefreshMark refreshing={refreshing} />
      {sourceOpen && <ClientSource close={() => setSourceOpen(false)} />}
      {personPickerOpen && (
        <BuildPersonPicker
          visible
          onPick={(next) => { setPerson(next); setMineOnly(false); setSavedOnly(false); }}
          onClose={() => setPersonPickerOpen(false)}
        />
      )}
    </View>
  );
}

/**
 * Glass fill for an active tab / chip / primary button — the flat equivalent of
 * web's `bg-gradient-to-br from-white/20 via-white/10 to-white/5` plus its
 * white/30 hairline.
 */
const GLASS_BG = "rgba(255,255,255,0.12)";
const GLASS_BORDER = "rgba(255,255,255,0.30)";

const styles = StyleSheet.create({
  root: { flex: 1 },
  promptPanel: { padding: 16, borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "#18181B", marginBottom: 12 },
  promptHeading: { color: "#FAFAFA", fontSize: 18, fontWeight: "700", marginBottom: 4 },
  promptHint: { color: "#A1A1AA", fontSize: 12, lineHeight: 18 },
  promptInput: { height: 112, marginTop: 12, fontSize: 15, lineHeight: 22 },
  promptPreviews: { flexGrow: 0, marginTop: 12 },
  promptAttachment: { width: 112, marginRight: 8 },
  promptThumbnail: { height: 80, borderRadius: 10, overflow: "hidden" },
  promptVideoBlank: { backgroundColor: "#18181B" },
  promptPlay: {
    position: "absolute",
    left: 4,
    bottom: 4,
    width: 24,
    height: 24,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.7)",
    alignItems: "center",
    justifyContent: "center",
  },
  promptFilename: { fontSize: 10, color: "#A1A1AA", marginTop: 4 },
  promptToolbar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", marginVertical: 12, gap: 8 },
  promptAttach: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 36, borderRadius: 12 },
  promptAttachText: { color: "#A1A1AA", fontSize: 14, fontWeight: "500" },
  privateRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingVertical: 4, marginBottom: 4 },
  privateTitle: { color: "#E4E4E7", fontSize: 14, fontWeight: "600" },
  privateBanner: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.14)", backgroundColor: "rgba(255,255,255,0.05)", paddingHorizontal: 12, paddingVertical: 8, marginTop: 8 },
  privateBannerText: { flex: 1, color: "#D4D4D8", fontSize: 13, lineHeight: 18 },
  privateSectionTitle: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 4 },
  promptCount: { color: "#808089", fontSize: 11 },
  promptWritingTools: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 18 },
  promptDetails: { flexDirection: "row", alignItems: "center", gap: 6, paddingTop: 12 },

  // Header bento — zinc-900, 16pt radius, 16pt padding, 8pt page gutter.
  bento: {
    backgroundColor: "#18181B",
    borderRadius: 16,
    padding: 16,
    marginHorizontal: 8,
    marginTop: 4,
  },
  // Edge to edge; the 16pt padding is what keeps the header off the screen edge.
  minimalBento: { ...minimalRow, marginHorizontal: 0 },
  scrollerBento: { borderRadius: 0, marginHorizontal: 0, marginTop: 0, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 8 },
  scrollerAction: { minWidth: 36, height: 36, alignItems: "center", justifyContent: "center" },
  scrollerActionText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  bentoTop: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 16 },
  backRow: {
    width: 40,
    height: 40,
    marginLeft: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  headerIcon: { width: 48, height: 48, flexShrink: 0 },
  headerIconFallback: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  pageTitle: { color: "#FFFFFF", fontSize: 20, fontWeight: "700" },
  headerAddBtn: { flexShrink: 0 },

  // Search — 40pt with shared inset focus treatment.
  searchRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 },
  mineFilter: { maxWidth: "36%", flexShrink: 1 },
  savedFilter: { maxWidth: "30%", flexShrink: 1 },
  searchFilter: {
    height: 40, paddingHorizontal: 10, flexDirection: "row", gap: 6,
    alignItems: "center", justifyContent: "center",
  },
  searchFilterActive: { backgroundColor: "rgba(255,255,255,0.20)", borderColor: GLASS_BORDER },
  searchFilterLine: { position: "absolute", left: 10, right: 10, bottom: 4, height: 2, borderRadius: 1 },
  searchFilterText: { color: "#FFFFFF", fontSize: 14, fontWeight: "500", flexShrink: 1 },
  searchWrap: {
    flex: 1,
    minWidth: 104,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  searchInput: { flex: 1, alignSelf: "stretch", minWidth: 0, color: "#FFFFFF", fontSize: 14, paddingHorizontal: 0 },

  // Tab strip — 48pt outer, three 40pt tabs.
  optionsIntro: { color: "#A1A1AA", fontSize: 13, lineHeight: 18, paddingHorizontal: 4, marginBottom: 12 },
  boardSkeleton: { gap: 12 },
  tabRow: { flexGrow: 1, gap: 4 },
  tabStrip: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 12,
    backgroundColor: "rgba(39,39,42,0.4)",
    marginBottom: 12,
  },
  tab: {
    flexGrow: 1,
    height: 40,
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 6,
    // Always bordered, transparent when inactive: adding the border only on the
    // active tab would shift its label by a pixel on every switch.
    borderWidth: 1,
    borderColor: "transparent",
  },
  tabActive: { backgroundColor: GLASS_BG, borderColor: GLASS_BORDER },
  minimalTabStrip: { ...minimalTabStrip, padding: 0, gap: 0 },
  // Keeps the 1pt transparent side/top border so the label doesn't shift a
  // pixel when the tab turns active.
  minimalTabIdle: { backgroundColor: "transparent", borderColor: "transparent", borderBottomWidth: 0 },
  // Words keep their size: a row too long for a phone slides sideways. Android
  // draws a label that has to shrink cut off first.
  tabText: { color: "#808089", fontSize: 12, fontWeight: "500" },
  tabTextActive: { color: "#FFFFFF" },
  tabBadge: {
    flexShrink: 0,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: "rgba(255,255,255,0.10)",
  },
  tabBadgeText: { color: "rgba(255,255,255,0.7)", fontSize: 9.5, fontWeight: "600" },

  // Category pills + sort tabs.
  strip: { flexGrow: 0 },
  stripContent: { gap: 8, paddingBottom: 4, alignItems: "center" },
  bentoFooter: { flexDirection: "row", alignItems: "center", gap: 8 },
  personFilter: { maxWidth: "38%", marginBottom: 4, paddingHorizontal: 8, borderColor: "#3F3F46" },
  // Not `flex: 1`: the strip's own flexGrow 0 wins over it and left it 0 wide.
  bentoFooterSorts: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  // Keep the sort chips compact beside the pinned author filter.
  sorts: { gap: FILTER_GAP },
  sortChip: { paddingHorizontal: 10 },
  filterDivider: { width: StyleSheet.hairlineWidth, alignSelf: "stretch", marginVertical: 6, backgroundColor: "rgba(255,255,255,0.12)" },
  sourceLink: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0, paddingVertical: 6 },
  chip: {
    flexShrink: 0,
    paddingHorizontal: 12,
    // A fixed height, not vertical padding: text-only chips in a centred
    // horizontal ScrollView were measured into the strip's leftover height on
    // Android and rendered with their labels cut through the middle.
    height: 32,
    justifyContent: "center",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "transparent",
  },
  chipActive: { backgroundColor: GLASS_BG, borderColor: GLASS_BORDER },
  chipText: { color: "#A1A1AA", fontSize: 13.5, lineHeight: 18, fontWeight: "500", flexShrink: 0 },
  chipTextActive: { color: "#FFFFFF" },

  // Cards.
  card: {
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.03)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    padding: 12,
  },
  minimalCard: { ...minimalRow, borderRadius: 0, paddingHorizontal: 16 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  cardHeadText: { flex: 1, minWidth: 0 },
  authorName: { fontSize: 14, fontWeight: "600" },
  handleRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 1 },
  handle: { fontSize: 12, flexShrink: 1 },
  dot: { color: "#52525B", fontSize: 12 },
  time: { color: "#808089", fontSize: 12, flexShrink: 0 },
  menuBtn: { flexShrink: 0, width: 28, height: 28, alignItems: "center", justifyContent: "center" },

  cardTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", lineHeight: 18 },
  cardDesc: { color: "#A1A1AA", fontSize: 14, lineHeight: 22 },

  mediaSingle: {
    width: "100%",
    height: 220,
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    backgroundColor: "rgba(0,0,0,0.30)",
  },
  mediaGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  mediaTile: {
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    backgroundColor: "rgba(0,0,0,0.30)",
  },
  playBadge: {
    position: "absolute",
    right: 8,
    bottom: 8,
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.6)",
  },

  catBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.20)",
  },
  catBadgeText: { color: "#D4D4D8", fontSize: 10, fontWeight: "500", flexShrink: 0 },

  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 4,
  },
  actionRowWaiting: { opacity: 0 },
  actionBtn: { flexDirection: "row", alignItems: "center", gap: 4 },
  actionCount: { color: "#8B8D90", fontSize: 12 },

  // Comments.

  // Empty / error bento.
  emptyBento: {
    backgroundColor: "#18181B",
    borderRadius: 16,
    padding: 32,
    alignItems: "center",
    gap: 8,
  },
  emptyTitle: { color: "#FFFFFF", fontSize: 15, fontWeight: "600", textAlign: "center" },
  emptyBody: { color: "#808089", fontSize: 13, textAlign: "center" },

  // Buttons.
  spacedAction: { marginTop: 8 },
  ghostBtnSm: {
    marginTop: 8,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 12,
    justifyContent: "center",
  },
  ghostBtnText: { color: "#A1A1AA", fontSize: 14, fontWeight: "500", flexShrink: 0 },
  disabled: { opacity: 0.4 },

  // Submit sheet.
  // GlassModal draws the panel and caps its height; this only pads it and
  // lets the form's ScrollView shrink inside that cap.
  sheet: {
    flexShrink: 1,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 16,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  sheetTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "700", flexShrink: 1 },
  sheetClose: {
    flexShrink: 0,
    width: 32,
    height: 32,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#27272A",
  },
  fieldLabel: { color: "#A1A1AA", fontSize: 12, fontWeight: "500", marginBottom: 4, marginTop: 12 },
  fieldLabelMuted: { color: "#52525B", fontWeight: "400" },
  editLabel: { color: "#808089", fontSize: 12, marginBottom: 4 },
  reasonBox: {
    gap: 8,
    marginBottom: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(255,255,255,0.04)",
  },
  reasonText: { color: "#A1A1AA", fontSize: 12, lineHeight: 18 },
  reasonLabel: { color: "#D4D4D8", fontWeight: "600" },
  chipRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  input: {
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#FFFFFF",
    fontSize: 14,
  },
  textarea: { minHeight: 100, textAlignVertical: "top" },
  textareaSm: { minHeight: 60, textAlignVertical: "top" },
  counter: { color: "#808089", fontSize: 11, textAlign: "right", marginTop: 4 },
  catWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  sheetChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  sheetChipActive: { backgroundColor: "#FFFFFF" },
  sheetChipText: { color: "#A1A1AA", fontSize: 12, fontWeight: "500", flexShrink: 0 },
  // Themes with a control material repaint every neutral pill the same, so
  // the picked one would read like the rest. The tick and weight survive it.
  sheetChipTextActive: { color: "#000000", fontWeight: "700" },

  pickGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  pickTile: {
    width: "31%",
    aspectRatio: 1,
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  // The buttons only place the chip: a dark-surface Pressable's own fill is
  // turned into see-through glass, which vanished over light screenshots.
  pickMarkup: {
    position: "absolute",
    top: 4,
    left: 4,
    width: 26,
    height: 26,
  },
  pickRemove: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 26,
    height: 26,
  },
  pickChip: {
    flex: 1,
    borderRadius: 13,
    backgroundColor: "hsla(0,0%,0%,0.78)",
    borderWidth: 1,
    borderColor: "hsla(0,0%,100%,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  mediaAdd: {
    height: 96,
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(255,255,255,0.10)",
    backgroundColor: "rgba(24,24,27,0.5)",
  },
  mediaAddText: { color: "#808089", fontSize: 12, flexShrink: 0 },
});
