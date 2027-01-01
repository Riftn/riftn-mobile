import { usePerfProbe } from "../libs/perfTrace";
import { useFeedScrollLifecycle } from "../hooks/useFeedScrollLifecycle";
import { getAssistantPrefs, saveAssistantPrefs } from '../services/assistantActions.service';
import { DIGITAL_PURCHASES_ENABLED, IS_APP_STORE_BUILD } from '../config/storefront';
import { translateCopy as _translateCopy } from '../i18n/copy';
import { useTranslation as _useCopy } from 'react-i18next';
import { useVideoDownload } from "../context/VideoDownloadContext";
/**
 * AI Assistant.
 * =============
 * The mobile counterpart of dehubweb's `/app/assistant`. Everything the web
 * page routes, this routes the same way and in the same order, because the
 * classification is what decides whether a sentence costs money:
 *
 *   fal.ai tool  →  video  →  image (poster if DeHub-branded)  →  chat
 *
 * Chat streams token-by-token off `general-ai-chat` and names the tools the
 * agent runs while it works. Paid generations quote and charge server-side
 * in live DHB: the wallet signs one transfer for the quoted price and the
 * generate call verifies it on chain — see `hooks/useAiPayment.ts`.
 *
 * RULE (web's, and it applies here): all assistant text renders through
 * MarkdownText. `AssistantBubble` owns that.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { t } from "i18next";
import {
  AppState,
  View,
  Text,
  FlatList,
  Image,
  ActivityIndicator,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { useAppTheme } from '../context/ThemeContext';
import { getNFT, type GetNFTsResult } from '../services/nft.service';
import { useNavigation, useRoute } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useIsScreenFocused } from '../hooks/useFocusedInterval';
import AssistantHeader from '../components/Assistant/AssistantHeader';
import AssistantBubble from '../components/Assistant/AssistantBubble';
import AssistantInputBar from '../components/Assistant/AssistantInputBar';
import AssistantActionCard from '../components/Assistant/AssistantActionCard';
import { isRequestBoardCommand } from '../libs/feature-prompt';
import { type QuickAction } from '../components/Assistant/QuickActionChips';
import AssistantStage from '../components/Assistant/AssistantStage';
import ThinkingDots from '../components/Assistant/ThinkingDots';
import Animated, { FadeIn, FadeInDown, FadeOut, useAnimatedStyle } from 'react-native-reanimated';
import { isLowEndDevice } from '../libs/deviceTier';
import { newTurnId, turnStartedAt } from '../libs/turnId';
import { rememberTime } from '../libs/usualTime';
import { useVoiceChat } from '../hooks/useVoiceChat';
import { useJobPayment } from '../hooks/useAiPayment';
import ChatHistorySheet from '../components/Assistant/ChatHistorySheet';
import WhenOpened from '../components/ui/WhenOpened';
import SupportTicketSheet, { useMySupportTickets } from '../components/Assistant/SupportTicketSheet';
import CreditPaywallSheet from '../components/Assistant/CreditPaywallSheet';
import AssistantSettingsSheet, {
  type AssistantSettings,
} from '../components/Assistant/AssistantSettingsSheet';
import AssistantStyleSheet from '../components/Assistant/AssistantStyleSheet';
import TemplatesSheet from '../components/Assistant/TemplatesSheet';
import Icon from '../components/ui/Icon';
import { applyTemplate, getTemplate, type CreatorTemplate } from '../libs/creatorTemplates';
import ViralTemplateShowcase from '../components/Assistant/ViralTemplateShowcase';
import { VIRAL_EFFECTS, VIRAL_EFFECT_MODEL, viralEffect } from '../config/viral-effects';
import { MOTION_TEMPLATE_PROMPT, viralTemplate, type ViralTemplate } from '../config/viral-templates';
import MusicConfirmSheet, { type MusicParams } from '../components/Assistant/MusicConfirmSheet';
import PosterConfigSheet, { type PosterConfig } from '../components/Assistant/PosterConfigSheet';
import MentionSuggestions from '../components/common/MentionSuggestions';
import { useAuthState, useUser } from '../context/AuthContext';
import { getAuthToken } from '../libs/auth.utils';
import { useAIConversation, type ConversationEntry } from '../hooks/useAIConversation';
import { useKeyboardRide } from '../hooks/useKeyboardRide';
import { useMentions } from '../hooks/useMentions';
import {
  streamAIChat,
  generateImage,
  startVideoGeneration,
  pollVideoGeneration,
  startAiTool,
  pollAiTool,
  isImageRequest,
  isVideoRequest,
  requiresLogoAsset,
  isCreativeLogoRequest,
  isDeHubBrandedImageRequest,
  detectAiToolRequest,
  buildDeHubBrandPrompt,
  describeTools,
  AIServiceError,
  type AIChatMessage,
  type AIUserContext,
} from '../services/ai.service';
import {
  AI_TOOL_MODELS,
  CATEGORY_LABELS,
  DEFAULT_CHAT_MODEL,
  currentChatModel,
  DEFAULT_IMAGE_MODEL,
  DEFAULT_TOOL_FOR_CATEGORY,
  DEFAULT_VIDEO_MODEL,
  DEHUB_BRAND_IMAGE_MODEL,
  IMAGE_MODEL_OPTIONS,
  VIDEO_MODELS,
  type VideoModelKey,
  VIDEO_MODEL_OPTIONS,
  getToolsByCategory,
  IMAGE_MODELS,
  imageModelSupportsEdit,
  videoBaseCostUsd,
  videoSupportsImage,
  videoSupportsText,
  type AiToolCategory,
} from '../config/ai-models.constants';
import { AI_ASSISTANT_STYLE_OPTIONS } from '../config/ai-styles.constants';
import { openCroppedImagePicker } from '../libs/assets.util';
import {
  bundledLogoDataUrl,
  buildMediaDraft,
  copyImage,
  saveToLibrary,
  shareAudio,
  materialise,
  AUDIO_MIME_BY_EXT,
  toImageDataUrl,
} from '../libs/assistantMedia';
import { getDeviceLanguage } from '../services/translation.service';
import { toastError, toastSuccess } from '../libs/toast';
import { ScreenNames } from '../navigation/ScreenNames';
import { importGeneratedMedia } from '../libs/editor/importGeneratedMedia';
import { generatedProject } from '../libs/editor/generatedProject';
import { saveProject, MediaTooLargeError } from '../libs/editor/storage';
import { createLogger } from '../libs/logger';
import SignInGate from '../components/auth/SignInGate';
import ScreenHeader from '../components/ScreenHeader';
import CreatorReferenceAssets from '../components/Assistant/CreatorReferenceAssets';
import { remapAssetMentions } from '../libs/creatorAssetMentions';
import CreatorStudioControls from '../components/Assistant/CreatorStudioControls';
import ListFade, { fadeEdge } from '../components/ui/ListFade';
import MotionLibraryShowcase from '../components/Assistant/MotionLibraryShowcase';
import { findMotionClip, motionAspect, motionModel, type MotionClip } from '../libs/motionLibrary';
import * as CreatorFileSystem from 'expo-file-system/legacy';
import SubscriptionCreditsPill from '../components/SubscriptionCreditsPill';
import { CREATOR_DEFAULTS, creatorModels, creatorInputIssue, creatorVideoOptions, creatorVideoQuoteHints, normalizeCreatorSettings, prepareCreatorPrompt, creatorPromptLimit, creatorSettingsForEditorDraft, type CreatorMode, type CreatorStudioSettings, type CreatorReferenceAsset } from '../libs/creatorStudio';
import { failedJobText, refusalIn } from '../libs/creatorRefusal';
import { runCreatorBatch } from '../libs/creatorBatch';
import { creatorAssetId } from '../libs/creatorAssetId';
import * as CreatorCrypto from 'expo-crypto';
import { useMarketingStudioDraft } from '../hooks/useMarketingStudioDraft';
import { generationDraftForOwner } from '../libs/editor/generationDraft';
import GenerationExample from '../components/Assistant/GenerationExample';
import { MODEL3D_MODELS } from '../config/model3d-models.constants';
import { uploadLocalFileToBucket, fileExtension } from '../libs/storage-upload';
import { runModel3d } from '../services/ai.service';
import { saveCreatorAsset, type CreatorAssetToSave } from '../services/creator.service';
import { runCreatorAudio } from '../services/creator-audio.service';
import { creatorAudioIssue, CREATOR_AUDIO_TASKS } from '../libs/creatorAudio';
import { useQueryClient } from '@tanstack/react-query';
import { avatarRadius } from "../libs/avatar-shape";

const log = createLogger('AIChatScreen');
const errorCodeOf = (err: unknown) => (err instanceof AIServiceError ? err.errorCode : undefined);
const AI_AVATAR = require('../assets/web-icons/ai-assistant-avatar.png');
// The wordmark on its own dark card, so it reads on light themes too.
const BRAND_CARD = 'https://riftn.com/og-image.png';

const TAB_BAR_HEIGHT = 80;
const LIST_FADE = 20;
const LIST_EDGE = fadeEdge(LIST_FADE);
const POLL_INTERVAL_MS = 5000;
/**
 * Clip length every render asks for. Web's composer exposes a duration slider;
 * this screen does not, so the figure is fixed — and it has to be the same
 * number in the request, the quote and the per-second row prices, or the
 * paywall shows one price and the server charges another.
 */
const VIDEO_DURATION_SECONDS = 5;

/** Keys that let a render survive the app being closed, as web's do a reload. */
const PENDING_VIDEO_KEY = 'dehub-pending-video';
const PENDING_TOOL_KEY = 'dehub-pending-ai-tool';
const SETTINGS_KEY = 'dehub-assistant-settings';

interface PendingVideo {
  predictionId: string;
  provider?: string;
  falAppId?: string;
  /** Id of the placeholder turn this render fills in. */
  messageId: string;
  content: string;
  /** Thread the placeholder lives in, so the result lands even if another thread is open. */
  conversationId?: string;
  /** For how long this maker usually takes (libs/usualTime). */
  maker?: string;
}

async function readLyrics(tokenId: number) {
  const { result: post } = await getNFT(tokenId);
  if (Number(post?.tokenId) !== tokenId || post.streamInfo?.allowLyricSongs !== true
    || post.postType !== 'feed-simple' || !post.description?.trim() || post.articleBody || post.isQuotePost
    || post.isDeleted || post.isHidden || post.minterUser?.isPrivate || post.creator?.isPrivate
    || post.plans?.length || post.plansDetails?.length || post.streamInfo.isPayPerView || post.streamInfo.isLockContent
    || post.is_ppv || post.is_locked || post.spoilerText || (post.contentRating ?? 'safe') !== 'safe'
    || (post.visibility ?? 'public') !== 'public' || (post.quotePolicy ?? 'public') !== 'public') {
    throw new Error('Lyrics unavailable');
  }
  return post;
}

interface PendingTool {
  lyricsPostId?: number;
  kind?: 'model3d';
  requestId: string;
  appId: string;
  toolKey: string;
  statusUrl?: string;
  responseUrl?: string;
  messageId: string;
  content: string;
  conversationId?: string;
  /** For how long this maker usually takes (libs/usualTime). */
  maker?: string;
}

/** 3D models read JPG and PNG only, and phones and our own library hold plenty of WebP. */
async function plainPicture(uri: string): Promise<string> {
  if (/\.(jpe?g|png)(\?|$)/i.test(uri) || /^data:image\/(jpeg|png)/.test(uri)) return uri;
  try {
    const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
    return (await manipulateAsync(uri, [], { compress: 1, format: SaveFormat.PNG })).uri;
  } catch (error) {
    log.warn('could not redraw the 3D picture:', error);
    return uri;
  }
}

async function hostCreatorImage(uri: string, asset?: CreatorReferenceAsset): Promise<string> {
  if (uri.startsWith('https://') && asset?.sourceClipId) {
    if (!CreatorFileSystem.cacheDirectory) throw new Error(_translateCopy("copy.2b3a717c2c9c", { defaultValue: "There's no room to save this on your phone." }));
    const local = `${CreatorFileSystem.cacheDirectory}creator-source-${Date.now()}-${asset.sourceClipId}.mp4`;
    try {
      const result = await CreatorFileSystem.downloadAsync(`https://dehub.io/api/creator-motion-source?id=${encodeURIComponent(asset.sourceClipId)}`, local);
      const info = await CreatorFileSystem.getInfoAsync(local);
      if (result.status !== 200 || !info.exists || info.size > 100 * 1024 * 1024) throw new Error(_translateCopy("copy.0d752fdfe929", { defaultValue: "This source clip is unavailable or exceeds 100 MB." }));
      return await uploadLocalFileToBucket({ bucket: 'ai-media-uploads', path: `creator-sources/${Date.now()}-${asset.sourceClipId}.mp4`, uri: local });
    } finally { await CreatorFileSystem.deleteAsync(local, { idempotent: true }).catch(() => {}); }
  }
  if (uri.startsWith('https://')) return uri;
  const extension = fileExtension({ uri, fileName: asset?.label }, asset?.kind === 'video' ? 'mp4' : 'jpg');
  return uploadLocalFileToBucket({ bucket: 'ai-media-uploads',
    path: `creator-sources/${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`, uri });
}

const DEFAULT_SETTINGS: AssistantSettings = {
  chatModel: DEFAULT_CHAT_MODEL,
  imageModel: DEFAULT_IMAGE_MODEL,
  videoModel: DEFAULT_VIDEO_MODEL,
  voice: 'female',
  alwaysSpeakReplies: false,
};

/**
 * Which renderer a poster config asks the server for. An explicit cinematic
 * archetype opts into the diffusion "scene" pipeline; anything else gets the
 * on-brand SM Template banner.
 *
 * This also decides whether to show the paywall: template banners are drawn by
 * our own code server-side and are not charged, so quoting for one would ask
 * for money the server will not take — and could send someone through an
 * on-chain top-up for a free render.
 */
const posterRenderer = (cfg: PosterConfig): 'template' | 'scene' =>
  cfg.style === 'dehub-template' || cfg.style === 'auto' ? 'template' : 'scene';

export interface EmbeddedCreatorProps {
  embedded?: boolean;
  editorDraft?: import('../libs/editor/generationDraft').GenerationDraft | null;
  onGenerated?: (source: import('../libs/editor/importGeneratedMedia').GeneratedMediaSource) => void;
  onUseGenerated?: (url: string, kind: 'image' | 'video' | 'audio') => Promise<void>;
  /** A 3D result for the editor, which turns it into a clip. */
  onGeneratedModel?: (url: string, name?: string) => void;
}

function AIChatScreenInner({ studio = false, embedded = false, editorDraft: requestedDraft, onGenerated, onUseGenerated, onGeneratedModel }: EmbeddedCreatorProps & { studio?: boolean }) {
  usePerfProbe("AIChatScreen");
  const editorRequests = useRef(new Set<string>());
  const deliveredEditorResults = useRef(new Set<string>());
  const appliedEditorDraft = useRef<EmbeddedCreatorProps['editorDraft']>(null);
  const { t: _copy } = _useCopy();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const linkedAction = route.params?.requestDraft ?? route.params?.action;
  const scrollerTheme = useAppTheme().theme === 'scroller';
  const user = useUser();
  const downloadVideo = useVideoDownload();
  const [editingMediaUrl, setEditingMediaUrl] = useState<string | null>(null);
  const editorImport = useRef<AbortController | null>(null);
  useEffect(() => () => editorImport.current?.abort(), []);
  const { isSignedIn, needsUsername } = useAuthState();
  const [supportVisible, setSupportVisible] = useState(false);
  // Read once for the header badge. The sheet runs the same query, so opening
  // it costs no second request.
  const { data: supportTickets } = useMySupportTickets(!!user);
  // The composer goes up and down with the keys, frame by frame, and the page
  // above it gives way. At rest it sits over the tab bar.
  const composerRest = studio ? 0 : TAB_BAR_HEIGHT;
  const { ref: composerRef, lift: keysLift } = useKeyboardRide(studio ? 'studio' : 'assistant');
  const composerRide = useAnimatedStyle(() => ({ marginBottom: Math.max(composerRest, keysLift.value) }), [composerRest]);
  const flatListRef = useRef<FlatList<AIChatMessage>>(null);
  // Follow the newest text only while the reader sits at the bottom. Scrolling
  // up mid-answer leaves them where they are and offers "Jump to latest".
  const followBottom = useRef(true);
  const userDragging = useRef(false);
  const [showJump, setShowJump] = useState(false);
  const lowEnd = isLowEndDevice();
  // Turns sent from this screen slide in once; history loads without motion.
  const freshTurns = useRef(new Set<string>());
  // Text and picture the send cleared, put back if the answer fails.
  const sendDraft = useRef<{ text: string; image: string | null } | null>(null);

  const walletAddress = user?.walletAddress || user?.address || null;
  const suppliedDraft = useMemo(() => generationDraftForOwner(requestedDraft, walletAddress), [requestedDraft, walletAddress]);
  const userId = walletAddress || 'anon';
  const {
    conversationId, draftScope,
    getConversationId,
    patchStoredMessage,
    messages,
    conversations,
    loading: historyLoading,
    historyFailed,
    restoring,
    startNewConversation,
    isStale,
    appendLocalMessage,
    loadConversation,
    saveMessage,
    deleteConversation,
    clearAll,
    refreshConversations,
  } = useAIConversation(userId, studio ? 'creator' : 'assistant');


  const [isLoading, setIsLoading] = useState(false);
  // What is being made before it has a turn of its own in the thread. That turn takes its id, so it stays in the same row.
  const [making, setMaking] = useState<NonNullable<AIChatMessage['making']> & { id: string; landed?: boolean } | null>(null);
  // Its turn is in the thread now. The run itself is over once that is saved.
  const landMaking = useCallback(() => setMaking((now) => now && { ...now, landed: true }), []);
  const [activeTools, setActiveTools] = useState<string[]>([]);
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  /** The in-flight assistant answer: rendered as a bubble, saved only on done. */
  const [streamingContent, setStreamingContent] = useState<string | null>(null);

  const [settings, setSettings] = useState<AssistantSettings>(DEFAULT_SETTINGS);
  const [selectedStyle, setSelectedStyle] = useState<string>('normal');

  const [historyVisible, setHistoryVisible] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [styleVisible, setStyleVisible] = useState(false);
  const [posterVisible, setPosterVisible] = useState(false);
  const [lyricsSource, setLyricsSource] = useState<GetNFTsResult | null>(null);
  const [pendingMusicStyle, setPendingMusicStyle] = useState<string | undefined>();
  const [musicVisible, setMusicVisible] = useState(false);

  const [pendingPrompt, setPendingPrompt] = useState('');
  const [pendingTemplateId, setPendingTemplateId] = useState<string | null>(null);
  const [pendingSourceImage, setPendingSourceImage] = useState<string | undefined>();
  const [pendingLogoImage, setPendingLogoImage] = useState<string | undefined>();
  const [pendingPosterConfig, setPendingPosterConfig] = useState<PosterConfig | null>(null);
  const [pendingToolLyrics, setPendingToolLyrics] = useState<string | undefined>();

  const [imagePaywallVisible, setImagePaywallVisible] = useState(false);
  const [videoPaywallVisible, setVideoPaywallVisible] = useState(false);
  const [toolPaywallVisible, setToolPaywallVisible] = useState(false);
  const [toolCategory, setToolCategory] = useState<AiToolCategory>('music');
  const [selectedToolId, setSelectedToolId] = useState<string>('minimax-music');
  const [imageModelOverride, setImageModelOverride] = useState<string | null>(null);
  /** The creator template armed on the composer, if any. */
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [assetPickerVisible, setAssetPickerVisible] = useState(false);
  const [templatesVisible, setTemplatesVisible] = useState(false);
  const activeTemplate = getTemplate(templateId);
  const editorDraft = studio ? creatorSettingsForEditorDraft(suppliedDraft ?? generationDraftForOwner(route.params?.editorDraft, walletAddress)) : null;
  const initialMode: CreatorMode = route.params?.mode in CREATOR_DEFAULTS ? route.params.mode : 'image';
  const { settings: studioSettings, setSettings: setStudioSettings, input, setInput, handoff: campaignDraft, appliedDraftId, setAppliedDraftId, draftReferences } = useMarketingStudioDraft({
    campaign: route.params?.marketingHandoff, owner: walletAddress, scope: draftScope, studio, editorDraft: editorDraft?.draft,
    initialSettings: () => editorDraft?.settings ?? normalizeCreatorSettings({ ...CREATOR_DEFAULTS[initialMode],
      model: route.params?.workflow === 'swap' ? 'kling-o3-edit' : route.params?.workflow === 'motion' ? 'kling-3-motion' : CREATOR_DEFAULTS[initialMode].model }),
  });
  useEffect(() => {
    if (!campaignDraft) return;
    setAttachedImage(null);
    setTemplateId(null);
  }, [campaignDraft?.id, walletAddress]);
  useEffect(() => {
    if (studio && route.params?.workflow) setTemplateId(route.params.workflow === 'swap' ? 'reference-character-swap' : 'reference-copy-motion');
  }, [studio, route.params?.workflow]);
  const appliedClipRoute = useRef<string | undefined>(undefined);
  const pickMotionClip = useCallback((clip: MotionClip, workflow: 'swap' | 'motion') => {
    draftReferences.modified();
    const model = motionModel(clip, workflow);
    setTemplateId(model === 'kling-3-motion' ? 'reference-copy-motion' : 'reference-character-swap');
    setStudioSettings(previous => normalizeCreatorSettings({ ...previous, mode: 'video', model, effect: undefined,
      aspect: motionAspect(clip), durationSeconds: Math.ceil(clip.seconds),
      referenceAssets: [...(previous.referenceAssets?.filter(asset => asset.kind === 'image') ?? []),
        { uri: clip.url, label: clip.name, kind: 'video', seconds: clip.seconds, posterUrl: clip.poster, sourceClipId: clip.id }] }));
  }, [setStudioSettings]);
  useEffect(() => {
    const clipId = route.params?.clip;
    if (!studio || !clipId || appliedClipRoute.current === clipId) return;
    let cancelled = false;
    findMotionClip(clipId).then(clip => {
      if (cancelled) return;
      if (clip) { appliedClipRoute.current = clipId; pickMotionClip(clip, route.params?.workflow === 'motion' ? 'motion' : 'swap'); }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [studio, route.params?.clip, route.params?.workflow, pickMotionClip]);
  useEffect(() => {
    const prepared = creatorSettingsForEditorDraft(suppliedDraft);
    if (!prepared) return;
    if (prepared.draft.references && studioSettings.mode === prepared.settings.mode && draftReferences.adopt(prepared.draft.draftId, Boolean(prepared.draft.draftId && appliedDraftId === prepared.draft.draftId))) {
      setStudioSettings(previous => normalizeCreatorSettings({ ...previous, referenceAssets: prepared.settings.referenceAssets }));
      setAttachedImage(prepared.settings.referenceAssets?.find(asset => asset.kind === 'image')?.uri ?? null);
    }
    if (appliedEditorDraft.current === suppliedDraft || (suppliedDraft?.draftId && appliedDraftId === suppliedDraft.draftId)) return;
    if (studioSettings.mode !== prepared.settings.mode) { setStudioSettings(prepared.settings); return; }
    setStudioSettings(prepared.settings);
    setInput(prepared.draft.prompt);
    setTemplateId(null);
    appliedEditorDraft.current = suppliedDraft;
    setAppliedDraftId(prepared.draft.draftId ?? null);
  }, [suppliedDraft, studioSettings.mode, setInput, setStudioSettings, appliedDraftId, setAppliedDraftId]);
  const effectMode = studio && studioSettings.mode === 'video' && studioSettings.model === VIRAL_EFFECT_MODEL;
  const appliedEffectRoute = useRef<string | undefined>(undefined);
  const pendingMotionPrompt = useRef(false);
  const pickEffect = useCallback((effect: ViralTemplate) => {
    draftReferences.modified();
    setTemplateId(null);
    if (effect.motionSeconds && effect.preview) {
      pendingMotionPrompt.current = true;
      setStudioSettings(previous => normalizeCreatorSettings({ ...previous, mode: 'video', model: 'kling-3-motion', effect: undefined,
        durationSeconds: Math.ceil(effect.motionSeconds!), resolution: '1080p', referenceAssets: [
          ...(previous.referenceAssets?.filter(asset => asset.kind === 'image').slice(0, 1) ?? []),
          { kind: 'video', uri: effect.preview!, label: effect.displayName ?? effect.name, seconds: effect.motionSeconds, posterUrl: effect.poster },
        ] }));
      return;
    }
    setStudioSettings(previous => normalizeCreatorSettings({ ...previous, mode: 'video', model: VIRAL_EFFECT_MODEL,
      effect: effect.name, durationSeconds: 5, resolution: '720p', referenceAssets: previous.referenceAssets?.filter(asset => asset.kind === 'image').slice(0, 1) }));
  }, [setStudioSettings]);
  useEffect(() => {
    const effect = viralTemplate(route.params?.effect);
    if (studio && effect && appliedEffectRoute.current !== effect.id) {
      appliedEffectRoute.current = effect.id;
      pickEffect(effect);
    }
  }, [studio, route.params?.effect, pickEffect]);
  useEffect(() => {
    if (pendingMotionPrompt.current && studioSettings.mode === 'video' && studioSettings.model === 'kling-3-motion') {
      pendingMotionPrompt.current = false;
      setInput(MOTION_TEMPLATE_PROMPT);
    }
  }, [studioSettings, setInput]);
  useEffect(() => {
    if (!effectMode) return;
    const effect = VIRAL_EFFECTS.find(item => item.name === studioSettings.effect) ?? viralEffect('earth-zoom')!;
    if (studioSettings.effect !== effect.name) pickEffect(effect);
    else if (input !== effect.name) setInput(effect.name);
  }, [effectMode, studioSettings.effect, pickEffect, input, setInput]);
  const mentions = useMentions(input, setInput);
  const [pendingStudio, setPendingStudio] = useState<CreatorStudioSettings | null>(null);
  const submitLock = useRef(false);
  const pendingDraftCompletion = useRef<() => void>(() => {});
  const librarySaves = useRef(new Set<string>());
  const failedLibrarySaves = useRef(new Set<string>());
  const librarySaveQueue = useRef(Promise.resolve());
  const queryClient = useQueryClient();
  const [model3dPaywallVisible, setModel3dPaywallVisible] = useState(false);
  const studioDrafts = useRef<Partial<Record<CreatorMode, { settings: CreatorStudioSettings; prompt: string; templateId: string | null; image: string | null }>>>({});
  const changeStudioMode = (mode: CreatorMode) => {
    studioDrafts.current[studioSettings.mode] = { settings: studioSettings, prompt: input, templateId, image: attachedImage };
    const draft = studioDrafts.current[mode];
    setStudioSettings(draft?.settings ?? CREATOR_DEFAULTS[mode]);
    setTemplateId(draft?.templateId ?? null);
    setAttachedImage(draft?.image ?? null);
  };

  /** Timers for in-flight polls, cleared on unmount. */
  const pollTimers = useRef<Record<string, ReturnType<typeof setInterval>>>({});
  // A poll fires only while this tab is the one on screen and the app is in
  // the foreground. The timers keep running — a job's result is wanted the
  // moment the tab is back — but a tick while away is a skipped network call,
  // not one per pending job every five seconds under the home feed.
  const isScreenFocused = useIsScreenFocused();
  // Keep the reader in control when a short drag becomes a long fling.
  const messageMotion = useFeedScrollLifecycle(
    () => { userDragging.current = true; },
    () => { userDragging.current = false; },
    isScreenFocused,
    true,
  );
  const isScreenFocusedRef = useRef(isScreenFocused);
  isScreenFocusedRef.current = isScreenFocused;
  const lyricsPostId = route.params?.lyricsPostId;
  useEffect(() => {
    if (studio || !isScreenFocused || !lyricsPostId) return;
    let active = true;
    void readLyrics(Number(lyricsPostId)).then(source => {
      if (!active) return;
      pendingDraftCompletion.current = () => {};
      setPendingSourceImage(undefined);
      setLyricsSource(source);
      setPendingPrompt('');
      setMusicVisible(true);
    }).catch(() => {
      if (active) toastError(_copy('lyricSongs.unavailable', { defaultValue: 'These lyrics are no longer available.' }));
    }).finally(() => {
      if (active) navigation.setParams({ lyricsPostId: undefined });
    });
    return () => { active = false; };
  }, [studio, isScreenFocused, lyricsPostId, navigation, _copy]);
  useEffect(() => {
    if (!isScreenFocused) {
      editorImport.current?.abort();
      setEditingMediaUrl(null);
    }
  }, [isScreenFocused]);
  const canPollNow = useCallback(
    () => isScreenFocusedRef.current && AppState.currentState !== 'background',
    [],
  );
  const streamRef = useRef<{ abort: () => void } | null>(null);
  /** Latest messages, for callbacks that must not close over a stale array. */
  const messagesRef = useRef<AIChatMessage[]>(messages);
  messagesRef.current = messages;

  const currentStyle =
    AI_ASSISTANT_STYLE_OPTIONS.find((s) => s.id === selectedStyle) ||
    AI_ASSISTANT_STYLE_OPTIONS[0];

  /* ── Settings persistence ────────────────────────────────────────────── */

  useEffect(() => {
    AsyncStorage.getItem(SETTINGS_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        setSettings({ ...DEFAULT_SETTINGS, ...parsed.settings, chatModel: currentChatModel(parsed.settings?.chatModel) });
        if (parsed.style) setSelectedStyle(parsed.style);
      })
      .catch(() => {
        // Defaults are fine.
      });
  }, []);

  // The account copy wins: it is what the @assistant DM answers with, and
  // what the website saved if they picked there.
  useEffect(() => {
    if (!walletAddress) return;
    let live = true;
    getAssistantPrefs()
      .then((p) => {
        if (!live || !p) return;
        if (p.style && AI_ASSISTANT_STYLE_OPTIONS.some((s) => s.id === p.style)) setSelectedStyle(p.style);
        if (p.model) setSettings((prev) => ({ ...prev, chatModel: currentChatModel(p.model) }));
      })
      .catch(() => {});
    return () => { live = false; };
  }, [walletAddress]);

  const persistSettings = useCallback(
    (next: AssistantSettings, style: string) => {
      AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify({ settings: next, style })).catch(
        () => {},
      );
      if (walletAddress) saveAssistantPrefs({ style, model: next.chatModel }).catch(() => {});
    },
    [walletAddress],
  );

  const updateSettings = useCallback(
    (patch: Partial<AssistantSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        persistSettings(next, selectedStyle);
        return next;
      });
    },
    [persistSettings, selectedStyle],
  );

  const handleStyleSelect = useCallback(
    (styleId: string) => {
      setSelectedStyle(styleId);
      persistSettings(settings, styleId);
    },
    [persistSettings, settings],
  );

  /* ── Entry points ────────────────────────────────────────────────────── */

  // The Prompt entry screen hands its text over as a route param. Seed the
  // composer with it rather than auto-sending, so the user still gets a look
  // at what will be asked — same as web, which lands on /app?prompt=…
  const initialPrompt: string | undefined = editorDraft?.draft.prompt ?? route.params?.initialPrompt;
  useEffect(() => {
    if (initialPrompt) setInput.initialize(initialPrompt);
  }, [initialPrompt, setInput]);

  const userContext: AIUserContext | undefined = useMemo(() => {
    if (!user) return undefined;
    return {
      username: user.username,
      displayName: user.displayName,
      walletAddress: walletAddress || undefined,
      followers: user.followers,
      following: user.followings,
      badgeBalance: user.badgeBalance,
      tipsReceived: user.receivedTips,
      tipsSent: user.sentTips,
    };
  }, [user, walletAddress]);

  const isEmpty = messages.length === 0;

  /** Scroll to the newest message. Without `force` it only does so while the reader is following. */
  const scrollToEnd = useCallback((animated = true, force = false) => {
    if (force) { followBottom.current = true; setShowJump(false); }
    if (!followBottom.current) { setShowJump(true); return; }
    requestAnimationFrame(() => {
      flatListRef.current?.scrollToEnd({ animated });
    });
  }, []);

  const onListScroll = useCallback((e: { nativeEvent: { contentOffset: { y: number }; contentSize: { height: number }; layoutMeasurement: { height: number } } }) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const fromBottom = contentSize.height - layoutMeasurement.height - contentOffset.y;
    if (fromBottom < 48) {
      if (!followBottom.current) { followBottom.current = true; setShowJump(false); }
    } else if (userDragging.current && followBottom.current) {
      followBottom.current = false;
    }
  }, []);

  /* ── Diagnostics ─────────────────────────────────────────────────────── */

  const describeError = useCallback((error: unknown): string => {
    if (error instanceof AIServiceError) {
      switch (error.errorCode) {
        case 'RATE_LIMIT':
          return _copy("copy.6bcb0cd5c1ee", { defaultValue: "Too many requests. Try again shortly." });
        case 'CREDITS_EXHAUSTED':
        case 'INSUFFICIENT_CREDITS':
          // The App Store build never points at a top-up.
          return t(IS_APP_STORE_BUILD ? 'assistant.errorCreditsExhausted' : 'aiChat.outOfCredit');
        case 'TIMEOUT':
          return _copy("copy.84df5adcc903", { defaultValue: "This took too long. Try again." });
        case 'UNAUTHENTICATED':
          return _copy("copy.78651f723e9e", { defaultValue: "Sign in again to use the assistant." });
        default:
          return error.message || _copy("copy.0c953ab32c60", { defaultValue: "Something went wrong." });
      }
    }
    return error instanceof Error ? error.message : _copy("copy.0c953ab32c60", { defaultValue: "Something went wrong." });
  }, [_copy]);

  /* ── Chat ────────────────────────────────────────────────────────────── */

  const doSendChat = useCallback(
    async (text: string, history: AIChatMessage[]) => {
      // Empty the box the moment the message goes; it comes back only if the answer fails.
      const draft = sendDraft.current;
      sendDraft.current = null;
      if (draft) {
        setInput.complete(draft.text, '');
        setAttachedImage(null);
      }
      setIsLoading(true);
      setActiveTools([]);
      scrollToEnd(true, true);

      const token = (await getAuthToken()) || undefined;
      let streamed = '';
      let swapAction: AIChatMessage['swapAction'];
      // The reply types itself out at a steady pace. Android often hands the
      // stream over in one or two big chunks, which used to drop the whole
      // answer in at once; now it reveals over about a second, faster the
      // further behind it is, and is saved once it has all shown.
      let shown = 0;
      let streamDone = false;
      let cancelled = false;
      let revealTimer: ReturnType<typeof setTimeout> | null = null;
      const stopReveal = () => { if (revealTimer) { clearTimeout(revealTimer); revealTimer = null; } };
      const finishReply = () => {
        stopReveal();
        if (streamRef.current === live) streamRef.current = null;
        setStreamingContent(null);
        setIsLoading(false);
        setActiveTools([]);
        commit(streamed || _copy("copy.961136f9207a", { defaultValue: "No response" }));
        scrollToEnd();
      };
      const reveal = () => {
        revealTimer = null;
        if (cancelled) return;
        const backlog = streamed.length - shown;
        if (backlog > 0) {
          shown += Math.max(lowEnd ? 24 : 6, Math.ceil(backlog / (lowEnd ? 4 : 10)));
          if (shown > streamed.length) shown = streamed.length;
          setStreamingContent(streamed.slice(0, shown));
        }
        if (shown < streamed.length) revealTimer = setTimeout(reveal, lowEnd ? 100 : 32);
        else if (streamDone) finishReply();
      };
      const kickReveal = () => { if (!revealTimer && !cancelled) revealTimer = setTimeout(reveal, lowEnd ? 100 : 32); };

      const commit = (content: string, isError = false) => {
        const reply: AIChatMessage = { role: 'assistant', content, ...(isError && { isError: true }), ...(!isError && swapAction && { swapAction }) };
        saveMessage([...history, reply]);
      };

      const handle = streamAIChat(
        {
          messages: history,
          style: selectedStyle as any,
          model: settings.chatModel as any,
          userContext,
          isAuthenticated: !!user,
          userLanguage: getDeviceLanguage(),
          // Full assistant surface — the agent gets the personal-data tools
          // alongside the public ones. The token is what proves who is asking;
          // the API verifies it and scopes those tools to that account, so an
          // address alone would not be enough.
          surface: 'assistant',
          dehubToken: token,
          callerAddress: walletAddress || undefined,
        },
        {
          onTool: ({ status, tools }) => setActiveTools(status === 'running' ? tools : []),
          onSwapAction: (action) => { swapAction = action; },
          onDelta: (delta) => {
            streamed += delta;
            kickReveal();
            // Render the partial answer as it arrives, but only persist the
            // finished turn — writing on every token would hammer AsyncStorage
            // and the remote mirror.
            //
            // `isLoading` deliberately stays true for the whole stream, as it
            // does on web: it is what stops a second prompt being sent into a
            // half-finished answer, with two streams then writing to the same
            // thread. The spinner is hidden by `streamingContent` instead.
            setActiveTools([]);
          },
          onDone: () => {
            streamDone = true;
            if (cancelled) return;
            if (shown >= streamed.length) finishReply();
            else kickReveal();
          },
          onError: (err) => {
            stopReveal();
            if (streamRef.current === live) streamRef.current = null;
            setStreamingContent(null);
            setIsLoading(false);
            setActiveTools([]);
            if (draft) {
              setInput((previous) => (previous.trim() ? previous : draft.text));
              if (draft.image) setAttachedImage((previous) => previous ?? draft.image);
            }
            log.error('chat error:', err, {
              kind: 'chat',
              model: settings.chatModel,
              errorCode: errorCodeOf(err),
            });
            commit(describeError(err), true);
            scrollToEnd();
          },
        },
      );
      // Stopping (new chat, another thread) also ends a reveal still typing out.
      const live = { abort: () => { cancelled = true; stopReveal(); handle.abort(); } };
      streamRef.current = live;
    },
    [
      setInput,
      selectedStyle,
      settings.chatModel,
      userContext,
      user,
      walletAddress,
      saveMessage,
      scrollToEnd,
      describeError,
      _copy,
    ],
  );

  /* ── Image ───────────────────────────────────────────────────────────── */

  const generationContext = useRef({ walletAddress, conversationId });
  generationContext.current = { walletAddress, conversationId };
  const doGenerateImage = useCallback(
    async (
      prompt: string,
      model: string,
      history: AIChatMessage[],
      extras?: {
        sourceImage?: string;
        referenceImageUrls?: string[];
        aspectRatio?: string;
        quantity?: number;
        logoImage?: string;
        headline?: string;
        bannerRenderer?: 'template' | 'scene';
        bannerFormat?: 'landscape' | 'square' | 'portrait';
        /** Hash of the DHB transfer that paid for this job. Absent when free. */
        txHash?: string;
        /** Spend a free starter image; only sent when there is no hash. */
        useFree?: boolean;
      },
    ) => {
      const finishDraft = pendingDraftCompletion.current;
      setIsLoading(true);
      const maker = `image:${model}`;
      let since = Date.now();
      let turn = newTurnId();
      setMaking({ id: turn, kind: 'image', prompt, maker });
      scrollToEnd();

      const results: AIChatMessage[] = [];
      const context = generationContext.current;
      const isCurrent = () => generationContext.current.walletAddress === context.walletAddress && generationContext.current.conversationId === context.conversationId;
      try {
        const quantity = extras?.useFree ? 1 : Math.min(4, Math.max(1, extras?.quantity ?? 1));
        const batchResult = await runCreatorBatch(quantity, { isCurrent,
        submit: () => generateImage(
          {
            clientJobId: CreatorCrypto.randomUUID(),
            prompt,
            model,
            conversationHistory: history,
            sourceImage: extras?.sourceImage,
            referenceImageUrls: extras?.referenceImageUrls,
            aspectRatio: extras?.aspectRatio,
            logoImage: extras?.logoImage,
            headline: extras?.headline,
            bannerRenderer: extras?.bannerRenderer,
            bannerFormat: extras?.bannerFormat,
            txHash: extras?.txHash,
            ...(extras?.useFree && !extras?.txHash ? { useFree: true } : {}),
          },
          walletAddress,
        ),
        accept: async res => {
        if (res.error) {
          const message = res.safetyBlocked
            ? _copy("copy.2d4a48f1702e", { defaultValue: "That prompt was blocked by the model's safety filter. Try describing it differently." })
            : res.error;
          // `clearHistory` means the conversation itself is what tripped the
          // filter, so carrying it forward would fail every following turn.
          landMaking();
          if (res.clearHistory && quantity === 1) {
            startNewConversation();
            await saveMessage([{ role: 'assistant', content: message, isError: true }]);
          } else {
            results.push({ role: 'assistant', content: message, isError: true });
            await saveMessage([...history, ...results]);
          }
          return false;
        }

        if (res.imageUrl) {
          results.push({ id: turn, role: 'assistant', content: res.text || '', imageUrl: res.imageUrl });
          rememberTime(maker, (Date.now() - since) / 1000);
          since = Date.now();
          turn = newTurnId();
          // In the same moment as the picture, or both would be on screen.
          if (isCurrent() && results.length < quantity) setMaking({ id: turn, kind: 'image', prompt, maker });
          else landMaking();
          await saveMessage([...history, ...results]);
          finishDraft();
          toastSuccess(t('assistant.imageGenerated'));
        } else {
          landMaking();
          results.push({
              role: 'assistant',
              content: res.text || _copy("copy.b6063af3e303", { defaultValue: "The image couldn't be generated. Try a different prompt." }),
              isError: true,
          });
          await saveMessage([...history, ...results]);
          return false;
        }
        scrollToEnd();
        return true;
        },
        onError: async err => {
          log.error('image generation failed:', err, { kind: 'image', model, errorCode: errorCodeOf(err) });
          results.push({ role: 'assistant', content: describeError(err), isError: true });
          landMaking();
          await saveMessage([...history, ...results]);
        } });
        if (batchResult.remaining && isCurrent()) toastError(t('creator.batchStopped', { submitted: batchResult.submitted, quantity, remaining: batchResult.remaining,
          defaultValue: 'Batch stopped after {{submitted}} of {{quantity}} submissions. {{remaining}} were not submitted. Completed images are saved.' }));
      } finally {
        setIsLoading(false);
        setMaking(null);
      }
    },
    [walletAddress, saveMessage, scrollToEnd, startNewConversation, describeError, landMaking, _copy, t],
  );

  /* ── Video ───────────────────────────────────────────────────────────── */

  const stopPoll = useCallback((key: string) => {
    const timer = pollTimers.current[key];
    if (timer) {
      clearInterval(timer);
      delete pollTimers.current[key];
    }
  }, []);

  /**
   * Patch the turn a long-running job belongs to.
   *
   * Keyed on the placeholder's id, not on "the last assistant message" — a
   * render takes minutes, and by the time it lands the user may well have had
   * another exchange, so position is not a safe handle.
   */
  const patchMessage = useCallback(
    (id: string, patch: Partial<AIChatMessage>): boolean => {
      const current = messagesRef.current;
      const index = current.findIndex((m) => m.id === id);
      if (index === -1) return false;
      const next = [...current];
      next[index] = { ...next[index], ...patch };
      saveMessage(next);
      return true;
    },
    [saveMessage],
  );

  /** It is there, so this is how long that maker takes. */
  const noteTime = useCallback((pending: PendingVideo | PendingTool) => {
    const since = turnStartedAt(pending.messageId);
    if (pending.maker && since) rememberTime(pending.maker, (Date.now() - since) / 1000);
  }, []);

  const pollVideo = useCallback(
    async (pending: PendingVideo) => {
      if (!canPollNow()) return;
      // The thread holding the placeholder was cleared or another one loaded,
      // so there is nothing left to fill in. An empty thread is not proof of
      // that — on a resumed poll the placeholder is still being re-injected —
      // so only a populated thread without the id ends the poll.
      const current = messagesRef.current;
      // A record that knows its thread keeps polling even when another thread
      // is open: the result is written into that stored thread instead of
      // being dropped with the placeholder stuck on "Generating…".
      if (
        !pending.conversationId &&
        current.length > 0 &&
        !current.some((m) => m.id === pending.messageId)
      ) {
        stopPoll(pending.predictionId);
        AsyncStorage.removeItem(PENDING_VIDEO_KEY).catch(() => {});
        return;
      }
      const deliver = (patch: Partial<AIChatMessage>) => {
        if (patchMessage(pending.messageId, patch)) return;
        if (pending.conversationId) {
          patchStoredMessage(pending.conversationId, pending.messageId, patch).catch(() => {});
        }
      };
      const fail = (job: Parameters<typeof failedJobText>[0]) => {
        stopPoll(pending.predictionId);
        AsyncStorage.removeItem(PENDING_VIDEO_KEY).catch(() => {});
        deliver({ content: failedJobText(job), isVideoGenerating: false, isError: true });
      };
      try {
        const res = await pollVideoGeneration(pending.predictionId, {
          provider: pending.provider,
          falAppId: pending.falAppId,
          walletAddress,
        });
        if (res.status === 'succeeded' && res.videoUrl) {
          stopPoll(pending.predictionId);
          noteTime(pending);
          AsyncStorage.removeItem(PENDING_VIDEO_KEY).catch(() => {});
          deliver({
            content: '',
            videoUrl: res.videoUrl,
            isVideoGenerating: false,
            videoPredictionId: undefined,
            ...(res.libraryId ? { libraryId: res.libraryId } : {}),
          });
          toastSuccess(t('toasts.video_generated'));
        } else if (res.status === 'failed') fail(res);
      } catch (err) {
        // A refused job stays refused. Any other failed poll is normal (a cold
        // provider, a dropped request) and the interval will try again.
        const reason = refusalIn(err);
        if (reason) fail({ reason });
        else log.error('video poll failed:', err);
      }
    },
    [walletAddress, stopPoll, patchMessage, patchStoredMessage, canPollNow],
  );

  const startVideoPoll = useCallback(
    (pending: PendingVideo) => {
      if (pollTimers.current[pending.predictionId]) return;
      pollTimers.current[pending.predictionId] = setInterval(
        () => pollVideo(pending),
        POLL_INTERVAL_MS,
      );
      pollVideo(pending);
    },
    [pollVideo],
  );

  const doGenerateVideo = useCallback(
    async (
      prompt: string,
      model: string,
      history: AIChatMessage[],
      sourceImage: string | undefined,
      txHash: string,
      preset?: CreatorTemplate,
      creator?: CreatorStudioSettings | null,
      avatar?: import('../libs/creatorAvatar').AvatarSubmission,
    ) => {
      const videoModel = VIDEO_MODELS[model];
      const finishDraft = pendingDraftCompletion.current;
      const messageId = newTurnId();
      const maker = `video:${model}`;
      setIsLoading(true);
      setMaking({ id: messageId, kind: 'video', prompt: avatar?.prompt ?? prompt, maker });
      scrollToEnd();

      try {
        const res = await startVideoGeneration(
          {
            prompt: avatar?.prompt ?? prompt,
            model,
            sourceImage,
            ...(creator ? creatorVideoOptions(creator) : { duration: `${VIDEO_DURATION_SECONDS}s`, aspectRatio: preset?.aspect ?? '16:9' }),
            negativePrompt: VIDEO_MODELS[model]?.supportsNegativePrompt ? creator?.negativePrompt?.trim() || preset?.negative : undefined,
            ...(avatar ? { avatar, clientJobId: avatar.clientJobId, sourceImage: undefined, duration: undefined, aspectRatio: '1:1', resolution: undefined, referenceImageUrls: undefined, videoUrls: undefined, endFrameUrl: undefined, seed: undefined, negativePrompt: undefined, effect: undefined } : {}),
            txHash,
          },
          walletAddress,
        );
        // Whatever came back takes its place in the same moment.
        landMaking();

        if (res.error) {
          await saveMessage([
            ...history,
            { role: 'assistant', content: _copy("copy.a64e8f4a14b6", { defaultValue: "Video generation failed: {{value1}}", value1: res.error }), isError: true },
          ]);
          return;
        }

        // Some providers answer immediately; most hand back a prediction id.
        if (res.videoUrl) {
          await saveMessage([...history, { id: messageId, role: 'assistant', content: '', videoUrl: res.videoUrl }]);
          toastSuccess(t('toasts.video_generated'));
          return;
        }

        if (!res.predictionId) {
          await saveMessage([
            ...history,
            {
              role: 'assistant',
              content: _copy("copy.911f76ea64b7", { defaultValue: "The video job started but returned no id, so it cannot be tracked." }),
              isError: true,
            },
          ]);
          return;
        }

        const content = `${_copy("copy.0871e306f2e9", { defaultValue: "Generating video with {{value1}}…", value1: `**${videoModel?.name || model}**` })}\n\n_${_copy("copy.6945e5fa7a6a", { defaultValue: "This may take 1-3 minutes" })}_`;
        await saveMessage([
          ...history,
          {
            id: messageId,
            role: 'assistant',
            content,
            isVideoGenerating: true,
            videoPredictionId: res.predictionId,
            videoProvider: res.provider,
            videoFalAppId: res.falAppId,
          },
        ]);

        const pending: PendingVideo = {
          predictionId: res.predictionId,
          provider: res.provider,
          falAppId: res.falAppId,
          messageId,
          content,
          conversationId: getConversationId() ?? undefined,
          maker,
        };
        // Persist so a backgrounded app that gets killed still finishes the
        // render it has already been charged for.
        AsyncStorage.setItem(PENDING_VIDEO_KEY, JSON.stringify(pending)).catch(() => {});
        startVideoPoll(pending);
        finishDraft();
        scrollToEnd();
      } catch (err) {
        log.error('video generation failed:', err, { kind: 'video', model, errorCode: errorCodeOf(err) });
        landMaking();
        await saveMessage([
          ...history,
          { role: 'assistant', content: describeError(err), isError: true },
        ]);
      } finally {
        setIsLoading(false);
        setMaking(null);
      }
    },
    [walletAddress, saveMessage, scrollToEnd, startVideoPoll, describeError, landMaking, _copy],
  );

  /* ── fal.ai tools ────────────────────────────────────────────────────── */

  const pollTool = useCallback(
    async (pending: PendingTool) => {
      if (!canPollNow()) return;
      const current = messagesRef.current;
      // Same as pollVideo: a record that knows its thread outlives a thread
      // switch and lands in the stored thread.
      if (
        !pending.conversationId &&
        current.length > 0 &&
        !current.some((m) => m.id === pending.messageId)
      ) {
        stopPoll(pending.requestId);
        AsyncStorage.removeItem(PENDING_TOOL_KEY).catch(() => {});
        return;
      }
      const deliver = (patch: Partial<AIChatMessage>) => {
        if (patchMessage(pending.messageId, patch)) return;
        if (pending.conversationId) {
          patchStoredMessage(pending.conversationId, pending.messageId, patch).catch(() => {});
        }
      };
      const fail = (job: Parameters<typeof failedJobText>[0]) => {
        stopPoll(pending.requestId);
        AsyncStorage.removeItem(PENDING_TOOL_KEY).catch(() => {});
        deliver({ isToolProcessing: false, toolRequestId: undefined, content: failedJobText(job), isError: true });
      };
      try {
        const res = pending.kind === 'model3d' ? await runModel3d({ predictionId: pending.requestId, falAppId: pending.appId }, walletAddress) : await pollAiTool(
          {
            requestId: pending.requestId,
            appId: pending.appId,
            statusUrl: pending.statusUrl,
            responseUrl: pending.responseUrl,
          },
          walletAddress,
        );
        if (res.status === 'succeeded') {
          stopPoll(pending.requestId);
          AsyncStorage.removeItem(PENDING_TOOL_KEY).catch(() => {});
          if (pending.kind === 'model3d') noteTime(pending);
          const toolModel = pending.kind === 'model3d' ? MODEL3D_MODELS[pending.toolKey] : AI_TOOL_MODELS[pending.toolKey];
          deliver({
            isToolProcessing: false,
            toolRequestId: undefined,
            content: res.modelUrl ? `[${t('creator.studioOpenModel')}](${res.modelUrl})` : res.text
              ? `**${_copy("copy.a6ea6d4f91b9", { defaultValue: "Transcription:" })}**\n\n${res.text}`
              : res.audioUrl || res.imageUrl
                ? ''
                : _copy("copy.1d82652c7cc6", { defaultValue: "{{value1}} completed", value1: toolModel?.name || _copy("copy.2e53bdcd0740", { defaultValue: "Tool" }) }),
            ...(res.audioUrl ? { audioUrl: res.audioUrl, lyricsPostId: pending.lyricsPostId } : {}),
            ...(res.imageUrl ? { imageUrl: res.imageUrl } : {}),
            ...(res.modelUrl ? { modelUrl: res.modelUrl } : {}),
            ...(res.libraryId ? { libraryId: res.libraryId } : {}),
          });
          toastSuccess(t('aiChat.toolCompleted', { name: toolModel?.name || t('aiChat.aiTool') }));
        } else if (res.status === 'failed') fail(res);
      } catch (err) {
        const reason = refusalIn(err);
        if (reason) fail({ reason });
        else log.error('tool poll failed:', err);
      }
    },
    [walletAddress, stopPoll, patchMessage, patchStoredMessage, canPollNow, _copy],
  );

  const startToolPoll = useCallback(
    (pending: PendingTool) => {
      if (pollTimers.current[pending.requestId]) return;
      pollTimers.current[pending.requestId] = setInterval(
        () => pollTool(pending),
        POLL_INTERVAL_MS,
      );
      pollTool(pending);
    },
    [pollTool],
  );

  const doRunTool = useCallback(
    async (
      toolId: string,
      category: AiToolCategory,
      prompt: string,
      history: AIChatMessage[],
      extras?: { sourceImage?: string; lyrics?: string; lyricsPostId?: number; style?: string; txHash?: string },
    ) => {
      const toolModel = AI_TOOL_MODELS[toolId];
      const finishDraft = pendingDraftCompletion.current;
      setIsLoading(true);
      scrollToEnd();

      try {
        const res = await startAiTool(
          {
            tool: toolId,
            prompt,
            ...(category === 'tts' ? { text: prompt } : {}),
            ...(extras?.lyrics ? { lyrics: extras.lyrics } : {}),
            ...(toolId === 'ace-step' && extras?.style ? { tags: extras.style } : {}),
            ...(extras?.sourceImage ? { image_url: extras.sourceImage } : {}),
            ...(extras?.txHash ? { txHash: extras.txHash } : {}),
          },
          walletAddress,
        );

        if (res.error) {
          await saveMessage([
            ...history,
            { role: 'assistant', content: res.error, isError: true },
          ]);
          return;
        }

        if (res.status === 'succeeded') {
          await saveMessage([
            ...history,
            {
              role: 'assistant',
              content: res.text
                ? `**${_copy("copy.a6ea6d4f91b9", { defaultValue: "Transcription:" })}**\n\n${res.text}`
                : res.audioUrl || res.imageUrl
                  ? ''
                  : _copy("copy.1e1f8f160342", { defaultValue: "{{value1}} completed.", value1: toolModel?.name || _copy("copy.2e53bdcd0740", { defaultValue: "Tool" }) }),
              ...(res.audioUrl ? { audioUrl: res.audioUrl, lyricsPostId: extras?.lyricsPostId } : {}),
              ...(res.imageUrl ? { imageUrl: res.imageUrl } : {}),
            },
          ]);
          finishDraft();
          toastSuccess(t('aiChat.toolCompleted', { name: toolModel?.name || t('aiChat.aiTool') }));
          return;
        }

        if (!res.requestId || !res.appId) {
          await saveMessage([
            ...history,
            {
              role: 'assistant',
              content: _copy("copy.060acb64b8c6", { defaultValue: "That tool started but returned no request id, so it cannot be tracked." }),
              isError: true,
            },
          ]);
          return;
        }

        const content = `${_copy("copy.a93f007481e7", { defaultValue: "Processing with {{value1}}…", value1: `**${toolModel?.name || toolId}**` })}\n\n_${_copy("copy.0dbd749f0550", { defaultValue: "This may take a minute" })}_`;
        const messageId = newTurnId();
        await saveMessage([
          ...history,
          {
            id: messageId,
            role: 'assistant',
            content,
            isToolProcessing: true,
            toolRequestId: res.requestId,
            toolAppId: res.appId,
            toolType: toolId,
          },
        ]);

        const pending: PendingTool = {
          lyricsPostId: extras?.lyricsPostId,
          requestId: res.requestId,
          appId: res.appId,
          toolKey: toolId,
          statusUrl: res.statusUrl,
          responseUrl: res.responseUrl,
          messageId,
          content,
          conversationId: getConversationId() ?? undefined,
        };
        AsyncStorage.setItem(PENDING_TOOL_KEY, JSON.stringify(pending)).catch(() => {});
        startToolPoll(pending);
        finishDraft();
        scrollToEnd();
      } catch (err) {
        log.error('tool run failed:', err, { kind: 'tool', tool: toolId, errorCode: errorCodeOf(err) });
        await saveMessage([
          ...history,
          { role: 'assistant', content: describeError(err), isError: true },
        ]);
      } finally {
        setIsLoading(false);
      }
    },
    [walletAddress, saveMessage, scrollToEnd, startToolPoll, describeError, _copy],
  );

  /* ── Resume work that outlived the app ───────────────────────────────── */

  const doGenerateModel3d = useCallback(async (creator: CreatorStudioSettings, txHash: string) => {
    setModel3dPaywallVisible(false);
    setIsLoading(true);
    const history = messagesRef.current;
    const messageId = newTurnId();
    const maker = `model3d:${creator.model}`;
    setMaking({ id: messageId, kind: 'model3d', prompt: pendingPrompt, maker });
    try {
      const res = await runModel3d({ model: creator.model, prompt: pendingPrompt,
        sourceImage: pendingSourceImage, textureQuality: creator.textureQuality, txHash }, walletAddress);
      landMaking();
      if (res.error || res.status === 'failed') throw new Error(res.error || t('creator.studioGenerationFailed'));
      if (res.modelUrl) {
        await saveMessage([...history, { id: messageId, role: 'assistant', content: `[${t('creator.studioOpenModel')}](${res.modelUrl})`, imageUrl: res.imageUrl, modelUrl: res.modelUrl }]);
        return;
      }
      if (!res.requestId || !res.appId) throw new Error(t('creator.studioMissingJob'));
      const content = t('creator.studioGeneratingModel');
      await saveMessage([...history, { id: messageId, role: 'assistant', content, isToolProcessing: true,
        toolRequestId: res.requestId, toolAppId: res.appId, toolType: creator.model }]);
      const pending: PendingTool = { kind: 'model3d', requestId: res.requestId, appId: res.appId,
        toolKey: creator.model, messageId, content, conversationId: getConversationId() ?? undefined, maker };
      await AsyncStorage.setItem(PENDING_TOOL_KEY, JSON.stringify(pending));
      startToolPoll(pending);
    } catch (err) {
      landMaking();
      await saveMessage([...history, { role: 'assistant', content: describeError(err), isError: true }]);
    } finally {
      setIsLoading(false);
      setMaking(null);
      setPendingStudio(null);
      setPendingSourceImage(undefined);
      scrollToEnd();
    }
  }, [pendingPrompt, pendingSourceImage, walletAddress, saveMessage, getConversationId, startToolPoll, describeError, scrollToEnd]);

  useEffect(() => {
    // A render or a tool run that outlived the app. It is already paid for, so
    // the placeholder goes back on screen and the poll picks up where it left
    // off, the same way web restores one across a reload.
    AsyncStorage.getItem(PENDING_VIDEO_KEY)
      .then((raw) => {
        if (!raw) return;
        const pending = JSON.parse(raw) as PendingVideo;
        if (!pending?.predictionId || !pending?.messageId) return;
        appendLocalMessage({
          id: pending.messageId,
          role: 'assistant',
          content: pending.content || `${_copy("copy.4b54a74e0a54", { defaultValue: "Resuming video generation…" })}`,
          isVideoGenerating: true,
          videoPredictionId: pending.predictionId,
        });
        startVideoPoll(pending);
      })
      .catch(() => {});

    AsyncStorage.getItem(PENDING_TOOL_KEY)
      .then((raw) => {
        if (!raw) return;
        const pending = JSON.parse(raw) as PendingTool;
        if (!pending?.requestId || !pending?.appId || !pending?.messageId) return;
        appendLocalMessage({
          id: pending.messageId,
          role: 'assistant',
          content: pending.content || _copy("copy.c12e822ce71a", { defaultValue: "Resuming processing…" }),
          isToolProcessing: true,
          toolRequestId: pending.requestId,
          toolAppId: pending.appId,
          toolType: pending.toolKey,
        });
        startToolPoll(pending);
      })
      .catch(() => {});
    // Once, on mount — a resumed poll re-registers itself by key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(
    () => () => {
      Object.values(pollTimers.current).forEach(clearInterval);
      pollTimers.current = {};
      streamRef.current?.abort();
    },
    [],
  );

  /* ── Send ────────────────────────────────────────────────────────────── */

  /**
   * Decide what a prompt is asking for and hand it to the right flow.
   *
   * Shared by send and retry so a failed image request retries as an image
   * request. `history` already ends with the user's turn.
   */
  const audioContext = useRef({ walletAddress, conversationId });
  audioContext.current = { walletAddress, conversationId };
  const routePrompt = useCallback(
    async (
      text: string,
      history: AIChatMessage[],
      sourceImage: string | undefined,
      hadAttachment: boolean,
      turnTemplateId?: string,
      creator?: CreatorStudioSettings,
    ) => {
      /*
       * A template decides the flow itself: its scaffold is written for one
       * model, so it skips the keyword routing below and goes straight to that
       * model's paywall.
       */
      const tpl = getTemplate(turnTemplateId);
      setPendingTemplateId(tpl?.id ?? null);
      setPendingStudio(creator ?? null);
      if (creator) {
        if (creator.mode === 'audio' && creator.audioSettings) {
          const issue = creatorAudioIssue(text, creator.audioSettings);
          if (issue) { toastError(t(issue)); return; }
          const context = audioContext.current;
          try {
            const result = await runCreatorAudio(text, creator.audioSettings, walletAddress);
            // saveMessage retains its submitting account and conversation even after navigation.
            await saveMessage([...history, { id: newTurnId(), role: 'assistant', content: result.transcript || t('creator.audioLibraryPlaybackHint'), ...(result.audioUrl ? { audioUrl: result.audioUrl } : {}) }]);
            if (audioContext.current.walletAddress === context.walletAddress && audioContext.current.conversationId === context.conversationId) {
              pendingDraftCompletion.current();
              scrollToEnd();
            }
          } catch (error) {
            await saveMessage([...history, { role: 'assistant', content: describeError(error), isError: true }]);
          }
          return;
        }
        const resolved = prepareCreatorPrompt(text, tpl, creator);
        const issue = creatorInputIssue(creator, !!sourceImage, tpl, resolved);
        if (issue) { toastError(t(issue, { defaultValue: issue === 'creator.invalidSeed' ? 'Seed must be a whole number from 0 to 2147483647.' : issue === 'creator.endFrameNeedsStart' ? 'Attach a start image before selecting an end frame.' : issue })); return; }
        const limit = creatorPromptLimit(creator);
        if (limit && resolved.length > limit) { toastError(`${t('nav.prompt')}: ${resolved.length} / ${limit}`); return; }
        setPendingPrompt(resolved);
        setPendingSourceImage(sourceImage);
        setPendingLogoImage(undefined);
        setPendingPosterConfig(null);
        if (creator.mode === 'image') {
          setImageModelOverride(creator.model);
          setImagePaywallVisible(true);
        } else if (creator.mode === 'video') {
          updateSettings({ videoModel: creator.model as VideoModelKey });
          setVideoPaywallVisible(true);
        } else if (creator.mode === 'audio') {
          setToolCategory(AI_TOOL_MODELS[creator.model].category);
          setSelectedToolId(creator.model);
          setPendingToolLyrics(undefined);
          setToolPaywallVisible(true);
        } else {
          setModel3dPaywallVisible(true);
        }
        return;
      }
      if (tpl) {
        if (tpl.requiresImage && !sourceImage) {
          toastError(t('creator.presetNeedsImage', { name: t(tpl.nameKey) }));
          return;
        }
        const prompt = applyTemplate(tpl, text);
        setPendingPrompt(prompt);
        setPendingSourceImage(sourceImage);
        if (tpl.kind === 'video') {
          if (tpl.model && tpl.model in VIDEO_MODELS) {
            updateSettings({ videoModel: tpl.model as VideoModelKey });
          }
          setVideoPaywallVisible(true);
        } else {
          setPendingLogoImage(undefined);
          setPendingPosterConfig(null);
          setImageModelOverride(tpl.model ?? null);
          setImagePaywallVisible(true);
        }
        return;
      }

      if (isRequestBoardCommand(text)) {
        await doSendChat(text, history);
        return;
      }

      /* Logo requests: show the ready-made one rather than paying to redraw it. */
      const wantsBrand = isDeHubBrandedImageRequest(text);
      const wantsLogo = wantsBrand || requiresLogoAsset(text);
      if (wantsLogo && !isCreativeLogoRequest(text)) {
        await saveMessage([
          ...history,
          {
            role: 'assistant',
            content: _copy("copy.4cef372919b2", { defaultValue: "Here's the official Riftn logo" }),
            imageUrl: BRAND_CARD,
          },
        ]);
        setInput.complete(input, '');
        scrollToEnd();
        return;
      }

      /* Classification order is web's: tools, then video, then image, then chat. */
      const category = detectAiToolRequest(text, hadAttachment);
      if (category) {
        setPendingPrompt(text);
        setPendingSourceImage(sourceImage);
        setToolCategory(category);
        if (category === 'music') {
          setMusicVisible(true);
        } else {
          setSelectedToolId(DEFAULT_TOOL_FOR_CATEGORY[category]);
          setToolPaywallVisible(true);
        }
        return;
      }

      if (isVideoRequest(text)) {
        // Checked before the paywall, not after payment: these models have no
        // endpoint for the other direction at all.
        const model = VIDEO_MODELS[settings.videoModel];
        if (model && !videoSupportsImage(model) && sourceImage) {
          toastError(t('aiChat.cannotAnimateImage', { model: model.name }));
          return;
        }
        if (model && !videoSupportsText(model) && !sourceImage) {
          toastError(t('aiChat.needsImageToAnimate', { model: model.name }));
          return;
        }
        setPendingPrompt(text);
        setPendingSourceImage(sourceImage);
        setVideoPaywallVisible(true);
        return;
      }

      if (isImageRequest(text, hadAttachment)) {
        // A DeHub-branded piece of content goes through the poster studio first.
        if (wantsBrand) {
          setPendingPrompt(text);
          setPosterVisible(true);
          return;
        }
        setPendingPrompt(text);
        setPendingSourceImage(sourceImage);
        setPendingLogoImage(undefined);
        setPendingPosterConfig(null);
        setImageModelOverride(null);
        setImagePaywallVisible(true);
        return;
      }

      await doSendChat(text, history);
    },
    [saveMessage, scrollToEnd, settings.videoModel, doSendChat, updateSettings, input, setInput, _copy, walletAddress, describeError, t],
  );

  const handleSend = useCallback(async () => {
    const typed = input.trim();
    const audioMedia = studio && studioSettings.mode === 'audio' ? studioSettings.audioSettings?.media : undefined;
    if ((!typed && !attachedImage && !activeTemplate && !audioMedia) || isLoading || restoring || submitLock.current) return;
    // An empty send under a template runs its example subject, like web's tile.
    const text = typed || audioMedia?.name || (activeTemplate && !attachedImage ? activeTemplate.sample : typed);

    let creator = studio ? normalizeCreatorSettings(studioSettings) : undefined;
    if (creator) {
      const resolved = prepareCreatorPrompt(text, activeTemplate, creator);
      const issue = creatorInputIssue(creator, !!attachedImage, activeTemplate, resolved);
      if (issue) { toastError(t(issue, { defaultValue: issue === 'creator.invalidSeed' ? 'Seed must be a whole number from 0 to 2147483647.' : issue === 'creator.endFrameNeedsStart' ? 'Attach a start image before selecting an end frame.' : issue })); return; }
      const limit = creatorPromptLimit(creator);
      if (limit && resolved.length > limit) { toastError(`${t('nav.prompt')}: ${resolved.length} / ${limit}`); return; }
    }
    if (studio && (!isSignedIn || needsUsername)) {
      navigation.navigate(ScreenNames.SignIn);
      return;
    }
    submitLock.current = true;
    pendingDraftCompletion.current = () => { setInput.complete(input, ""); };
    setIsLoading(true);
    try {
    mentions.reset();
    if (creator?.endFrame) creator = { ...creator, endFrame: { ...creator.endFrame, uri: await hostCreatorImage(creator.endFrame.uri) } };
    const for3d = creator?.mode === '3d';
    if (creator?.referenceAssets?.length) {
      const referenceAssets = await Promise.all(creator.referenceAssets.map(async asset => ({ ...asset, uri: await hostCreatorImage(for3d && asset.kind === 'image' ? await plainPicture(asset.uri) : asset.uri, asset), sourceClipId: undefined })));
      creator = { ...creator, referenceAssets };
      setStudioSettings(creator);
    }
    const userMessage: AIChatMessage = {
      id: newTurnId(),
      role: 'user',
      content: text,
      ...(attachedImage ? { attachedImage } : {}),
      ...(activeTemplate ? { templateId: activeTemplate.id } : {}),
      ...(creator ? { creatorSettings: creator, creatorOwner: walletAddress?.toLowerCase(), creatorAssetScheme: 'results-v1' as const } : {}),
    };
    const history = [...messages, userMessage];
    if (userMessage.id && !lowEnd) freshTurns.current.add(userMessage.id);
    if (embedded && creator && userMessage.id) editorRequests.current.add(userMessage.id);
    const hadAttachment = !!attachedImage;
    // The data URL, not the file URI: generate-image hands this straight to the
    // provider as an image reference.
    let sourceImage: string | undefined;
    if (attachedImage) {
      try {
        sourceImage = creator ? creator.referenceAssets?.find(a => a.kind === 'image')?.uri ?? await hostCreatorImage(for3d ? await plainPicture(attachedImage) : attachedImage) : await toImageDataUrl(attachedImage);
      } catch (err) {
        log.error('could not read the attached image:', err);
        toastError(t('aiChat.couldNotReadImage'));
        return;
      }
    }
    // The bubble shows at once (saveMessage sets it before it writes); the
    // upload and storage run behind, so the answer does not wait on them.
    saveMessage(history).catch((err) => log.error('could not save the sent turn:', err));
    scrollToEnd(true, true);
    sendDraft.current = { text: input, image: attachedImage };

    await routePrompt(text, history, sourceImage, hadAttachment, activeTemplate?.id, creator);
    } catch (error) {
      log.error('could not prepare creator references:', error);
      toastError(t('aiChat.couldNotReadImage'));
    } finally {
      sendDraft.current = null;
      submitLock.current = false;
      // A chat reply is still streaming: it clears this itself when it ends.
      // Clearing it here hid the thinking dots the moment the message went.
      if (!streamRef.current) setIsLoading(false);
    }
  }, [input, attachedImage, isLoading, restoring, messages, mentions, saveMessage, routePrompt, activeTemplate, studio, studioSettings, isSignedIn, needsUsername, navigation, setInput, setStudioSettings, walletAddress, scrollToEnd]);

  /** Drop the failed turn and re-run the last thing the user asked for. */
  const handleRetry = useCallback(async () => {
    const current = messagesRef.current;
    const lastUser = [...current].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    const trimmed = current.filter((m) => !m.isError);
    await saveMessage(trimmed);

    let sourceImage: string | undefined;
    if (lastUser.attachedImage) {
      try {
        sourceImage = lastUser.creatorSettings ? lastUser.creatorSettings.referenceAssets?.find(a => a.kind === 'image')?.uri ?? await hostCreatorImage(lastUser.attachedImage) : await toImageDataUrl(lastUser.attachedImage);
      } catch {
        toastError(t('aiChat.couldNotReadImage'));
        return;
      }
    }
    await routePrompt(
      lastUser.content,
      trimmed,
      sourceImage,
      !!lastUser.attachedImage,
      lastUser.templateId,
      lastUser.creatorSettings,
    );
  }, [saveMessage, routePrompt]);

  /* ── Paywall confirmations ───────────────────────────────────────────── */

  const historyForGeneration = useCallback(() => messagesRef.current, []);

  /**
   * Fire the generation. Takes everything explicitly rather than reading the
   * pending-* state, so the free poster path can call it in the same tick it
   * receives the config — React would not have committed the state yet.
   */
  const startImageGeneration = useCallback(
    (
      cfg: PosterConfig | null,
      model: string,
      opts: { referenceImageUrls?: string[]; logoImage?: string; sourceImage?: string; txHash?: string; useFree?: boolean; aspectRatio?: string; quantity?: number },
    ) => {
      doGenerateImage(
        cfg ? buildDeHubBrandPrompt(cfg.finalPrompt) : pendingPrompt,
        model,
        historyForGeneration(),
        {
          sourceImage: opts.sourceImage,
          referenceImageUrls: opts.referenceImageUrls,
          aspectRatio: cfg ? undefined : opts.aspectRatio,
          quantity: cfg ? 1 : opts.quantity,
          logoImage: opts.logoImage,
          txHash: opts.txHash,
          useFree: opts.useFree,
          ...(cfg
            ? {
                headline: cfg.tagline.trim(),
                bannerRenderer: posterRenderer(cfg),
                bannerFormat:
                  cfg.dimension === 'landscape'
                    ? ('landscape' as const)
                    : cfg.dimension === 'square'
                      ? ('square' as const)
                      : ('portrait' as const),
              }
            : {}),
        },
      );
      setPendingPosterConfig(null);
      setPendingTemplateId(null);
      setPendingLogoImage(undefined);
      setPendingSourceImage(undefined);
    },
    [pendingPrompt, doGenerateImage, historyForGeneration],
  );

  const handleImageConfirm = useCallback((txHash: string) => {
    setImagePaywallVisible(false);
    startImageGeneration(pendingPosterConfig, imageModelOverride || settings.imageModel, {
      logoImage: pendingLogoImage,
      sourceImage: pendingSourceImage,
      referenceImageUrls: (pendingStudio?.referenceAssets?.filter(a => a.kind === 'image').length ?? 0) > 1 ? pendingStudio?.referenceAssets?.filter(a => a.kind === 'image').map(a => a.uri) : undefined,
      aspectRatio: pendingStudio?.aspect ?? getTemplate(pendingTemplateId)?.aspect,
      txHash,
      quantity: pendingStudio?.imageBatch ?? 1,
    });
  }, [
    imageModelOverride,
    settings.imageModel,
    pendingPosterConfig,
    pendingSourceImage,
    pendingLogoImage,
    pendingTemplateId,
    pendingStudio,
    startImageGeneration,
  ]);

  const handleImageFree = useCallback(() => {
    setImagePaywallVisible(false);
    startImageGeneration(null, imageModelOverride || settings.imageModel, {
      sourceImage: pendingSourceImage,
      referenceImageUrls: (pendingStudio?.referenceAssets?.filter(a => a.kind === 'image').length ?? 0) > 1 ? pendingStudio?.referenceAssets?.filter(a => a.kind === 'image').map(a => a.uri) : undefined,
      aspectRatio: pendingStudio?.aspect ?? getTemplate(pendingTemplateId)?.aspect,
      useFree: true,
    });
  }, [imageModelOverride, settings.imageModel, pendingSourceImage, pendingTemplateId, pendingStudio, startImageGeneration]);

  const handleVideoConfirm = useCallback((txHash: string, avatar?: import('../libs/creatorAvatar').AvatarSubmission) => {
    setVideoPaywallVisible(false);
    doGenerateVideo(
      pendingPrompt,
      settings.videoModel,
      historyForGeneration(),
      pendingSourceImage,
      txHash,
      getTemplate(pendingTemplateId),
      pendingStudio,
      avatar,
    );
    setPendingTemplateId(null);
    setPendingSourceImage(undefined);
  }, [
    pendingPrompt,
    settings.videoModel,
    pendingSourceImage,
    pendingTemplateId,
    pendingStudio,
    doGenerateVideo,
    historyForGeneration,
  ]);

  const handleToolConfirm = useCallback((txHash: string) => {
    setToolPaywallVisible(false);
    doRunTool(selectedToolId, toolCategory, pendingPrompt, historyForGeneration(), {
      sourceImage: pendingSourceImage,
      lyrics: pendingToolLyrics,
      lyricsPostId: lyricsSource ? Number(lyricsSource.tokenId) : undefined,
      style: pendingMusicStyle,
      txHash,
    });
    setPendingSourceImage(undefined);
    setPendingToolLyrics(undefined);
    setLyricsSource(null);
    setPendingMusicStyle(undefined);
  }, [
    lyricsSource,
    pendingMusicStyle,
    selectedToolId,
    toolCategory,
    pendingPrompt,
    pendingSourceImage,
    pendingToolLyrics,
    doRunTool,
    historyForGeneration,
  ]);

  const handleMusicConfirm = useCallback(
    (params: MusicParams) => {
      setMusicVisible(false);
      // Same structured prompt web builds; lyrics travel separately so the
      // model does not treat them as style instructions.
      const parts: string[] = [];
      if (params.title) parts.push(`Title: ${params.title}`);
      if (params.style) parts.push(`Style: ${params.style}`);
      if (params.voiceGender !== 'auto') parts.push(`Voice: ${params.voiceGender}`);
      setPendingPrompt(parts.join('. ') || pendingPrompt || 'Create a song');
      setPendingMusicStyle(params.style);
      setPendingToolLyrics(params.lyrics || undefined);
      setToolCategory('music');
      setSelectedToolId(DEFAULT_TOOL_FOR_CATEGORY.music);
      // Present the paywall only after the music sheet has finished closing:
      // its Modal stays mounted for its 220 ms close animation, and a second
      // native Modal presented while it is still up is refused on iOS.
      setTimeout(() => setToolPaywallVisible(true), 300);
    },
    [pendingPrompt],
  );

  const handlePosterConfirm = useCallback(
    async (config: PosterConfig) => {
      setPosterVisible(false);
      let logo: string | undefined;
      try {
        logo = await bundledLogoDataUrl(config.logoVariant);
        setPendingLogoImage(logo);
      } catch (err) {
        log.error('logo asset unavailable:', err);
        // Without the wordmark this is not a brand poster, so say so rather
        // than quietly generating something off-brand.
        toastError(t('aiChat.logoLoadFailed'));
      }

      // A template banner is free, so there is nothing to quote and no reason
      // to make anyone tap through a price. Go straight to the render, the way
      // web does. Only the cinematic archetypes reach a metered model.
      if (posterRenderer(config) === 'template') {
        setPendingSourceImage(undefined);
        startImageGeneration(config, DEHUB_BRAND_IMAGE_MODEL, { logoImage: logo });
        return;
      }

      setPendingPosterConfig(config);
      setPendingSourceImage(undefined);
      setImageModelOverride(DEHUB_BRAND_IMAGE_MODEL);
      setImagePaywallVisible(true);
    },
    [startImageGeneration],
  );

  /* ── Media actions ───────────────────────────────────────────────────── */

  const handleImagePress = useCallback(
    (url: string, allUrls: string[]) => {
      navigation.navigate(ScreenNames.ImageViewer, {
        images: allUrls.map((u) => ({ uri: u })),
        initialIndex: Math.max(allUrls.indexOf(url), 0),
        allowDownload: true,
      });
    },
    [navigation],
  );

  const handleAttachGenerated = useCallback((url: string) => {
    setAttachedImage(url);
    toastSuccess(t('aiChat.imageAttachedDescribe'));
  }, []);

  const handlePostSong = useCallback(async (url: string, tokenId: number) => {
    try {
      const source = await readLyrics(tokenId);
      const uri = await materialise(url, 'audio');
      if (!isScreenFocusedRef.current) return;
      const ext = uri.split('.').pop()?.toLowerCase() || 'mp3';
      const author = (source.minterUsername || source.minterUser?.username || source.mintername || source.minter || '').replace(/^@/, '');
      navigation.navigate(ScreenNames.Upload, {
        quotedTokenId: tokenId,
        quotedPost: source,
        lyricSong: true,
        initialText: _copy('lyricSongs.credit', { defaultValue: 'Lyrics by @{{author}}', author }),
        audio: { uri, name: `song.${ext}`, mimeType: AUDIO_MIME_BY_EXT[ext] || 'audio/mpeg' },
      });
    } catch {
      toastError(t('aiChat.couldNotPreparePost'));
    }
  }, [navigation, t, _copy]);

  const handlePostMedia = useCallback(
    async (url: string, kind: 'image' | 'video') => {
      try {
        const draft = await buildMediaDraft(url, kind);
        navigation.navigate(ScreenNames.Upload, { draft });
      } catch (err) {
        log.error('could not prepare media for posting:', err);
        toastError(t('aiChat.couldNotPreparePost'));
      }
    },
    [navigation],
  );

  const handleEditMedia = useCallback(async (url: string, kind: 'image' | 'video' | 'audio') => {
    if (onUseGenerated) { await onUseGenerated(url, kind); return; }
    if (editorImport.current || !isScreenFocusedRef.current) return;
    const controller = new AbortController();
    editorImport.current = controller;
    setEditingMediaUrl(url);
    try {
      const media = await importGeneratedMedia({ url, kind }, controller.signal);
      if (controller.signal.aborted || !isScreenFocusedRef.current) return;
      const project = generatedProject(media);
      await saveProject(project);
      if (!controller.signal.aborted && isScreenFocusedRef.current) navigation.push(ScreenNames.MediaEditor, { projectId: project.id });
    } catch (error) {
      if (!controller.signal.aborted) toastError(error instanceof MediaTooLargeError ? t('editor.video.tooLarge') : t('common.somethingWentWrong'));
    } finally {
      if (!controller.signal.aborted) setEditingMediaUrl(null);
      if (editorImport.current === controller) editorImport.current = null;
    }
  }, [navigation, t, onUseGenerated]);

  /* ── Composer helpers ────────────────────────────────────────────────── */

  const handleAttach = useCallback(async () => {
    try {
      const uri = await openCroppedImagePicker({ free: true });
      if (uri) setAttachedImage(uri);
    } catch {
      // user cancelled
    }
  }, []);

  const handleQuickAction = useCallback(
    (action: QuickAction) => {
      switch (action.kind) {
        case 'prompt':
          setInput(action.text);
          break;
        case 'poster':
          setPendingPrompt('');
          setPosterVisible(true);
          break;
        case 'song':
          setPendingPrompt('');
          setMusicVisible(true);
          break;
        case 'edit-image':
          handleAttach();
          break;
        case 'templates':
          setTemplatesVisible(true);
          break;
        case 'builder':
          navigation.navigate(ScreenNames.FeatureRequests);
          break;
      }
    },
    [handleAttach, navigation, setInput],
  );

  /* ── Voice chat ──────────────────────────────────────────────────────── */

  const { payForJob } = useJobPayment(!studio);
  const voiceReplyTo = useRef<string | null>(null);
  const sendVoiceTurnRef = useRef<(text: string) => void>(() => {});
  const voice = useVoiceChat({
    walletAddress,
    payForSession: (priceDhb) => payForJob(priceDhb, { purpose: 'voice' }),
    onTranscript: (text) => sendVoiceTurnRef.current(text),
  });

  /** A spoken turn goes through the same route as a typed one, minus the composer. */
  const sendVoiceTurn = useCallback(async (text: string) => {
    if (isLoading || restoring || submitLock.current) { voice.resume(); return; }
    submitLock.current = true;
    pendingDraftCompletion.current = () => {};
    setIsLoading(true);
    const userMessage: AIChatMessage = { id: newTurnId(), role: 'user', content: text };
    voiceReplyTo.current = userMessage.id ?? null;
    try {
      const history = [...messagesRef.current, userMessage];
      await saveMessage(history);
      await routePrompt(text, history, undefined, false);
    } catch (error) {
      log.error('voice turn failed:', error);
    } finally {
      submitLock.current = false;
      setIsLoading(false);
    }
  }, [isLoading, restoring, saveMessage, routePrompt, voice]);
  sendVoiceTurnRef.current = (text) => { void sendVoiceTurn(text); };

  // Once the answer to a spoken turn has landed, read it out; anything else
  // (an error, a paywall) goes straight back to listening.
  useEffect(() => {
    if (!voiceReplyTo.current || isLoading || streamingContent !== null) return;
    const list = messagesRef.current;
    const asked = list.findIndex(m => m.id === voiceReplyTo.current);
    if (asked < 0) return;
    voiceReplyTo.current = null;
    const answer = list.slice(asked + 1).find(m => m.role === 'assistant');
    if (answer && !answer.isError && answer.content) void voice.speak(answer.content);
    else voice.resume();
  }, [messages, isLoading, streamingContent, voice]);

  const toggleVoice = useCallback(() => {
    if (voice.isVoiceMode) voice.stop();
    else void voice.start();
  }, [voice]);
  // The ball works like a record button: tap to start, tap again to send what
  // you said, tap while it talks to skip. Stop Voice Chat under it ends it.
  const pressOrb = useCallback(() => {
    if (!voice.isVoiceMode) { void voice.start(); return; }
    if (voice.status === 'listening') voice.finishTurn();
    else if (voice.status === 'speaking') voice.skip();
  }, [voice]);

  // Leaving the tab ends the conversation rather than leaving the mic open.
  useEffect(() => {
    if (!isScreenFocused && voice.isVoiceMode) voice.stop();
  }, [isScreenFocused, voice]);

  const showStage = !studio && (isEmpty || voice.isVoiceMode);
  const lastReply = voice.isVoiceMode ? [...messages].reverse().find(m => m.role === 'assistant' && !m.isError)?.content : undefined;

  /** Arming a template also adopts the model it was tuned for, as on web. */
  const handlePickTemplate = useCallback(
    (tpl: CreatorTemplate) => {
      setTemplateId(tpl.id);
      if (studio) {
        setStudioSettings(normalizeCreatorSettings({ ...CREATOR_DEFAULTS[tpl.kind], referenceAssets: studioSettings.mode === tpl.kind ? studioSettings.referenceAssets : undefined, model: tpl.model ?? CREATOR_DEFAULTS[tpl.kind].model,
          aspect: tpl.aspect ?? CREATOR_DEFAULTS[tpl.kind].aspect }));
      }
      if (tpl.kind === 'video' && tpl.model && tpl.model in VIDEO_MODELS) {
        updateSettings({ videoModel: tpl.model as VideoModelKey });
      }
    },
    [updateSettings, studio, studioSettings, setStudioSettings],
  );

  const handleNewChat = useCallback(() => {
    streamRef.current?.abort();
    streamRef.current = null;
    setStreamingContent(null);
    startNewConversation();
    setAttachedImage(null);
    setIsLoading(false);
    setMaking(null);
  }, [startNewConversation]);

  // Back in the app after more than a day: the start page, unless it is busy.
  useEffect(() => {
    const back = AppState.addEventListener('change', (state) => {
      if (state === 'active' && !isLoading && isStale()) handleNewChat();
    });
    return () => back.remove();
  }, [isLoading, isStale, handleNewChat]);

  // Ask AI from a profile's ⋮ menu: a fresh chat, the ask sent straight away,
  // so the Assistant's confirm cards are the first thing on screen.
  const autoAskId = !studio && route.params?.autoSend ? route.params?.askId : undefined;
  const handledAsk = useRef<number | undefined>(undefined);
  const [autoSendText, setAutoSendText] = useState<string | null>(null);
  useEffect(() => {
    const prompt = route.params?.initialPrompt;
    if (!autoAskId || !prompt || handledAsk.current === autoAskId) return;
    handledAsk.current = autoAskId;
    handleNewChat();
    setAutoSendText(prompt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAskId]);
  useEffect(() => {
    if (!autoSendText || isLoading || restoring) return;
    // The new chat's draft can land after the prompt: put it back, send next pass.
    if (input.trim() !== autoSendText.trim()) { setInput(autoSendText); return; }
    setAutoSendText(null);
    void handleSend();
  }, [autoSendText, isLoading, restoring, input, setInput, handleSend]);

  // A voice note is sent like a typed message, after anything already typed.
  const sendVoiceNote = useCallback((spoken: string) => {
    const typed = input.trim();
    setAutoSendText(typed ? `${typed} ${spoken}` : spoken);
  }, [input]);

  const handleHistoryOpen = useCallback(() => {
    refreshConversations();
    setHistoryVisible(true);
  }, [refreshConversations]);
  // Stable, so the header (memoised) is not redrawn on each key typed.
  const openSettings = useCallback(() => setSettingsVisible(true), []);
  const openStyle = useCallback(() => setStyleVisible(true), []);
  const openSupport = useCallback(() => setSupportVisible(true), []);

  const handleHistorySelect = useCallback(
    (entry: ConversationEntry) => {
      for (const key of failedLibrarySaves.current) librarySaves.current.delete(key);
      failedLibrarySaves.current.clear();
      streamRef.current?.abort();
      streamRef.current = null;
      setStreamingContent(null);
      setIsLoading(false);
      setMaking(null);
      loadConversation(entry);
      },
    [loadConversation],
  );

  /* ── Render ──────────────────────────────────────────────────────────── */

  const renderedMessages = useMemo(() => {
    if (making && !making.landed) return [...messages, { id: making.id, role: 'assistant' as const, content: '', making }];
    if (streamingContent === null) return messages;
    return [...messages, { role: 'assistant' as const, content: streamingContent, isStreaming: true }];
  }, [messages, streamingContent, making]);

  const renderMessage = useCallback(
    ({ item }: { item: AIChatMessage }) => {
      const fresh = !!item.id && freshTurns.current.delete(item.id);
      const bubble = (
      <AssistantBubble
        message={item}
        wide={studio}
        onImagePress={handleImagePress}
        onAttachImage={handleAttachGenerated}
        onCopyImage={copyImage}
        onSaveMedia={(uri, kind) => kind === "video"
          ? downloadVideo({ url: uri, title: "dehub-video", username: user?.username })
          : saveToLibrary(uri, kind)}
        onPostSong={handlePostSong}
        onPostMedia={handlePostMedia}
        onEditMedia={handleEditMedia}
        editingMediaUrl={editingMediaUrl}
        onShareAudio={shareAudio}
        onRetry={item.isError ? handleRetry : undefined}
      />
      );
      return fresh ? <Animated.View entering={FadeInDown.duration(220)}>{bubble}</Animated.View> : bubble;
    },
    [handleImagePress, handleAttachGenerated, handlePostSong, handlePostMedia, handleEditMedia, editingMediaUrl, handleRetry, downloadVideo, user?.username, _copy, studio],
  );

  const keyExtractor = useCallback(
    (item: AIChatMessage, index: number) => item.id || `msg-${index}`,
    [],
  );

  const imagePaywallModels = useMemo(() => {
    const editing = !!pendingSourceImage;
    return IMAGE_MODEL_OPTIONS.filter((model) => !pendingStudio || model.id === pendingStudio.model).map((model) => ({
      id: model.id,
      name: model.name,
      description: model.description,
      baseCostUsd: model.baseCostUsd,
      // Flagged here rather than after payment: these models have no edit
      // endpoint at all, so generate-image rejects the request.
      unavailableReason:
        editing && !imageModelSupportsEdit(model) ? _copy("copy.7afab3ec73f3", { defaultValue: "Cannot edit an attached image" }) : undefined,
    }));
  }, [pendingSourceImage, pendingStudio, _copy]);

  const videoPaywallModels = useMemo(
    () =>
      VIDEO_MODEL_OPTIONS.filter((model) => !pendingStudio || model.id === pendingStudio.model).map((model) => ({
        id: model.id,
        name: model.name,
        description: model.description,
        // Per-second models are priced for the 5s clip this screen requests, so
        // the row figure matches what the server then quotes.
        baseCostUsd: videoBaseCostUsd(model, pendingStudio?.durationSeconds ?? VIDEO_DURATION_SECONDS),
        unavailableReason: pendingSourceImage
          ? videoSupportsImage(model)
            ? undefined
            : _copy("copy.36aed2deea70", { defaultValue: "Text-to-video only" })
          : videoSupportsText(model)
            ? undefined
            : _copy("copy.46b8d772591d", { defaultValue: "Needs an image to animate" }),
      })),
    [pendingSourceImage, pendingStudio, _copy],
  );

  const toolPaywallModels = useMemo(
    () =>
      getToolsByCategory(toolCategory).filter((tool) => !pendingStudio || tool.id === pendingStudio.model).map((tool) => ({
        id: tool.id,
        name: tool.name,
        description: tool.description,
        baseCostUsd: tool.baseCostUsd,
      })),
    [toolCategory, pendingStudio],
  );

  useEffect(() => {
    if (!walletAddress || !isScreenFocused) return;
    let request: AIChatMessage | undefined;
    for (const message of messages) {
      if (message.role === 'user') { request = message; continue; }
      if (!request?.id || !request.creatorSettings || message.isError || message.isVideoGenerating || message.isToolProcessing) continue;
      if (request.creatorOwner && request.creatorOwner !== walletAddress.toLowerCase()) continue;
      const url = message.modelUrl ?? message.videoUrl ?? message.audioUrl ?? message.imageUrl;
      const transcript = request.creatorSettings.audioSettings?.task === 'transcribe' ? message.content : undefined;
      if (!url && !transcript) continue;
      const kind = transcript ? 'audio' : message.modelUrl ? 'model3d' : message.videoUrl ? 'video' : message.audioUrl ? 'audio' : 'image';
      const id = creatorAssetId(request.id, message.id, kind, request.creatorAssetScheme);
      const saveKey = `${walletAddress}:${id}`;
      if (url && kind !== 'model3d' && editorRequests.current.has(request.id) && !deliveredEditorResults.current.has(id) && onGenerated) {
        deliveredEditorResults.current.add(id);
        onGenerated({ url, kind, name: request.content });
      }
      if (url && kind === 'model3d' && editorRequests.current.has(request.id) && !deliveredEditorResults.current.has(id) && onGeneratedModel) {
        deliveredEditorResults.current.add(id);
        onGeneratedModel(url, request.content);
      }
      if (librarySaves.current.has(saveKey)) continue;
      librarySaves.current.add(saveKey);
      // The server already archived this render; a second copy would list it twice.
      if (message.libraryId) {
        void queryClient.invalidateQueries({ queryKey: ['creator-library', walletAddress] });
        continue;
      }
      const creator = request.creatorSettings;
      const audioTask = creator.mode === 'audio' ? creator.audioSettings?.task : undefined;
      const asset: CreatorAssetToSave = { id, kind, url, prompt: request.content, model: audioTask ?? creator.model,
        transcript,
        posterUrl: message.modelUrl ? message.imageUrl : undefined,
        resolvedPrompt: prepareCreatorPrompt(request.content, getTemplate(request.templateId)),
        modelName: audioTask ? t(CREATOR_AUDIO_TASKS[audioTask].label) : creatorModels(creator.mode).find((model) => model.id === creator.model)?.name ?? creator.model,
        aspect: creator.aspect, presetId: request.templateId, createdAt: Date.now() };
      // Stream one file at a time, keeping large clips out of JS memory.
      librarySaveQueue.current = librarySaveQueue.current.then(async () => {
        try {
          await saveCreatorAsset(asset, walletAddress);
          void queryClient.invalidateQueries({ queryKey: ['creator-library', walletAddress] });
        } catch (error) {
          failedLibrarySaves.current.add(saveKey);
          log.error('Creator library save failed:', error);
          toastError(t('creator.studioCloudSaveFailed'));
        }
      });
    }
  }, [messages, walletAddress, isScreenFocused, queryClient, onGenerated, onGeneratedModel]);

  return (
    <View style={studio ? { flex: 1 } : s.root} className={studio ? 'bg-theme-neutrals-900' : undefined}>
      {embedded ? null : studio ? <ScreenHeader title={t('creator.studioTitle')} icon="creator" rightContent={
        <View className="flex-row items-center gap-2">
          <TouchableOpacity onPress={() => navigation.navigate(ScreenNames.CreatorGallery)} accessibilityRole="button" accessibilityLabel={t('creator.gallery.browse', { defaultValue: 'Browse generations' })} className="p-2"><Icon name="Image" size={20} color="#A1A1AA" /></TouchableOpacity>
          <SubscriptionCreditsPill />
          <TouchableOpacity onPress={handleHistoryOpen} accessibilityRole="button" accessibilityLabel={t('assistant.chatHistory')} className="p-2">
            <Icon name="History" size={18} color="#A1A1AA" />
          </TouchableOpacity>
        </View>
      } /> : <AssistantHeader
        onNewChat={handleNewChat}
        onHistoryPress={handleHistoryOpen}
        onSettingsPress={openSettings}
        onStylePress={openStyle}
        onSupportPress={openSupport}
        openTicketCount={supportTickets?.openCount ?? 0}
        styleLabel={currentStyle.label}
        hasMessages={!isEmpty}
      />}

      {showStage ? (
        <AssistantStage
          voiceMode={voice.isVoiceMode}
          status={voice.status}
          level={voice.level}
          exchangesLeft={voice.exchangesLeft}
          lastReply={lastReply}
          active={isScreenFocused}
          onOrbPress={pressOrb}
          onSkip={voice.skip}
          onStop={voice.stop}
          onAction={handleQuickAction}
        />
      ) : isEmpty && studio && restoring ? (
        // The last session is on its way back: no wall of looks for a blink before it.
        <View style={{ flex: 1 }} />
      ) : isEmpty ? (
        studio && (studioSettings.mode === 'video' || studioSettings.mode === 'image') ? (
          // Empty studio: a wall of real looks to start from (Scroller theme
          // gets one look full width instead), never a blank page.
          <ListFade size={LIST_FADE} style={{ flex: 1 }}><ScrollView style={{ flex: 1 }} fadingEdgeLength={LIST_EDGE} contentContainerStyle={{ paddingBottom: LIST_FADE }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
            <MotionLibraryShowcase variant={scrollerTheme ? 'showroom' : 'grid'} onPick={pickMotionClip}
              onMaboroshi={clip => navigation.navigate(ScreenNames.Maboroshi, { clip: clip.id })}
              extraChip={scrollerTheme ? undefined : <ViralTemplateShowcase chip onPick={pickEffect} />} />
          </ScrollView></ListFade>
        ) : (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, gap: 12 }} keyboardShouldPersistTaps="handled">
            <Text className="text-[13px] leading-[18px] text-theme-neutrals-400">{t('creator.studioWelcome')}</Text>
            <GenerationExample kind={studioSettings.mode} model={studioSettings.model} />
          </ScrollView>
        )
      ) : (
        <ListFade size={LIST_FADE} style={s.messageList}><FlatList
          ref={flatListRef}
          fadingEdgeLength={LIST_EDGE}
          data={renderedMessages}
          renderItem={renderMessage}
          keyExtractor={keyExtractor}
          style={s.messageList}
          contentContainerStyle={s.messageListContent}
          showsVerticalScrollIndicator={false}
          keyboardDismissMode="interactive"
          onScroll={onListScroll}
          scrollEventThrottle={32}
          onScrollBeginDrag={messageMotion.begin}
          onScrollEndDrag={messageMotion.endDrag}
          onMomentumScrollBegin={messageMotion.momentumBegin}
          onMomentumScrollEnd={messageMotion.momentumEnd}
          onContentSizeChange={() => {
            if (followBottom.current) flatListRef.current?.scrollToEnd({ animated: false });
            else if (isLoading) setShowJump(true);
          }}
          ListFooterComponent={
            !making && isLoading && streamingContent === null ? (
              <Animated.View style={s.typingRow} entering={lowEnd ? undefined : FadeIn.duration(180)}>
                <Image source={AI_AVATAR} style={s.typingAvatar} />
                <View style={s.typingBubble}>
                  <ThinkingDots />
                  <Text style={s.typingText}>
                    {activeTools.length > 0 ? describeTools(activeTools) : _copy("copy.b4739a4f0865", { defaultValue: "Thinking…" })}
                  </Text>
                </View>
              </Animated.View>
            ) : null
          }
        /></ListFade>
      )}
      {showJump && !isEmpty && (
        <Animated.View entering={lowEnd ? undefined : FadeIn.duration(150)} exiting={lowEnd ? undefined : FadeOut.duration(120)} style={s.jumpWrap} pointerEvents="box-none">
          <TouchableOpacity
            style={s.jumpLatest}
            onPress={() => scrollToEnd(true, true)}
            accessibilityRole="button"
            accessibilityLabel={t("communities.chatPanel.jumpToLatest", { defaultValue: "Jump to latest" })}
          >
            <Icon name="ArrowDown" size={14} color="#F4F4F5" />
            <Text style={s.jumpLatestText}>{t("communities.chatPanel.jumpToLatest", { defaultValue: "Jump to latest" })}</Text>
          </TouchableOpacity>
        </Animated.View>
      )}

      <Animated.View ref={composerRef} collapsable={false} style={composerRide}>
        {editingMediaUrl && <View className="flex-row items-center justify-between gap-3 px-4 py-3">
          <View className="flex-row items-center gap-2">
            <ActivityIndicator size="small" color="#A1A1AA" />
            <Text className="text-theme-neutrals-100">{t('creator.sending')}</Text>
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('common.cancel')}
            className="px-3 py-2" onPress={() => { editorImport.current?.abort(); setEditingMediaUrl(null); }}>
            <Text className="text-theme-neutrals-100">{t('common.cancel')}</Text>
          </TouchableOpacity>
        </View>}
        {studio && studioSettings.mode !== 'audio' && <CreatorReferenceAssets assets={studioSettings.referenceAssets ?? []}
          mode={studioSettings.mode} pickerVisible={assetPickerVisible} onClose={() => setAssetPickerVisible(false)} disabled={isLoading}
          onMention={tag => setInput(previous => `${previous}${previous && !/\s$/.test(previous) ? ' ' : ''}${tag} `)}
          onChange={referenceAssets => {
              draftReferences.modified();
            setInput(previous => remapAssetMentions(previous, (studioSettings.referenceAssets ?? []).map(asset => ({ key: asset.uri, kind: asset.kind })), referenceAssets.map(asset => ({ key: asset.uri, kind: asset.kind }))));
            const images = referenceAssets.filter(a => a.kind === 'image'); const clip = referenceAssets.find(a => a.kind === 'video');
            setAttachedImage(images[0]?.uri ?? null);
            if (clip && !VIDEO_MODELS[studioSettings.model]?.requiresVideoInput) setTemplateId(clip.seconds! > 15 ? 'reference-copy-motion' : 'reference-character-swap');
            setStudioSettings(previous => normalizeCreatorSettings({ ...previous, referenceAssets,
              model: clip && !VIDEO_MODELS[previous.model]?.requiresVideoInput ? (clip.seconds! > 15 ? 'kling-3-motion' : 'kling-o3-edit')
                : previous.mode === 'image' && images.length > 1 ? 'flux-3-image' : previous.model }));
          }} />}
        <MentionSuggestions
          visible={mentions.showSuggestions}
          suggestions={mentions.suggestions}
          onSelect={mentions.selectMention}
          loading={mentions.loading}
        />
        {activeTemplate && (
          <View style={s.templatePill}>
            <Text style={s.templatePillText} numberOfLines={2}>
              {t('creator.presetPlaceholder', {
                name: t(activeTemplate.nameKey),
                sample: activeTemplate.displaySample ?? activeTemplate.sample,
              })}
            </Text>
            <TouchableOpacity
              onPress={() => setTemplateId(null)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t('creator.clearPreset')}
            >
              <Icon name="X" size={16} color="#A1A1AA" />
            </TouchableOpacity>
          </View>
        )}
        {!studio && typeof linkedAction === 'string' && /^[a-f0-9]{24}$/i.test(linkedAction) && (
          <View style={{ marginHorizontal: 16, marginBottom: 8 }}>
            <AssistantActionCard key={linkedAction} actionId={linkedAction.toLowerCase()} />
          </View>
        )}
        {!voice.isVoiceMode && <AssistantInputBar
          controls={studio ? <>
        <CreatorStudioControls settings={studioSettings} prompt={input} draftScope={draftScope} onChange={next => {
          const selectedTemplate = getTemplate(templateId);
          if (next.model !== studioSettings.model && (VIDEO_MODELS[next.model]?.referenceMode === 'extend' || (selectedTemplate?.model && VIDEO_MODELS[selectedTemplate.model]?.requiresVideoInput))) setTemplateId(null);
          setStudioSettings(next);
        }}
          onMaboroshi={() => navigation.navigate(ScreenNames.Maboroshi)}
          onRemake={() => navigation.navigate(ScreenNames.CreatorRemake)}
          onMode={changeStudioMode} onPresets={() => setTemplatesVisible(true)}
          onAttach={studioSettings.mode === 'audio' ? undefined : () => setAssetPickerVisible(true)} disabled={isLoading}
          onWorkflow={workflow => { const preset = getTemplate(workflow === 'swap' ? 'reference-character-swap' : 'reference-copy-motion'); if (preset) handlePickTemplate(preset); }} />
          </> : undefined}
          stacked={studio}
          readOnly={effectMode}
          value={input}
          onChangeText={mentions.handleChangeText}
          onSelectionChange={mentions.handleSelectionChange}
          onSend={handleSend}
          onAttach={studio ? undefined : handleAttach}
          attachedImage={studio ? null : attachedImage}
          onRemoveImage={() => setAttachedImage(null)}
          loading={isLoading}
            allowEmpty={!!activeTemplate || !!(studio && ((studioSettings.mode === 'audio' && studioSettings.audioSettings?.media) || (studioSettings.mode === 'image' && IMAGE_MODELS[studioSettings.model]?.outpaint && attachedImage)))}
            placeholder={studio ? t(studioSettings.mode === 'image' && IMAGE_MODELS[studioSettings.model]?.outpaint ? 'creator.expandPromptHint' : 'creator.studioPrompt') : undefined}
          sendLabel={studio ? t('creator.studioCreate') : undefined}
          onVoicePress={studio || showStage || !DIGITAL_PURCHASES_ENABLED ? undefined : toggleVoice}
          onVoiceNote={studio || effectMode ? undefined : sendVoiceNote}
          voiceNoteWallet={walletAddress}
          voiceActive={voice.isVoiceMode}
        />}
      </Animated.View>

      <WhenOpened open={supportVisible}>
        {() => (
          <SupportTicketSheet
            visible={supportVisible}
            onClose={() => setSupportVisible(false)}
            enabled={!!user}
          />
        )}
      </WhenOpened>

      <WhenOpened open={historyVisible}>
        {() => (
          <ChatHistorySheet
            visible={historyVisible}
            onClose={() => setHistoryVisible(false)}
            conversations={conversations}
            loading={historyLoading}
            failed={historyFailed}
            onRetry={refreshConversations}
            onSelect={handleHistorySelect}
            onDelete={deleteConversation}
            onClearAll={clearAll}
            activeConversationId={conversationId}
            walletAddress={walletAddress}
            onMediaPress={handleImagePress}
          />
        )}
      </WhenOpened>

      <WhenOpened open={settingsVisible}>
        {() => (
          <AssistantSettingsSheet
            visible={settingsVisible}
            onClose={() => setSettingsVisible(false)}
            settings={settings}
            onChange={updateSettings}
          />
        )}
      </WhenOpened>

      <WhenOpened open={templatesVisible}>
        {() => (
          <TemplatesSheet
            visible={templatesVisible}
            onClose={() => setTemplatesVisible(false)}
            activeId={templateId}
            onSelect={handlePickTemplate}
            initialKind={studioSettings.mode === 'image' ? 'image' : 'video'}
          />
        )}
      </WhenOpened>

      <WhenOpened open={styleVisible}>
        {() => (
          <AssistantStyleSheet
            visible={styleVisible}
            onClose={() => setStyleVisible(false)}
            selectedStyle={selectedStyle}
            onSelect={handleStyleSelect}
          />
        )}
      </WhenOpened>

      <WhenOpened open={posterVisible}>
        {() => (
          <PosterConfigSheet
            visible={posterVisible}
            onClose={() => setPosterVisible(false)}
            userPrompt={pendingPrompt}
            onConfirm={handlePosterConfirm}
          />
        )}
      </WhenOpened>

      <WhenOpened open={musicVisible}>
        {() => (
          <MusicConfirmSheet
            visible={musicVisible}
            onClose={() => { setMusicVisible(false); setLyricsSource(null); }}
            sourceLyrics={lyricsSource?.description}
            userPrompt={pendingPrompt}
            onConfirm={handleMusicConfirm}
          />
        )}
      </WhenOpened>

      <CreditPaywallSheet
        visible={imagePaywallVisible}
        title={t('aiChat.generateImage')}
        icon="Image"
        models={imagePaywallModels}
        selectedModelId={imageModelOverride || settings.imageModel}
        onSelectModel={(id) => {
          setImageModelOverride(id);
          if (!pendingPosterConfig) updateSettings({ imageModel: id });
        }}
        quoteKind="image"
        quoteExtras={{ quantity: pendingStudio?.imageBatch ?? 1 }}
        isBusy={making?.kind === 'image'}
        onClose={() => setImagePaywallVisible(false)}
        onConfirm={handleImageConfirm}
        prompt={pendingPrompt} picture={pendingSourceImage}
        // Posters run their own pipeline and are not covered by free images.
        onConfirmFree={pendingPosterConfig ? undefined : handleImageFree}
        footnote={
          pendingPosterConfig
            ? _copy("copy.9aacb13bd84d", { defaultValue: "The wordmark and headline are composited after generation, crisply." })
            : undefined
        }
      />

      <CreditPaywallSheet
        visible={videoPaywallVisible}
        title={t('aiChat.generateVideo')}
        icon="Video"
        models={videoPaywallModels}
        selectedModelId={pendingStudio?.model ?? settings.videoModel}
        onSelectModel={(id) => {
          updateSettings({ videoModel: id });
          setPendingStudio(previous => previous ? normalizeCreatorSettings({ ...previous, model: id }) : null);
        }}
        quoteKind="video"
        quoteExtras={{ durationSeconds: pendingStudio?.durationSeconds ?? VIDEO_DURATION_SECONDS,
          ...creatorVideoQuoteHints(pendingStudio, pendingSourceImage) }}
        onClose={() => setVideoPaywallVisible(false)}
        onConfirm={handleVideoConfirm} avatarPrompt={pendingPrompt}
        prompt={pendingPrompt} picture={pendingSourceImage}
        footnote={_copy("copy.0f1f6dc49d7b", { defaultValue: "Renders take 1-3 minutes and keep going if you leave this screen." })}
      />

      <CreditPaywallSheet
        visible={toolPaywallVisible}
        title={CATEGORY_LABELS[toolCategory].label}
        icon={toolCategory === 'music' ? 'Music' : toolCategory === 'tts' ? 'Volume2' : 'Wand'}
        models={toolPaywallModels}
        selectedModelId={selectedToolId}
        onSelectModel={setSelectedToolId}
        quoteKind="tool"
        confirmLabel={t('paywall.run')}
        onClose={() => {
          setToolPaywallVisible(false);
          setLyricsSource(null);
          setPendingMusicStyle(undefined);
          setPendingToolLyrics(undefined);
        }}
        onConfirm={handleToolConfirm}
        prompt={pendingPrompt} picture={pendingSourceImage}
      />
      <CreditPaywallSheet
        visible={model3dPaywallVisible}
        title={t('creator.studioGenerateModel')}
        icon="Wand"
        models={pendingStudio ? creatorModels('3d').filter((model) => model.id === pendingStudio.model) : []}
        selectedModelId={pendingStudio?.model ?? CREATOR_DEFAULTS['3d'].model}
        onSelectModel={() => {}}
        quoteKind="model3d"
        quoteExtras={{ quality: pendingStudio?.textureQuality ?? 'none' }}
        onClose={() => setModel3dPaywallVisible(false)}
        onConfirm={(txHash) => { if (pendingStudio) void doGenerateModel3d(pendingStudio, txHash); }}
        prompt={pendingPrompt} picture={pendingSourceImage}
      />
    </View>
  );
}

const s = StyleSheet.create({
  templatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  templatePillText: { flex: 1, color: '#F4F4F5', fontSize: 13, lineHeight: 18 },
  root: {
    flex: 1,
    backgroundColor: '#010305',
  },
  welcomeWrap: {
    flex: 1,
    justifyContent: 'space-between',
  },
  welcomeCenter: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  welcomeText: {
    color: '#A6A9AC',
    fontSize: 15,
    lineHeight: 22,
  },
  messageList: {
    flex: 1,
  },
  messageListContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: LIST_FADE,
    flexGrow: 1,
  },
  typingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  typingAvatar: {
    width: 28,
    height: 28,
    borderRadius: avatarRadius(28),
    marginRight: 8,
  },
  typingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  typingText: {
    color: '#A6A9AC',
    fontSize: 13,
  },
  jumpWrap: {
    alignItems: 'center',
    marginTop: -44,
    height: 44,
    justifyContent: 'center',
    zIndex: 5,
  },
  jumpLatest: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    backgroundColor: 'rgba(39,39,42,0.94)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  jumpLatestText: { color: '#F4F4F5', fontSize: 13, fontWeight: '600' },
});

function AIChatScreenForAccount() {
  return (
    <SignInGate>
      <AIChatScreenInner />
    </SignInGate>
  );
}

export function CreatorStudioScreen(props: EmbeddedCreatorProps) {
  const user = useUser();
  return <AIChatScreenInner key={user?.walletAddress || user?.address || 'guest'} studio {...props} />;
}

export default function AIChatScreen() {
  const user = useUser();
  return <AIChatScreenForAccount key={user?.walletAddress || user?.address || 'guest'} />;
}
