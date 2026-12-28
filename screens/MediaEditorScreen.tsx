import { clipFontFamilies } from "../libs/editor/graphicFonts";
import { documentImageProfile, documentImageScale, type DocumentImageProfile } from "../libs/editor/documentImageProfile";
import { applyRehearsedPageDurations } from "../libs/editor/presentationRehearsal";
import { imageJpegQuality } from "../libs/editor/imageExportOptions";
import { exportPresentationNotes } from "../libs/editor/exportPresentationNotes";
import { designPageSections } from "../libs/editor/pageDetails";
import { exportPresentation } from "../libs/editor/exportPresentation";
import { cancelDesignColourPick } from "../libs/editor/designColourPicker";
import { duplicateDesignPageSelection } from "../libs/editor/designClone";
import { registerDesignPagePreview } from "../libs/editor/designPagePreviews";
import { DEFAULT_PEN, type PenSettings } from "../libs/editor/freehand";
import { renameDesignLayer } from "../libs/editor/designLayerNames";
import { normaliseBrandStyles } from "../libs/editor/brandStyles";
import type { DesignPdfLink } from "../libs/editor/designLinks";
import ThemePanel from '../components/ui/ThemePanel';
import { useTranslation as _useCopy } from 'react-i18next';
import { useSwipeBackAction } from '../hooks/useSwipeBack';
import { cloudDraftHistoryEditor } from "../libs/editor/cloudDraftHistoryEditor";
import { EditorControlGestureContext } from "../components/editor/EditorControlGesture";
import { projectTask } from "../libs/editor/projectTask";
import { useEditorProjectDraft } from "../libs/editor/useEditorProjectDraft";
import { projectReviewSnapshotKey } from "../libs/editor/cloudProjectReview";
import { completeEditorRecovery, discardEditorRecovery, lastRecoveryProject, readEditorRecovery, writeEditorRecovery } from '../libs/editor/draftRecovery';
import { useAccountDraftKey, useDraftState } from "../hooks/useDraftState";
import { useTextDraftHistory } from "../libs/editor/useTextDraftHistory";
import { changeSelectedTextCase, type TextCase } from "../libs/editor/textCase";
/**
 * Photo and video editor: layered designs of pictures, text and shapes, and
 * videos with sound on a timeline.
 *
 * Projects are the web editor's ProjectSnapshot, saved as-is (see
 * libs/editor/project.ts), so the same design opens in either app. A still
 * design shows the frame at STILL_TIME; once the timeline is open (it opens
 * by itself when a video or sound is added) the page shows the playhead.
 */
import Animated, { FadeIn, FadeInDown, FadeOutDown } from "react-native-reanimated";
import { MOTION } from "../theme/motion";
import React, { useLayoutEffect, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  BackHandler,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useUser } from "../context/AuthContext";
import { BRAND_OUTRO_DURATION, outroUsername } from "../libs/editor/brandOutro";
import { VIDEO_MATTE_ASSET_PREFIX, type VideoMatteProgress } from "../libs/editor/videoMatte";
import { backgroundRemovalScope, matchesBackgroundRemovalScope, backgroundRemovalFailureMessage, isBackgroundRemovalCancellation, type BackgroundRemovalFailure } from "../libs/editor/backgroundRemovalFailure";
import { GIF_CONTENT_LIMIT, gifPlan } from "../libs/editor/gif";
import ExportSheet from "../components/editor/ExportSheet";
import AssemblyMediaPreview from "../components/editor/AssemblyMediaPreview";
import { exportPageArchive } from "../libs/editor/exportPageArchive";
import { exportPdf } from "../libs/editor/exportPdf";
import { replaceDesignMedia } from "../libs/editor/replaceMedia";
import { pageExportFrames, type PageExportScope } from "../libs/editor/pageExports";
import { saveGif } from "../libs/editor/saveGif";
import { exportBaseName, exportFilename } from "../libs/editor/exportName";
import { saveEditorDownload } from "../libs/editor/saveEditorDownload";
import { clipExportRanges, type ExportScope } from "../libs/editor/exportRanges";
import { zipDownloadFiles } from "../libs/editor/zipDownloadFiles";
import { ZIP_DOWNLOAD_LIMIT } from "../libs/editor/zipArchive";
import * as ImagePicker from "expo-image-picker";
import * as MediaLibrary from "expo-media-library";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import Icon, { type IconName } from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import { PageSection, PaneRow } from "../components/page/PageKit";
import { DeHubLoader, ButtonLoader } from "../components/DeHubLoader";
import EditorCanvas, { type EditorCanvasHandle, type CaptionProgress } from "../components/editor/EditorCanvas";
import { captionLayers, type CaptionStyle } from "../libs/editor/captionLayout";
import { clipSourceSpan, detachAudio, reversedClip, subjectLayer } from "../libs/editor/clipTools";
import { REVERSE_MAX_SECONDS } from "../libs/editor/reverseLimits";
import { reframeKeys } from "../libs/editor/reframe";
import { findRetakes, removeRetakes } from "../libs/editor/retakes";
import { otherSpeakerRanges, segmentsFromTrim, speakerChangePoints, speakerTurns, summariseSpeakers } from "../libs/editor/speakers";
import { detectSpeakers } from "../services/speakers.service";
import { LinkImportSheet } from "../components/editor/LinkImportSheet";
import { nleExport, type NleMedia } from "../libs/editor/nleExport";
import { fitCaptionTrack } from "../libs/editor/textFit";
import { newId } from "../libs/editor/project";
import { elementPresetPatch } from "../libs/editor/elementPresets";
import {
  AdjustPanel,
  ArrangePanel,
  ASPECTS,
  AspectPanel,
  Chip,
  CornersPanel,
  CropPanel,
  FiltersPanel,
  FitPanel,
  FontPanel,
  LabelPanel,
  OpacityPanel,
  OutlinePanel,
  PositionPanel,
  ShadowPanel,
  Swatches,
  SWATCHES,
  TextColourPanel,
  TextStylePanel,
  type LayerClip,
  type Patch,
} from "../components/editor/EditorPanels";
import { BlendPanel, BrandPanel, DrawPanel, LayersPanel, ShapeStylePanel, ShapesPanel, TemplateTiles } from "../components/editor/EditorLayerPanels";
import AgentSheet, { type ChatEntry } from "../components/editor/AgentSheet";
import { rewritePrompt } from "../libs/editor/promptRewrite";
import GenerationWindow from "../components/editor/GenerationWindow";
import { importGeneratedMedia, type GeneratedMediaSource } from "../libs/editor/importGeneratedMedia";
import { importImageLayers, insertImageLayers } from '../libs/editor/imageLayers';
import { assemblyRequest, type AssemblyPlan } from "../libs/editor/assembly";
import { createAssemblyEdit } from "../libs/editor/applyAssembly";
import { useAssembly } from "../libs/editor/useAssembly";
import { findAssemblyScenes } from "../libs/editor/assemblyScenes";
import type { AssemblyAsset } from "../libs/editor/assemblyLibrary";
import { generationDraftOpener } from "../libs/editor/openGenerationDraft";
import type { GenerationDraft } from "../libs/editor/generationDraft";
import Timeline from "../components/editor/Timeline";
import StockPanel from "../components/editor/StockPanel";
import RecordingPanel from "../components/editor/RecordingPanel";
import ScenesPanel from "../components/editor/ScenesPanel";
import DesignTools from "../components/editor/DesignTools";
import PresentationView from "../components/editor/PresentationView";
import { appendPage, getPages, pageAt, removePage, reorderPage, setPageDuration } from "../libs/editor/pages";
import SubtitleFilesPanel from "../components/editor/SubtitleFilesPanel";
import { applyCaptionTranslation } from "../libs/editor/captionTranslation";
import { applyCaptionText } from "../libs/editor/captionText";
import { ShotTools } from "../components/editor/ShotTools";
import { HighlightTools } from "../components/editor/HighlightTools";
import { highlightCaptionWords, highlightProject, highlightSentences, sameHighlightSource, type HighlightRange } from "../libs/editor/highlights";
import { highlightChatRequest, highlightVisualScope, type HighlightChatResult } from "../libs/editor/highlightChat";
import { analyseVisualHighlights } from "../libs/editor/visualHighlightApi";
import { useHighlightChat } from "../libs/editor/useHighlightChat";
import { applyTimelineOp } from "../libs/editor/timelineAgent";
import { alignBeatCuts, clipBeatMap, clipBeatTimes } from "../libs/editor/beats";
import { AnimatePanel, CaptionStylePanel, SoundPanel, SpeedPanel, TransitionPanel } from "../components/editor/VideoPanels";
import { audioToolLayers, type AudioToolMode } from "../libs/editor/audioTools";
import { MotionPanel } from "../components/editor/MotionPanel";
import { removeKeysAt, retimeKeys } from "../libs/editor/keyframes";
import {
  addClip,
  deleteAndClose,
  duplicateInTime,
  findAdjacentNext,
  isVideoProject,
  maxTransitionFor,
  moveClip,
  projectDuration,
  retimeToPlayhead,
  setSourceDuration,
  setSpeed,
  setTrackMuted,
  setTransition,
  splitClip,
  trimClip,
} from "../libs/editor/timeline";
import { applyOps, askAgent, askSceneAgent, describeScene, type AgentMessage } from "../libs/editor/agent";
import { applyBrand, DEHUB_BRAND_COLORS, DEHUB_BRAND_FONTS, DEHUB_LOGO_URL, EMPTY_BRAND, hasBrand, loadBrand, saveBrand, type BrandKit } from "../libs/editor/brand";
import { TEMPLATES, templateOps } from "../libs/editor/templates";
import type { VideoTemplateAspect } from "../libs/editor/videoTemplates";
import { importStockAsset } from "../libs/editor/stock";
import { EDITOR_FONTS, fontFamilyCss as fontCssOf } from "../libs/editor/fonts";
import {
  addImage,
  addShape,
  addStroke,
  addText,
  layerList,
  arrangeClip,
  getClip,
  newProject,
  removeClip,
  setAspect,
  setBackground,
  STILL_TIME,
  updateClip,
  type Arrange,
} from "../libs/editor/project";
import {
  deleteProject,
  getMedia,
  mediaFileUri,
  listMedia,
  importClipFile,
  importPicture,
  MediaTooLargeError,
  mediaThumbUri,
  updateMediaMeta,
  listProjects,
  loadProject,
  saveCutout,
  discardVideoMattePage,
  saveProject,
  writeExport,
} from "../libs/editor/storage";
import { fontStylesheet } from "../libs/editor/fonts";
import { aspectToDims, type AspectPreset, type MediaClip, type ProjectSnapshot, type TextClip } from "../libs/editor/types";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";
import { toastError, toastSuccess } from "../libs";
import { appLocale } from "../libs/date.util";
import { LiveProjectSession } from "../components/editor/LiveProjectSession";
import { useProjectHistory } from "../libs/editor/useProjectHistory";
import { CloudProjects } from "../components/editor/CloudProjects";
import KeyboardSpace from "../components/ui/KeyboardSpace";
import { readableTableInk } from "../libs/editor/tableColourScale";
import { KeepDarkScope } from "../libs/jsx/tone";
import StatusNote from '../components/ui/StatusNote';

type Nav = NativeStackNavigationProp<AppStackParamList>;
type Route = RouteProp<AppStackParamList, typeof ScreenNames.MediaEditor>;


export default function MediaEditorScreen() {
  const user = useUser();
  return <MediaEditorForAccount key={user?.walletAddress || user?.address || 'guest'} />;
}

function MediaEditorForAccount() {
  const { t } = useTranslation();
  const route = useRoute<Route>();
  const [openId, setOpenId] = useState<string | null>(route.params?.projectId ?? null);
  // Opened from a creator library card: start a new project holding that file.
  const [importMedia, setImportMedia] = useState<GeneratedMediaSource | undefined>(route.params?.importMedia);
  const [draft, setDraft] = useState<ProjectSnapshot | null>(() => importMedia ? newProject(importMedia.kind === "video" ? "16:9" : "9:16", importMedia.name || t("creator.untitled")) : null);
  const [pickVideo, setPickVideo] = useState(false);

  if (draft || openId) {
    return <Workspace key={draft?.id ?? openId ?? ""} initial={draft} projectId={openId} pickVideo={pickVideo} importMedia={importMedia} onClose={() => { setDraft(null); setOpenId(null); setPickVideo(false); setImportMedia(undefined); }} />;
  }
  return <Home onOpen={setOpenId} onCreate={setDraft} onNewVideo={() => { setPickVideo(true); setDraft(newProject("9:16", t("creator.untitled"))); }} />;
}

// ── design list ──

function StartRow({ icon, label, onPress, first }: { icon: IconName; label: string; onPress: () => void; first?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className={`flex-row items-center px-4 py-3.5 ${first ? "" : "border-t border-white/10"}`} style={{ gap: 12 }}>
      <Icon name={icon} size={20} color="#fff" />
      <Text className="text-white text-[15px] font-semibold">{label}</Text>
    </Pressable>
  );
}

function Home({ onOpen, onCreate, onNewVideo }: { onOpen: (id: string) => void; onCreate: (p: ProjectSnapshot) => void; onNewVideo: () => void }) {
  const { t } = useTranslation();
  const recoveryScope = useAccountDraftKey('editor:recovery') ?? 'guest|editor:recovery';
  const [projects, setProjects] = useState<ProjectSnapshot[] | null>(null);
  const [templateBusy, setTemplateBusy] = useState<string | null>(null);
  const [templateAspect, setTemplateAspect] = useState<VideoTemplateAspect>("9:16");
  const [cloudOpen, setCloudOpen] = useState(false);

  // A template is the same list of operations the AI agent uses; photos are
  // fetched from the free stock library now, on the phone.
  const startFromTemplate = async (id: string) => {
    const tpl = TEMPLATES.find((x) => x.id === id);
    if (!tpl || templateBusy) return;
    const aspect = tpl.kind === "video" ? templateAspect : tpl.aspect;
    const ops = templateOps(id, t, tpl.kind === "video" ? templateAspect : undefined);
    if (!ops) return;
    setTemplateBusy(id);
    try {
      const base = newProject(aspect as Exclude<AspectPreset, "custom">, t(tpl.titleKey));
      const { project } = await applyOps(base, ops, { importStock: importStockAsset });
      onCreate(project);
    } catch {
      toastError(t("common.somethingWentWrong"));
    } finally {
      setTemplateBusy(null);
    }
  };

  const refresh = useCallback(() => {
    listProjects().then(saved => {
      const last = lastRecoveryProject(recoveryScope);
      const recovered = last ? readEditorRecovery(recoveryScope, last) : null;
      setProjects(recovered ? [recovered, ...saved.filter(p => p.id !== recovered.id)] : saved);
    });
  }, [recoveryScope]);
  useEffect(refresh, [refresh]);

  const confirmDelete = (p: ProjectSnapshot) => {
    Alert.alert(t("editor.app.deleteTitle"), t("editor.app.deleteBody", { title: p.title || t("creator.untitled") }), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("common.delete"), style: "destructive", onPress: () => { deleteProject(p.id).then(() => { discardEditorRecovery(recoveryScope, p.id); refresh(); }); } },
    ]);
  };

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      <ScreenHeader title={t("creator.editor")} />
      <FlatList
        data={projects ?? []}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ paddingTop: 10, paddingBottom: 32 }}
        ListHeaderComponent={
          <>
            <PageSection flush>
              <StartRow icon="Film" label={t("editor.app.newVideo")} onPress={onNewVideo} first />
              <StartRow icon="CloudUpload" label={t("editor.cloud.title")} onPress={() => setCloudOpen(true)} />
            </PageSection>
            <PageSection title={t("editor.app.newDesign")}>
              <View className="flex-row flex-wrap justify-between" style={{ rowGap: 10 }}>
                {ASPECTS.map((a) => {
                  const d = aspectToDims(a.id);
                  const ratio = d.width / d.height;
                  return (
                    <Pressable
                      key={a.id}
                      accessibilityRole="button"
                      onPress={() => onCreate(newProject(a.id, t("creator.untitled")))}
                      className="rounded-xl bg-white/[0.06] p-3 items-center"
                      style={{ width: "48.5%", gap: 8 }}
                    >
                      <View style={{ height: 64, justifyContent: "center" }}>
                        <View style={{ height: ratio >= 1 ? 64 / ratio : 64, aspectRatio: ratio, borderRadius: 6, borderWidth: 2, borderColor: "#fff" }} />
                      </View>
                      <Text className="text-white font-semibold">{t(a.key)}</Text>
                      <Text className="text-theme-neutrals-400 text-xs">{t("editor.app.dimensions", { width: d.width, height: d.height })}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </PageSection>
            <PageSection title={t("editor.videoTemplates.heading")}>
              <View className="mb-3"><AspectPanel value={templateAspect} onPick={setTemplateAspect} /></View>
              <TemplateTiles
                templates={TEMPLATES.filter(x => x.kind === "video").map(x => ({ id: x.id, aspect: templateAspect, preview: x.preview, title: t(x.titleKey), detail: t("editor.videoTemplates.duration", { seconds: x.duration }), ops: x.ops(t, templateAspect) }))}
                busyId={templateBusy}
                onPick={(id) => { void startFromTemplate(id); }}
              />
            </PageSection>
            <PageSection title={t("editor.templates.heading")}>
              <TemplateTiles
                templates={TEMPLATES.filter(x => x.kind !== "video").map(x => ({ id: x.id, aspect: x.aspect, preview: x.preview, title: t(x.titleKey), ops: x.ops(t) }))}
                busyId={templateBusy}
                onPick={(id) => { void startFromTemplate(id); }}
              />
            </PageSection>
          </>
        }
        renderItem={({ item, index }) => (
          <PaneRow first={index === 0} last={index === (projects?.length ?? 0) - 1}>
            {index === 0 ? <Text className="px-4 pt-4 pb-1 text-white text-[15px] font-semibold">{t("editor.app.yourDesigns")}</Text> : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => onOpen(item.id)}
              onLongPress={() => confirmDelete(item)}
              className={`flex-row items-center px-4 py-3 ${index > 0 ? "border-t border-white/10" : ""}`}
            >
              <Icon name={isVideoProject(item) ? "Film" : "Image"} size={20} color="#fff" />
              <View className="flex-1 mx-3">
                <Text className="text-white font-medium" numberOfLines={1}>{item.title || t("creator.untitled")}</Text>
                <Text className="text-theme-neutrals-400 text-xs">
                  {t("editor.app.dimensions", { width: item.settings.width, height: item.settings.height })}
                  {" · "}
                  {new Date(item.updatedAt).toLocaleDateString(appLocale())}
                </Text>
              </View>
              <Pressable onPress={() => confirmDelete(item)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("common.delete")}>
                <Icon name="Trash2" size={18} color="#9ca3af" />
              </Pressable>
            </Pressable>
          </PaneRow>
        )}
      />
      <CloudProjects visible={cloudOpen} onClose={() => setCloudOpen(false)} current={() => null} preserve={async () => {}} onOpen={onCreate} />
    </View>
  );
}

// ── editing ──

type Tool =
  | "page" | "background" | "stock" | "scenes" | "subtitles" | "record"
  | "filters" | "adjust" | "crop" | "corners" | "fit"
  | "font" | "colour" | "style" | "label" | "outline"
  | "shadow" | "opacity" | "position" | "arrange"
  | "shapes" | "draw" | "layers" | "shapeStyle" | "blend" | "brand"
  | "shots" | "highlights" | "speed" | "sound" | "transition" | "animate" | "motion" | "captions";

interface ToolButton {
  id: Tool | "photo" | "replacePhoto" | "replaceVideo" | "replaceMedia" | "text" | "edit" | "duplicate" | "delete" | "ai" | "removeBg" | "video" | "music" | "split" | "captions" | "detachAudio" | "removeBars" | "reframe" | "retakes" | "speakers" | "importLink" | "reverse" | "behind";
  icon: IconName;
  label: string;
}


function Workspace({ initial, projectId, pickVideo, importMedia, onClose }: { initial: ProjectSnapshot | null; projectId: string | null; pickVideo?: boolean; importMedia?: GeneratedMediaSource; onClose: () => void }) {
  const { t: _copy } = _useCopy();
  const user = useUser();
  const { t } = useTranslation();
  const nav = useNavigation<Nav>();
  const { height: windowHeight } = useWindowDimensions();
  const recoveryScope = useAccountDraftKey('editor:recovery') ?? 'guest|editor:recovery';
  const recovered = useMemo(() => {
    const id = initial?.id ?? projectId;
    return id ? readEditorRecovery(recoveryScope, id) : null;
  }, [recoveryScope, initial?.id, projectId]);
  const h = useProjectHistory(recovered ?? initial, snapshot => writeEditorRecovery(recoveryScope, { ...snapshot, updatedAt: Date.now() }));
  const project = h.project;
  const canvasRef = useRef<EditorCanvasHandle>(null);
  useLayoutEffect(() => {
    if (!project) return;
    return registerDesignPagePreview(project.id, async (snapshot, at, maxEdge) => {
      const canvas = canvasRef.current; if (!canvas) throw new Error("The design canvas is not ready");
      return canvas.exportImage("jpeg", 0.75, at, false, undefined, true, maxEdge, snapshot);
    });
  }, [project?.id]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool | null>(null);
  // Record mode (web editorUiStore recordMotion): placement edits with the
  // playhead inside a layer key it there. Kept across selections, like the web.
  const [recordMotion, setRecordMotion] = useState(false);
  const [missing, setMissing] = useState(false);
  const drafts = useEditorProjectDraft({ rendered: project, current: h.latest, holdEdits: h.holdEdits, commit: h.commit });
  const [exportOpen, setExportOpen] = useState(false);
  const [presentation, setPresentation] = useState<{ project: ProjectSnapshot; time: number } | null>(null);
  useEffect(() => setPresentation(null), [project?.id]);
  const [cloudOpen, setCloudOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [captionProgress, setCaptionProgress] = useState<CaptionProgress | null>(null);
  const [audioProgress, setAudioProgress] = useState<number | null>(null);
  const audioController = useRef<AbortController | null>(null);
  useEffect(() => () => audioController.current?.abort(), []);
  // Freehand pen; while set, one finger draws on the page.
  const [pen, setPen] = useState<PenSettings | null>(null);
  const [lastPen, setLastPen] = useState<PenSettings>({ ...DEFAULT_PEN });
  // AI chat and brand kit.
  const [chatOpen, setChatOpen] = useState(false);
  const [generatorWindow, setGeneratorWindow] = useState<'closed' | 'open' | 'minimized'>('closed');
  const [generatorDraft, setGeneratorDraft] = useState<GenerationDraft | null>(null);
  const [chat, setChat] = useState<ChatEntry[]>([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [openingGenerator, setOpeningGenerator] = useState(false);
  const generatorOpeningRef = useRef(false);
  const [highlightChatState, highlightChat] = useHighlightChat({
    current: h.latest,
    plan: askSceneAgent,
    visual: {
      sample: (clip, windows, signal, progress) => {
        setPlaying(false);
        if (!canvasRef.current) return Promise.reject(new Error("canvas unavailable"));
        return canvasRef.current.sampleVisual(clip, windows, signal, progress);
      },
      analyse: analyseVisualHighlights,
    },
    transcribe: (clip, progress, signal) => {
      setPlaying(false);
      if (!canvasRef.current) return Promise.reject(new Error("canvas unavailable"));
      return canvasRef.current.transcribe(clip, p => progress(p.stage === "download" ? "download" : "transcribe", p.fraction), signal);
    },
    create: (original, clipId, ranges, signal) => createHighlights(original, clipId, ranges, t("editor.highlights.projectTitle", { title: original.title }), signal),
  });
  const [assemblyNames, setAssemblyNames] = useState<Record<string, string>>({});
  const [libraryPreview, setLibraryPreview] = useState<MediaClip | null>(null);
  const assemblyPreparation = useRef<AbortController | null>(null);
  useEffect(() => () => assemblyPreparation.current?.abort(), []);
  useEffect(() => { assemblyPreparation.current?.abort(); setLibraryPreview(null); }, [project?.id]);
  const [assemblyState, assembly] = useAssembly({ current: h.latest, library: listMedia,
    match: (clips, focus, signal, progress) => findAssemblyScenes(clips, focus, { optIn: true }, (clip, windows, abort, sampled) => {
      setPlaying(false);
      if (!canvasRef.current) return Promise.reject(new Error("canvas unavailable"));
      return canvasRef.current.sampleVisual(clip, windows, abort, sampled);
    }, analyseVisualHighlights, signal, progress),
    create: (original, plan, signal, library) => createAssembly(original, plan, signal, library) });
  const assemblySourceChanged = assemblyState.sourceId !== null && !assembly.matchesSource(project);
  useEffect(() => { if (assemblySourceChanged || !assemblyState.sourceId) setLibraryPreview(null); }, [assemblySourceChanged, assemblyState.sourceId]);
  const highlightSourceChanged = highlightChatState.clipId !== null && !highlightChat.matchesSource(project);
  const [brand, setBrand] = useState<BrandKit>(EMPTY_BRAND);
  useEffect(() => { loadBrand().then(setBrand); }, []);
  // Background removal in progress: the model download, then the cut itself.
  const [cutting, setCutting] = useState<{ fraction: number } | null>(null);
  const cuttingRef = useRef(false);
  const videoMatteController = useRef<AbortController | null>(null);
  const [videoMatteProgress, setVideoMatteProgress] = useState<VideoMatteProgress | null>(null);
  const [videoMatteFailure, setVideoMatteFailure] = useState<BackgroundRemovalFailure | null>(null);
  useEffect(() => () => videoMatteController.current?.abort(), []);
  useEffect(() => { videoMatteController.current?.abort(); }, [project?.id]);
  // Timeline: the playhead, playback and the strip under the page.
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const highlightPreviewEnd = useRef<number | null>(null);
  useEffect(() => { highlightPreviewEnd.current = null; }, [project?.id]);
  useEffect(() => {
    if (highlightPreviewEnd.current !== null && time >= highlightPreviewEnd.current) {
      const end = highlightPreviewEnd.current; highlightPreviewEnd.current = null;
      setPlaying(false); setTime(end);
    }
  }, [time]);
  const [timelineOpen, setTimelineOpen] = useState<boolean | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [mediaLoading, setMediaLoading] = useState(0);
  const [rendering, setRendering] = useState<number | null>(null);
  const downloadController = useRef<AbortController | null>(null);
  const [clipDownloadLabel, setClipDownloadLabel] = useState("");
  useEffect(() => () => downloadController.current?.abort(), []);
  // Snapshot a timeline drag started from; each frame applies the whole drag to it.
  const dragBase = useRef<ProjectSnapshot | null>(null);
  const updateBrand = (kit: BrandKit) => { setBrand(kit); void saveBrand(kit); };
  const dehubLogoId = useRef<string | null>(null);

  // Open an existing design.
  useEffect(() => {
    if (initial || recovered || !projectId) return;
    let cancelled = false;
    loadProject(projectId).then((p) => {
      if (cancelled || h.latest()) return;
      if (p) h.reset(p);
      else { toastError(t("common.somethingWentWrong")); onClose(); }
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  // Autosave, a moment after the last change.
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(project);
  latest.current = project;
  // A new design is only written once it has something in it, so opening the
  // editor and backing out does not leave an empty "Untitled" behind.
  const persisted = useRef(!!projectId);
  const flush = useCallback(async () => {
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    const p = latest.current;
    if (!p) return;
    persisted.current = true;
    const snapshot = readEditorRecovery(recoveryScope, p.id) ?? { ...p, updatedAt: Date.now() };
    await saveProject(snapshot).then(() => completeEditorRecovery(recoveryScope, snapshot)).catch(() => {});
  }, [recoveryScope]);
  useEffect(() => {
    if (!project) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => { void flush(); }, 700);
  }, [project, flush]);
  useEffect(() => () => { void flush(); }, [flush]);

  const editorMounted = useRef(true);
  useEffect(() => { editorMounted.current = true; return () => { editorMounted.current = false; }; }, []);
  const openDraft = useMemo(() => generationDraftOpener({
    current: () => editorMounted.current ? latest.current : null,
    save: async p => {
      if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
      await saveProject(p);
      persisted.current = true;
    },
    open: draft => {
      setPlaying(false);
      setChatOpen(false);
      setGeneratorDraft(draft);
      setGeneratorWindow('open');
    },
  }), [nav]);
  const openGenerator = async (draft: GenerationDraft) => {
    if (generatorOpeningRef.current) return;
    generatorOpeningRef.current = true;
    setOpeningGenerator(true);
    try { await openDraft(draft); }
    catch { if (editorMounted.current) toastError(t("common.somethingWentWrong")); }
    finally { generatorOpeningRef.current = false; if (editorMounted.current) setOpeningGenerator(false); }
  };

  const selected = project ? getClip(project, selectedId) : null;
  const showTimeline = !!project && (timelineOpen ?? isVideoProject(project));
  const duration = project ? projectDuration(project) : 0;
  // The moment the page shows; keyed layers are edited as they stand here.
  const canvasTime = showTimeline || project?.settings.pages?.length ? time : STILL_TIME;
  // Keys need the playhead, so recording only runs while the timeline shows.
  const recording = recordMotion && showTimeline;

  const videoIds = useMemo(
    () => (project ? [...new Set(project.clips.flatMap((c) => (c.kind === "video" ? [c.mediaId] : [])))].join("|") : ""),
    [project],
  );
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next: Record<string, string> = {};
      for (const id of videoIds ? videoIds.split("|") : []) {
        const meta = await getMedia(id);
        const uri = meta ? mediaThumbUri(meta) : null;
        if (uri) next[id] = uri;
      }
      if (!cancelled) setThumbs(next);
    })();
    return () => { cancelled = true; };
  }, [videoIds]);

  // The playhead never sits past the end.
  useEffect(() => {
    if (time > duration) setTime(duration);
  }, [time, duration]);

  // Drop a selection whose layer went away (undo, delete).
  useEffect(() => {
    if (selectedId && project && !getClip(project, selectedId)) setSelectedId(null);
  }, [project, selectedId]);

  const select = useCallback((id: string | null) => {
    setSelectedId(id);
    setTool(null);
    setPen(null);
  }, []);

  const patchSelected = (patch: Patch, mode: "live" | "commit") => {
    if (!project || !selectedId) return;
    const next = updateClip(project, selectedId, patch);
    if (mode === "live") h.live(next);
    else h.commit(next);
  };

  const addPhoto = async (replaceId?: string) => {
    if (!project || (replaceId && getClip(project, replaceId)?.locked)) return;
    const task = projectTask(project ? h.holdEdits(projectReviewSnapshotKey(project)) : null, () => editorMounted.current && h.latest() === project);
    if (!task) return;
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
      if (!task.isCurrent() || res.canceled || !res.assets?.[0]) return;
      setBusy(true);
      try {
        const a = res.assets[0];
        const meta = await importPicture({ uri: a.uri, width: a.width, height: a.height, mimeType: a.mimeType, fileName: a.fileName });
        if (!task.isCurrent()) return;
        if (replaceId) {
          const target = project.clips.find(c => c.id === replaceId);
          const previous = target && "mediaId" in target ? await getMedia(target.mediaId) : null;
          if (!task.isCurrent()) return;
          const next = replaceDesignMedia(project, replaceId, meta, previous);
          if (next !== project) { h.commit(next); select(replaceId); }
          return;
        }
        const { project: next, clipId } = addImage(project, meta.id);
        h.commit(atPlayhead(next, clipId));
        select(clipId);
      } catch {
        toastError(t("common.somethingWentWrong"));
      } finally {
        setBusy(false);
      }
    } finally { task.release(); }
  };

  // In a video, a new picture, text or shape shows from the playhead for a few
  // seconds instead of the whole video.
  const atPlayhead = (p: ProjectSnapshot, clipId: string, start = time) => {
    if (showTimeline && isVideoProject(p)) return retimeToPlayhead(p, clipId, start);
    if (!p.settings.pages?.length) return p;
    const page = pageAt(getPages(p.settings, p.clips), start);
    return updateClip(p, clipId, { start: page.start, duration: page.end - page.start });
  };

  const addVideos = async (replaceId?: string) => {
    if (!project || (replaceId && getClip(project, replaceId)?.locked)) return;
    const task = projectTask(project ? h.holdEdits(projectReviewSnapshotKey(project)) : null, () => editorMounted.current && h.latest() === project);
    if (!task) return;
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["videos"],
        allowsMultipleSelection: !replaceId,
        selectionLimit: replaceId ? 1 : 20,
        orderedSelection: true,
        quality: 1,
        // iPhone HEVC and slow-mo come back as plain H.264 the canvas can decode.
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (!task.isCurrent() || res.canceled || !res.assets?.length) return;
      setBusy(true);
      let next = project;
      let lastId: string | null = null;
      try {
        for (const a of res.assets) {
          try {
            const meta = await importClipFile({
              uri: a.uri,
              kind: "video",
              mimeType: a.mimeType,
              fileName: a.fileName,
              width: a.width,
              height: a.height,
              duration: a.duration ? a.duration / 1000 : null,
            });
            if (!task.isCurrent()) return;
            if (replaceId) {
              const target = project.clips.find(c => c.id === replaceId);
              const previous = target && "mediaId" in target ? await getMedia(target.mediaId) : null;
              if (!task.isCurrent()) return;
              next = replaceDesignMedia(project, replaceId, meta, previous); lastId = replaceId;
              break;
            }
            // The first video of a new design sets the page shape.
            if (!next.clips.length && meta.width && meta.height) next = setAspect(next, nearestAspect(meta.width / meta.height));
            const r = addClip(next, { id: meta.id, kind: "video", duration: meta.duration ?? 0 }, project.settings.pages?.length ? time : 0);
            next = r.project;
            lastId = r.clipId;
          } catch (e) {
            toastError(e instanceof MediaTooLargeError ? t("editor.video.tooLarge") : t("common.somethingWentWrong"));
          }
        }
        if (task.isCurrent() && next !== project) {
          h.commit(next);
          setTimelineOpen(true);
          if (lastId) select(lastId);
        }
      } finally {
        setBusy(false);
      }
    } finally { task.release(); }
  };

  const addMusic = async () => {
    if (!project) return;
    const task = projectTask(project ? h.holdEdits(projectReviewSnapshotKey(project)) : null, () => editorMounted.current && h.latest() === project);
    if (!task) return;
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: "audio/*", copyToCacheDirectory: true });
      if (!task.isCurrent() || res.canceled || !res.assets?.[0]) return;
      setBusy(true);
      try {
        const a = res.assets[0];
        const meta = await importClipFile({ uri: a.uri, kind: "audio", mimeType: a.mimeType, fileName: a.name });
        // Music runs under the whole video from the playhead; its real length
        // arrives from the canvas (onMediaReady) and trims it to fit.
        if (!task.isCurrent()) return;
        const end = projectDuration(project);
        const at = showTimeline ? Math.min(time, Math.max(0, end - 0.5)) : 0;
        const span = end - at > 1 ? end - at : 30;
        const r = addClip(project, { id: meta.id, kind: "audio", duration: meta.duration ?? span }, at);
        h.commit(r.project);
        setTimelineOpen(true);
        select(r.clipId);
      } catch (e) {
        toastError(e instanceof MediaTooLargeError ? t("editor.video.tooLarge") : t("common.somethingWentWrong"));
      } finally {
        setBusy(false);
      }
    } finally { task.release(); }
  };

  // The canvas measured a video or sound: keep its length honest.
  const onMediaReady = (id: string, info: { duration?: number; width?: number; height?: number }) => {
    if (!info.duration || !isFinite(info.duration)) return;
    void updateMediaMeta(id, { duration: info.duration, ...(info.width ? { width: info.width, height: info.height } : {}) });
    const now = h.latest();
    if (!now) return;
    const next = setSourceDuration(now, id, info.duration);
    if (next !== now) h.replace(next);
  };

  // ── timeline gestures: live while the finger moves, one undo step when it lifts ──
  const onTrim = (id: string, edge: "in" | "out", delta: number, phase: "live" | "end") => {
    const base = dragBase.current ?? h.latest();
    if (!base) return;
    dragBase.current = base;
    setPlaying(false);
    const next = trimClip(base, id, edge, delta);
    h.live(next);
    const c = getClip(next, id);
    if (c) setTime(edge === "in" ? c.start : Math.max(c.start, c.start + c.duration - 0.001));
    if (phase === "end") { h.settle(); dragBase.current = null; }
  };
  const onMove = (id: string, start: number, phase: "live" | "end") => {
    const base = dragBase.current ?? h.latest();
    if (!base) return;
    dragBase.current = base;
    setPlaying(false);
    h.live(moveClip(base, id, start));
    if (phase === "end") { h.settle(); dragBase.current = null; }
  };

  const splitSelected = () => {
    if (!project || !selectedId) return;
    const r = splitClip(project, selectedId, time);
    if (!r) { toastError(t("editor.video.splitHint")); return; }
    h.commit(r.project);
    setSelectedId(r.rightId);
  };

  const togglePlay = () => {
    if (!project) return;
    if (playing) { setPlaying(false); return; }
    if (duration <= 0) return;
    if (time >= duration - 0.05) setTime(0);
    setPlaying(true);
  };

  const addTextLayer = () => {
    if (!project) return;
    const { project: next, clipId } = addText(project, t("editor.app.newText"));
    h.commit(atPlayhead(next, clipId));
    select(clipId);
    drafts.openText(clipId, h.latest());
  };

  const onArrange = (a: Arrange) => {
    if (project && selectedId) h.commit(arrangeClip(project, selectedId, a));
  };

  // Same maths as the web's Auto enhance (dehubweb src/lib/editor/autoEnhance.ts),
  // with the picture measured inside the canvas page.
  const autoEnhance = async () => {
    if (!project || !selected || selected.kind !== "image") return;
    const task = projectTask(project ? h.holdEdits(projectReviewSnapshotKey(project)) : null, () => editorMounted.current && h.latest()?.id === project!.id && h.latest()?.clips.find(c => c.id === selected!.id) === selected);
    if (!task) return;
    try {
      const stats = await canvasRef.current?.pictureStats(selected.mediaId);
      if (!task.isCurrent()) return;
      if (!stats) { toastError(t("editor.adjust.autoFailed")); return; }
      const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
      const round = (v: number) => Math.round(v * 100) / 100;
      h.commit(updateClip(h.latest()!, selected.id, {
        effects: {
          ...selected.effects,
          brightness: round(clamp(1 + (0.5 - stats.mean) * 0.8, 0.85, 1.3)),
          contrast: round(clamp(1 + (0.22 - stats.std) * 1.5, 0.95, 1.3)),
          saturation: round(clamp(1 + (0.35 - stats.sat) * 0.8, 1, 1.3)),
        },
      }));
    } finally { task.release(); }
  };

  // Runs on the phone inside the canvas page; resolves with the cut-out's media id.
  const cutoutMedia = async (mediaId: string): Promise<string | null> => {
    if (cuttingRef.current || videoMatteController.current) return null;
    cuttingRef.current = true;
    setCutting({ fraction: 0 });
    try {
      const out = await canvasRef.current?.removeBackground(mediaId, (fraction) => setCutting({ fraction }));
      if (!out) return null;
      const source = await getMedia(mediaId);
      const meta = await saveCutout(out.dataUrl, out.width, out.height, source?.name ?? "picture");
      return meta.id;
    } catch {
      return null;
    } finally {
      cuttingRef.current = false;
      setCutting(null);
    }
  };

  const cutoutVideo = async (clip: MediaClip): Promise<MediaClip["videoMatte"]> => {
    if (!project || cuttingRef.current || videoMatteController.current || !canvasRef.current || clip.locked) return null;
    const controller = new AbortController(); videoMatteController.current = controller; setPlaying(false);
    setVideoMatteProgress({ stage: "frames", fraction: 0, completed: 0, total: 0 });
    const before = project.id, stored: string[] = []; let disposed = false, complete = false;
    const scope = backgroundRemovalScope(before, clip); setVideoMatteFailure(null);
    const current = () => {
      const now = h.latest(), target = now?.clips.find(c => c.id === clip.id);
      return !disposed && !controller.signal.aborted && now?.id === before && target?.kind === "video" && !target.locked && target.mediaId === clip.mediaId && target.trimIn === clip.trimIn && target.duration === clip.duration && (target.speed ?? 1) === (clip.speed ?? 1);
    };
    const cancelled = () => { const error = new Error("Background removal cancelled"); error.name = "AbortError"; return error; };
    try {
      const out = await canvasRef.current.removeVideoBackground(clip, project.settings.fps, setVideoMatteProgress, controller.signal, async page => {
        if (!current()) throw cancelled();
        const meta = await saveCutout(page.dataUrl, page.atlasWidth, page.atlasHeight, VIDEO_MATTE_ASSET_PREFIX + newId());
        if (!current()) { await discardVideoMattePage(meta.id); throw cancelled(); }
        stored.push(meta.id); return meta.id;
      });
      if (!current()) return null;
      if (!out.matte) throw new Error(t("editor.app.bgRemoveFailed"));
      complete = true; return out.matte;
    } catch (error) {
      const now = h.latest();
      if (!controller.signal.aborted && !isBackgroundRemovalCancellation(error) && matchesBackgroundRemovalScope(scope, now?.id, now?.clips.find(c => c.id === clip.id))) {
        setVideoMatteFailure({ ...scope!, message: backgroundRemovalFailureMessage(error, t("editor.app.bgRemoveFailed")) });
      }
      throw error;
    } finally {
      disposed = true;
      if (!complete) await Promise.all(stored.map(discardVideoMattePage));
      videoMatteController.current = null; setVideoMatteProgress(null);
    }
  };

  const removeBackground = async () => {
    if (!selected || !project || selected.locked || (selected.kind !== "image" && selected.kind !== "video")) return;
    const task = projectTask(project ? h.holdEdits(projectReviewSnapshotKey(project)) : null, () => editorMounted.current && h.latest()?.id === project!.id && h.latest()?.clips.find(c => c.id === selected!.id) === selected);
    if (!task) return;
    try {
      if (selected.kind === "video") {
        if (selected.videoMatte) { h.commit(updateClip(project, selected.id, { videoMatte: null })); return; }
        const before = project.id, clip = selected;
        try {
          const matte = await cutoutVideo(clip), now = h.latest(), current = now?.clips.find(c => c.id === clip.id);
          if (!task.isCurrent() || !matte || now?.id !== before || current?.kind !== "video" || current.locked || current.mediaId !== clip.mediaId || current.trimIn !== clip.trimIn || current.duration !== clip.duration || (current.speed ?? 1) !== (clip.speed ?? 1)) return;
          h.commit(updateClip(now, clip.id, { videoMatte: matte })); toastSuccess(t("editor.bgRemove.done"));
        } catch (error) { if (!isBackgroundRemovalCancellation(error)) toastError(error instanceof Error ? error.message : t("editor.app.bgRemoveFailed")); }
        return;
      }
      const clipId = selected.id;
      const mediaId = await cutoutMedia(selected.mediaId);
      const now = h.latest();
      if (!task.isCurrent()) return;
      if (!mediaId || !now || !now.clips.some((c) => c.id === clipId)) {
        toastError(t("editor.app.bgRemoveFailed"));
        return;
      }
      h.commit(updateClip(now, clipId, { mediaId }));
      toastSuccess(t("editor.bgRemove.done"));
    } finally { task.release(); }
  };

  const transcribe = async (clip: MediaClip) => {
    if (!canvasRef.current || captionProgress) throw new Error("captions unavailable");
    setCaptionProgress({ stage: "transcribing", fraction: 0 });
    try { return await canvasRef.current.transcribe(clip, setCaptionProgress); }
    finally { setCaptionProgress(null); }
  };
  const processAudio = async (clip: MediaClip, mode: AudioToolMode): Promise<string | null> => {
    if (!canvasRef.current || audioController.current || clip.locked) return null;
    const controller = new AbortController(); audioController.current = controller; setAudioProgress(0); setPlaying(false);
    let temporary: string | null = null;
    try {
      const source = await getMedia(clip.mediaId);
      if (!source || controller.signal.aborted) return null;
      const result = await canvasRef.current.processAudio(clip, mode, controller.signal, setAudioProgress);
      temporary = result.uri;
      if (controller.signal.aborted) return null;
      const meta = await importClipFile({ uri: result.uri, kind: "audio", mimeType: "audio/wav", fileName: source.name.replace(/\.[^.]+$/, "") + "-" + mode + ".wav", duration: result.duration, provenance: source.provenance });
      return controller.signal.aborted ? null : meta.id;
    } finally {
      if (temporary) void FileSystem.deleteAsync(temporary, { idempotent: true }).catch(() => {});
      audioController.current = null; setAudioProgress(null);
    }
  };
  const detectShots = async (clip: MediaClip, signal?: AbortSignal, progress?: (fraction: number) => void) => {
    if (!canvasRef.current || clip.locked) throw new Error("video unavailable");
    const current = h.latest(); setPlaying(false);
    const result = await canvasRef.current.detectShots(clip, signal, progress);
    if (signal?.aborted || h.latest() !== current) throw new Error("design changed");
    return result;
  };
  const splitShots = (clip: MediaClip, times: number[]) => {
    const current = h.latest();
    if (!current || current.clips.find(c => c.id === clip.id) !== clip) return false;
    const result = applyTimelineOp(current, { op: "split_points", id: clip.id, times }, () => newId(10));
    if (!result) return false;
    h.commit({ ...current, clips: result.clips }); return true;
  };
  const detectBeats = async (clip: MediaClip) => {
    if (!canvasRef.current || audioController.current || clip.locked) throw new Error("beats unavailable");
    const current = h.latest();
    const controller = new AbortController(); audioController.current = controller; setAudioProgress(0); setPlaying(false);
    try {
      const result = await canvasRef.current.detectBeats(clip, controller.signal, setAudioProgress);
      if (controller.signal.aborted || h.latest() !== current) throw new Error("cancelled");
      return result;
    } finally { audioController.current = null; setAudioProgress(null); }
  };
  const runBeatTool = async (align: boolean) => {
    if (!selected || !project || (selected.kind !== "audio" && selected.kind !== "video") || selected.locked) return;
    const task = projectTask(project ? h.holdEdits(projectReviewSnapshotKey(project)) : null, () => editorMounted.current && h.latest()?.id === project!.id && h.latest()?.clips.find(c => c.id === selected!.id) === selected);
    if (!task) return;
    try {
      const clip = selected;
      try {
        const analysis = await detectBeats(clip), current = h.latest();
        if (!task.isCurrent() || !current || current.clips.find(c => c.id === clip.id) !== clip) return;
        const beats = clipBeatMap(clip, analysis), marked = { ...clip, beats };
        if (!beats.sourceTimes.length) { toastSuccess(t("editor.beats.none")); return; }
        const clips = current.clips.map(c => c.id === clip.id ? marked : c);
        const result = align ? alignBeatCuts(clips, current.tracks, clipBeatTimes(marked)) : { clips, changed: 0 };
        h.commit({ ...current, clips: result.clips });
        toastSuccess(t(align && !result.changed ? "editor.beats.unchanged" : "editor.audioTools.done"));
      } catch (error) { if (!(error instanceof Error && error.message === "cancelled")) toastError(t("editor.audioTools.failed")); }
    } finally { task.release(); }
  };
  const runAudioTool = async (mode: AudioToolMode) => {
    if (!selected || !project || (selected.kind !== "video" && selected.kind !== "audio")) return;
    const task = projectTask(project ? h.holdEdits(projectReviewSnapshotKey(project)) : null, () => editorMounted.current && h.latest()?.id === project!.id && h.latest()?.clips.find(c => c.id === selected!.id) === selected);
    if (!task) return;
    try {
      const clip = selected, projectId = project.id;
      try {
        const mediaId = await processAudio(clip, mode), current = h.latest();
        if (!task.isCurrent() || !mediaId || !current || current.id !== projectId || current.clips.find(c => c.id === clip.id) !== clip) return;
        const result = audioToolLayers(clip, mediaId, () => newId(10), current.tracks.find(track => track.id === clip.trackId));
        h.commit({ ...current, clips: [...current.clips.map(c => c.id === clip.id ? result.clip : c), ...(result.added ? [result.added] : [])], tracks: result.track ? [...current.tracks, result.track] : current.tracks });
        toastSuccess(t("editor.audioTools.done"));
      } catch (error) { if (!(error instanceof Error && error.message === "cancelled")) toastError(t("editor.audioTools.failed")); }
    } finally { task.release(); }
  };
  const [linkImportOpen, setLinkImportOpen] = useState(false);
  const [barsBusy, setBarsBusy] = useState<"" | "bars" | "reframe" | "retakes" | "speakers" | "reverse" | "behind">("");
  const [reversePercent, setReversePercent] = useState(0);
  const removeBars = async (clipId: string) => {
    const clip = h.latest()?.clips.find(c => c.id === clipId);
    if (!clip || clip.kind !== "video" || clip.locked || barsBusy) return;
    setBarsBusy("bars");
    try {
      const span = clip.duration * (clip.speed && clip.speed > 0 ? clip.speed : 1);
      const crop = await canvasRef.current?.detectBars(clip.mediaId, [0.2, 0.5, 0.8].map(f => clip.trimIn + span * f));
      if (!editorMounted.current) return;
      if (!crop) { toastSuccess(t("editor.clipFix.noBars")); return; }
      const latest = h.latest(); if (!latest) return;
      h.commit({ ...latest, clips: latest.clips.map(c => c.id === clipId ? { ...c, crop } as MediaClip : c) });
      toastSuccess(t("editor.clipFix.barsRemoved"));
    } catch { if (editorMounted.current) toastError(t("editor.clipFix.barsFailed")); }
    finally { if (editorMounted.current) setBarsBusy(""); }
  };
  // Plays the span the clip uses backwards, as a new video the clip then points at.
  const reverseSelected = async (clipId: string) => {
    const clip = h.latest()?.clips.find(c => c.id === clipId);
    if (!clip || clip.kind !== "video" || clip.locked || barsBusy || !canvasRef.current) return;
    const span = clipSourceSpan(clip);
    if (span.end - span.start > REVERSE_MAX_SECONDS + 0.01) { toastError(t("editor.reverse.tooLong", { seconds: REVERSE_MAX_SECONDS })); return; }
    setPlaying(false); setBarsBusy("reverse"); setReversePercent(0);
    let temporary: string | null = null;
    try {
      const source = await getMedia(clip.mediaId);
      const out = await canvasRef.current.reverseVideo({ mediaId: clip.mediaId, start: span.start, end: span.end, title: "reversed" }, f => setReversePercent(Math.round(f * 100)));
      temporary = out.uri;
      if (!editorMounted.current) return;
      const meta = await importClipFile({ uri: out.uri, kind: "video", mimeType: "video/mp4", fileName: `reversed-${Date.now()}.mp4`,
        width: source?.width, height: source?.height, duration: span.end - span.start, provenance: source?.provenance });
      const latest = h.latest(), now = latest?.clips.find(c => c.id === clipId);
      if (!latest || !editorMounted.current || now?.kind !== "video" || now.mediaId !== clip.mediaId || now.trimIn !== clip.trimIn) return;
      const next = reversedClip(latest, clipId, meta.id, span.end - span.start);
      if (!next) return;
      h.commit(next); toastSuccess(t("editor.reverse.done"));
    } catch (error) {
      if (editorMounted.current) toastError(error instanceof MediaTooLargeError ? t("editor.video.tooLarge") : t("editor.reverse.failed"));
    } finally {
      if (temporary) void FileSystem.deleteAsync(temporary, { idempotent: true }).catch(() => {});
      if (editorMounted.current) setBarsBusy("");
    }
  };
  // A cut-out copy of the person on a new top track, so text and captions sit between them and the background.
  const textBehindPerson = async (clipId: string) => {
    const latest = h.latest();
    if (!latest || barsBusy || cuttingRef.current || videoMatteController.current) return;
    const result = subjectLayer(latest, clipId, () => newId(10));
    if (!result) return;
    const copy = result.project.clips.find(c => c.id === result.id) as MediaClip;
    const trackId = copy.trackId;
    setBarsBusy("behind"); h.commit(result.project); select(result.id);
    const undo = () => {
      const now = h.latest(); if (!now) return;
      const clips = now.clips.filter(c => c.id !== result.id);
      h.commit({ ...now, clips, tracks: clips.some(c => c.trackId === trackId) ? now.tracks : now.tracks.filter(tr => tr.id !== trackId) });
    };
    try {
      const matte = await cutoutVideo(copy);
      if (!editorMounted.current) return;
      const now = h.latest(), current = now?.clips.find(c => c.id === copy.id);
      if (!matte || !now || current?.kind !== "video") { if (!matte) { undo(); toastError(t("editor.behind.failed")); } return; }
      h.commit(updateClip(now, copy.id, { videoMatte: matte })); toastSuccess(t("editor.behind.done"));
    } catch (error) {
      if (!editorMounted.current) return;
      undo();
      if (!isBackgroundRemovalCancellation(error)) toastError(t("editor.behind.failed"));
    } finally { if (editorMounted.current) setBarsBusy(""); }
  };
  const autoReframe = async (clipId: string) => {
    const current = h.latest(), clip = current?.clips.find(c => c.id === clipId);
    if (!current || !clip || clip.kind !== "video" || clip.locked || barsBusy) return;
    const meta = await getMedia(clip.mediaId);
    const crop = clip.crop ?? { left: 0, top: 0, right: 0, bottom: 0 };
    const aspect = meta?.width && meta.height ? (meta.width * (1 - crop.left - crop.right)) / (meta.height * (1 - crop.top - crop.bottom)) : 0;
    const overflow = aspect / (current.settings.width / current.settings.height);
    if (!(overflow > 1.05)) { toastError(t("editor.clipFix.reframeHint")); return; }
    setBarsBusy("reframe"); setPlaying(false);
    try {
      const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
      const count = Math.min(60, Math.max(4, Math.ceil(clip.duration / 0.5)));
      const times = Array.from({ length: count }, (_, i) => clip.duration * (i + 0.5) / count);
      const centres = await canvasRef.current!.subjectCentres(clip.mediaId, times.map(time => clip.trimIn + time * speed));
      if (!editorMounted.current) return;
      const keys = reframeKeys(times.map((time, i) => ({ t: time, centre: centres[i] ?? 0.5 })), overflow);
      const latest = h.latest(); if (!latest || !keys.length) return;
      h.commit({ ...latest, clips: latest.clips.map(c => c.id === clipId && c.kind === "video" ? {
        ...c, fit: "cover" as const, transform: { y: 0.5, scale: 1, rotation: 0, ...c.transform, x: keys[0].v },
        keyframes: { ...c.keyframes, x: keys.length > 1 ? keys : undefined },
      } : c) });
      toastSuccess(t("editor.clipFix.reframed"));
    } catch { if (editorMounted.current) toastError(t("editor.clipFix.reframeFailed")); }
    finally { if (editorMounted.current) setBarsBusy(""); }
  };
  const cutRetakes = async (clipId: string) => {
    const current = h.latest(), clip = current?.clips.find(c => c.id === clipId);
    if (!current || !clip || clip.kind !== "video" || clip.locked || barsBusy) return;
    setBarsBusy("retakes"); setPlaying(false);
    try {
      const captioned = highlightCaptionWords(current, clip);
      const words = captioned.length ? captioned : await transcribe(clip);
      if (!editorMounted.current) return;
      const cuts = findRetakes(highlightSentences(clip, words));
      if (!cuts.length) { toastSuccess(t("editor.clipFix.noRetakes")); return; }
      const latest = h.latest(); if (!latest) return;
      const next = removeRetakes(latest, clipId, cuts, () => newId(10));
      if (next) { h.commit(next); toastSuccess(t("editor.clipFix.retakesRemoved", { count: cuts.length })); }
      else toastError(t("editor.clipFix.retakesFailed"));
    } catch { if (editorMounted.current) toastError(t("editor.clipFix.retakesFailed")); }
    finally { if (editorMounted.current) setBarsBusy(""); }
  };

  const findSpeakers = async (clipId: string) => {
    const current = h.latest(), clip = current?.clips.find(c => c.id === clipId);
    if (!current || !clip || clip.kind !== "video" || clip.locked || barsBusy) return;
    const meta = await getMedia(clip.mediaId);
    if (!meta) return;
    setBarsBusy("speakers"); setPlaying(false);
    try {
      const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
      const segments = await detectSpeakers({ uri: mediaFileUri(meta), name: meta.name, mimeType: meta.mimeType }, user?.walletAddress || user?.address);
      if (!editorMounted.current) return;
      const turns = speakerTurns(segmentsFromTrim(segments, clip.trimIn), clip.duration, speed);
      const summary = summariseSpeakers(turns);
      if (summary.length < 2) { toastSuccess(t("editor.speakers.onlyOne")); return; }
      const name = (i: number) => t("editor.speakers.name", { number: i + 1 });
      const keep = (speaker: string, label: string) => {
        const latest = h.latest(); if (!latest) return;
        const next = removeRetakes(latest, clipId, otherSpeakerRanges(turns, speaker), () => newId(10));
        if (next) { h.commit(next); toastSuccess(t("editor.speakers.kept", { name: label })); } else toastError(t("editor.speakers.editFailed"));
      };
      const cut = () => {
        const latest = h.latest(), target = latest?.clips.find(c => c.id === clipId);
        if (!latest || !target) return;
        const points = speakerChangePoints(turns, target.duration).filter((at, i, all) => i === 0 || at - all[i - 1] >= 0.25).slice(0, 99);
        const result = points.length ? applyTimelineOp(latest, { op: "split_points", id: clipId, times: points }, () => newId(10)) : null;
        if (result) { h.commit({ ...latest, clips: result.clips, tracks: result.tracks }); toastSuccess(t("editor.speakers.split", { count: points.length + 1 })); }
        else toastError(t("editor.speakers.editFailed"));
      };
      // Android shows three buttons at most: the two biggest speakers and the cut.
      const options = summary.slice(0, 2).map((s, i) => ({ text: `${t("editor.speakers.keepOnly")} ${name(i)} · ${Math.round(s.share * 100)}%`, onPress: () => keep(s.speaker, name(i)) }));
      Alert.alert(t("editor.speakers.find"), summary.map((s, i) => `${name(i)} · ${Math.round(s.share * 100)}% · ${s.firstLine}`).join("\n"),
        [...options, { text: t("editor.speakers.splitAction"), onPress: cut }], { cancelable: true });
    } catch (error) {
      if (editorMounted.current) toastError(error instanceof Error && error.message ? error.message : t("editor.speakers.failed"));
    } finally { if (editorMounted.current) setBarsBusy(""); }
  };

  const addCaptions = async (style: CaptionStyle = "classic") => {
    if (!selected || (selected.kind !== "video" && selected.kind !== "audio") || selected.locked) return;
    const task = projectTask(project ? h.holdEdits(projectReviewSnapshotKey(project)) : null, () => editorMounted.current && h.latest()?.id === project!.id && h.latest()?.clips.find(c => c.id === selected!.id) === selected);
    if (!task) return;
    try {
      const clip = selected;
      try {
        const result = captionLayers(clip, await transcribe(clip), () => newId(10), style);
        const current = h.latest();
        if (!task.isCurrent() || !current || current.clips.find(c => c.id === clip.id) !== clip) return;
        if (!result.clips.length) { toastSuccess(t("editor.captions.noSpeech")); return; }
        h.commit({ ...current, tracks: [...current.tracks, result.track], clips: [...current.clips, ...result.clips] });
        toastSuccess(t("editor.captions.done", { count: result.clips.length }));
      } catch { toastError(t("editor.captions.failed")); }
    } finally { task.release(); }
  };

  const createAssembly = async (original: ProjectSnapshot, plan: AssemblyPlan, signal: AbortSignal, library: AssemblyAsset[]) => {
    return createAssemblyEdit(original, plan, `${original.title} · ${t("editor.video.video")}`, {
      current: h.latest, commit: (source, copy) => {
        h.fork(source, copy); setSelectedId(null); setPlaying(false); setTime(0); setTimelineOpen(true);
      },
    }, signal, library);
  };
  const closeAssembly = () => { assemblyPreparation.current?.abort(); assemblyPreparation.current = null; setChatBusy(false); setLibraryPreview(null); highlightPreviewEnd.current = null; setPlaying(false); assembly.reset(); };
  const createHighlights = async (original: ProjectSnapshot, clipId: string, ranges: HighlightRange[], title: string, signal?: AbortSignal) => {
    const matches = () => { const now = h.latest(); return !signal?.aborted && !!now && sameHighlightSource(original, now); };
    if (!matches()) return false;
    const next = highlightProject(original, clipId, ranges, { id: newId(10), title }, () => newId(10));
    await saveProject(original); if (!matches()) return false;
    await saveProject(next); if (!matches()) return false;
    h.commit(next); setSelectedId(null); setPlaying(false); setTime(0); setTimelineOpen(true);
    return true;
  };
  const recordHighlights = (result: HighlightChatResult) => {
    if (result.status === "cancelled") return;
    const errors = { selectVideo: "editor.highlights.chatSelectVideo", changed: "editor.highlights.changed", limit: "editor.highlights.chatLimit", captionsMissing: "editor.highlights.chatCaptionsMissing", failed: "editor.highlights.reviewFailed" };
    const content = result.status === "error" ? t(errors[result.error]) : result.status === "created" ? t("editor.highlights.created") : result.status === "reviewed" ? t("editor.highlights.reviewResult", result) : result.count ? t("editor.highlights.chatFound", result) : t(highlightChat.state.visual ? "follow.noResults" : "editor.highlights.none");
    setChat(old => [...old, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, role: "assistant", content, error: result.status === "error" }]);
  };
  const closeHighlightChat = () => { highlightPreviewEnd.current = null; setPlaying(false); highlightChat.reset(); };
  const agentAbort = useRef<AbortController | null>(null);
  const [chatQueue, setChatQueue] = useState<string[]>([]);
  const stopAgent = () => {
    agentAbort.current?.abort(); agentAbort.current = null;
    if (highlightChat.state.busy) closeHighlightChat();
    if (assembly.state.busy || assemblyPreparation.current) closeAssembly();
    setChat(old => [...old, { id: `${Date.now()}-stopped`, role: "assistant", content: t("editor.agent.stopped") }]);
  };
  const restoreCheckpoint = (entry: ChatEntry) => {
    const current = h.latest();
    if (!entry.checkpoint || !current || entry.checkpoint.id !== current.id) return;
    h.commit({ ...entry.checkpoint, title: current.title });
    setChat(old => [...old, { id: `${Date.now()}-restored`, role: "assistant", content: t("editor.agent.restored") }]);
  };
  const rewriteChatPrompt = async (text: string) => {
    try { return await rewritePrompt(text); }
    catch (error) { setChat(old => [...old, { id: `${Date.now()}-rewrite`, role: "assistant", content: t("editor.agent.rewriteFailed"), error: true }]); throw error; }
  };
  const sendToAgent = async (text: string, useVisual = false): Promise<boolean> => {
    if (!project || chatBusy || assemblyPreparation.current || openingGenerator || highlightChat.state.busy || assembly.state.busy) return false;
    const command = h.beginCommand(projectReviewSnapshotKey(project));
    if (!command) return false;
    let applying = false;
    const task = { isCurrent: () => command.isCurrent() && editorMounted.current && (applying || h.latest() === project), release: command.release };
    try {
      const entryId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const history: AgentMessage[] = [...chat.filter((e) => !e.error).map(({ role, content }) => ({ role, content })), { role: "user", content: text }];
      setChat((c) => [...c, { id: entryId(), role: "user", content: text, checkpoint: project }]);
      const draftRequest = assemblyRequest(text);
      if (draftRequest || assembly.state.sourceId) {
        highlightPreviewEnd.current = null; setPlaying(false);
        if (draftRequest) {
          highlightChat.reset(); assembly.reset(); setLibraryPreview(null);
          const controller = new AbortController(); assemblyPreparation.current = controller; setChatBusy(true);
          try {
            const media = await listMedia();
            if (!task.isCurrent() || controller.signal.aborted || !editorMounted.current || assemblyPreparation.current !== controller) return false;
            const now = h.latest();
            if (!now || !sameHighlightSource(project, now)) { setChat(old => [...old, { id: entryId(), role: "assistant", content: t("editor.agent.failed"), error: true }]); return false; }
            setAssemblyNames(Object.fromEntries(media.map(item => [item.id, item.name])));
            assembly.start(draftRequest, selectedId ? [selectedId] : [], media);
          } catch { if (!controller.signal.aborted && editorMounted.current) setChat(old => [...old, { id: entryId(), role: "assistant", content: t("editor.agent.failed"), error: true }]); return false; }
          finally { if (assemblyPreparation.current === controller) { assemblyPreparation.current = null; setChatBusy(false); } }
        }
        const reviewed = draftRequest || assembly.review(text);
        setChat(old => [...old, { id: entryId(), role: "assistant", content: t(reviewed ? "easyTrade.reviewTitle" : "editor.agent.nothingToDo") }]);
        return !!reviewed;
      }
      const request = highlightChatRequest(text);
      if (request || highlightChat.reviewing) {
        highlightPreviewEnd.current = null; setPlaying(false);
        const result = request ? await highlightChat.start({ ...request, useVisual, visualScope: highlightVisualScope(project, selectedId ? [selectedId] : []), focus: request.focus || (useVisual ? text.slice(0, 240) : "") }, selectedId ? [selectedId] : []) : await highlightChat.review(text);
        recordHighlights(result);
        return result.status !== "error" && result.status !== "cancelled";
      }
      setChatBusy(true);
      const controller = new AbortController();
      agentAbort.current = controller;
      try {
        const media = (await listMedia()).filter(m => !m.name.startsWith(VIDEO_MATTE_ASSET_PREFIX));
        if (!task.isCurrent() || controller.signal.aborted) return false;
        const { reply, ops } = await askAgent(history, describeScene(project, selectedId, hasBrand(brand) ? brand : null, canvasTime, media), controller.signal);
        if (controller.signal.aborted) return false;
        if (!task.isCurrent()) return false;
        applying = true;
        const { project: next, report } = await applyOps(project, ops, {
          importStock: importStockAsset,
          media,
          brand,
          applyBrand: (p) => applyBrand(p, brand),
          templateOps: (id, aspect) => templateOps(id, t, aspect),
          removeBackground: cutoutMedia,
          removeVideoBackground: cutoutVideo,
          transcribe,
          processAudio,
          detectBeats,
          detectShots,
          time: canvasTime,
        });
        await command.ready();
        if (!task.isCurrent()) return false;
        if (report.applied > 0 && !command.commit(project, next)) throw new Error("design changed during request");
        if (report.selectedId && h.latest()?.clips.some(clip => clip.id === report.selectedId)) setSelectedId(report.selectedId);
        if (report.cursorTime !== undefined) { setTime(report.cursorTime); setPlaying(false); }
        let content = reply || (ops.length ? t("editor.agent.done") : t("editor.agent.nothingToDo"));
        if (!ops.length) content = t("editor.agent.nothingToDo");
        if (report.generate && !report.applied && !reply) content = t("editor.agent.openGenerator");
        if (report.failed) content = `${report.applied ? t("editor.agent.done") + " " : ""}${t("editor.agent.failed")}`;
        if (report.missingStock.length) content += ` ${t("editor.agent.noStock", { query: report.missingStock.join(", ") })}`;
        if (report.unsupported.length) content += ` ${t("editor.app.agentWebOnly")}`;
        setChat((c) => [...c, { id: entryId(), role: "assistant", content, applied: report.applied, generate: report.generate }]);
        return !report.failed;
      } catch (e) {
        if (controller.signal.aborted) return false;
        const code = e instanceof Error ? e.message : "";
        setChat((c) => [...c, { id: entryId(), role: "assistant", error: true, content: code === "rate_limited" ? t("editor.agent.rateLimited") : t("editor.agent.failed") }]);
        return false;
      } finally {
        if (agentAbort.current === controller) agentAbort.current = null;
        setChatBusy(false);
      }
    } finally { task.release(); }
  };

  // Started from the Video button: go straight to the video picker.
  const pickedOnce = useRef(false);
  useEffect(() => {
    if (!pickVideo || pickedOnce.current || !project) return;
    pickedOnce.current = true;
    setTimelineOpen(true);
    void addVideos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickVideo, project]);

  const addGenerated = (media: Awaited<ReturnType<typeof importGeneratedMedia>>) => {
    const current = h.latest();
    if (!current) return;
    const next = media.kind === 'image' ? addImage(current, media.id) : addClip(current, { ...media, kind: media.kind, duration: media.duration ?? 5 }, canvasTime);
    h.commit(next.project);
    if (media.kind !== 'image') setTimelineOpen(true);
    select(next.clipId);
  };

  // Started from a creator library card: bring that file onto the timeline.
  const importedOnce = useRef(false);
  const importAbort = useRef(new AbortController());
  useEffect(() => () => importAbort.current.abort(), []);
  useEffect(() => {
    if (!importMedia || importedOnce.current || !project) return;
    importedOnce.current = true;
    const { signal } = importAbort.current;
    if (importMedia.layerSet && importMedia.layerChoices) {
      const owner = user?.walletAddress || user?.address;
      const targetId = project.id;
      if (!owner || importMedia.owner !== owner) return;
      const set = importMedia.layerSet, choices = importMedia.layerChoices;
      void importImageLayers(set, choices, signal).then(media => {
        const target = h.latest();
        if (!signal.aborted && target?.id === targetId) h.commit(insertImageLayers(target, media, set, choices));
      }).catch(() => { if (!signal.aborted) toastError(t('common.somethingWentWrong')); });
      return;
    }
    importGeneratedMedia(importMedia, signal)
      .then(media => { if (!signal.aborted) addGenerated(media); })
      .catch(() => { if (!signal.aborted) toastError(t('common.somethingWentWrong')); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importMedia, project]);

  const onToolPress = (id: ToolButton["id"]) => {
    if (!project) return;
    if (id === "ai") { setChatOpen(true); return; }
    if (id === "photo") { void addPhoto(); return; }
    if (id === "replacePhoto" && selectedId) { void addPhoto(selectedId); return; }
    if (id === "replaceVideo" && selectedId) { void addVideos(selectedId); return; }
    if (id === "replaceMedia" && selectedId) {
      Alert.alert(t("editor.media.replace", { defaultValue: "Replace selected layer" }), undefined, [
        { text: t("editor.media.photo", { defaultValue: "Photo" }), onPress: () => { void addPhoto(selectedId); } },
        { text: t("editor.media.video", { defaultValue: "Video" }), onPress: () => { void addVideos(selectedId); } },
        { text: t("common.cancel", { defaultValue: "Cancel" }), style: "cancel" },
      ]);
      return;
    }
    if (id === "video") { void addVideos(); return; }
    if (id === "importLink") { setPlaying(false); setLinkImportOpen(true); return; }
    if (id === "music") { void addMusic(); return; }
    if (id === "split") { splitSelected(); return; }
    if (id === "text") { addTextLayer(); return; }
    if (id === "removeBg") { void removeBackground(); return; }
    if (id === "detachAudio" && selectedId) {
      const latest = h.latest(); if (!latest) return;
      const result = detachAudio(latest, selectedId, () => newId(10));
      if (result) { setPlaying(false); h.commit(result.project); select(result.id); toastSuccess(t("editor.clipFix.detached")); }
      else toastError(t("editor.clipFix.detachFailed"));
      return;
    }
    if (id === "removeBars" && selectedId) { void removeBars(selectedId); return; }
    if (id === "reframe" && selectedId) { void autoReframe(selectedId); return; }
    if (id === "retakes" && selectedId) { void cutRetakes(selectedId); return; }
    if (id === "speakers" && selectedId) { void findSpeakers(selectedId); return; }
    if (id === "reverse" && selectedId) { void reverseSelected(selectedId); return; }
    if (id === "behind" && selectedId) { void textBehindPerson(selectedId); return; }
    if (id === "edit" && selectedId) { drafts.openText(selectedId); return; }
    if (id === "duplicate" && selectedId) {
      const kind = getClip(project, selectedId)?.kind;
      try {
        if (!getClip(project, selectedId)?.groupId && (kind === "video" || kind === "audio")) {
          const result = duplicateInTime(project, selectedId); if (result) { h.commit(result.project); select(result.clipId); }
        } else {
          const latest = h.latest(); if (!latest || latest.id !== project.id) return;
          const result = duplicateDesignPageSelection(latest, [selectedId], canvasTime, () => newId(10));
          if (result) { setPlaying(false); h.commit(result.project); select(result.ids[0] ?? null); }
        }
      } catch (error) { Alert.alert(t("editor.menu.duplicate"), error instanceof Error ? error.message : String(error)); }
      return;
    }
    if (id === "delete" && selectedId) {
      h.commit(!getClip(project, selectedId)?.groupId && getClip(project, selectedId)?.kind === "video" ? deleteAndClose(project, selectedId) : removeClip(project, selectedId));
      select(null);
      return;
    }
    if (id !== "draw") setPen(null);
    setTool((cur) => (cur === id ? null : (id as Tool)));
  };

  const selectionTools: ToolButton[] = useMemo(() => {
    if (!selected) {
      return [
        { id: "ai", icon: "Sparkles", label: t("editor.rail.agent") },
        { id: "video", icon: "Film", label: t("editor.video.video") },
        { id: "photo", icon: "ImagePlus", label: t("editor.app.photo") },
        { id: "text", icon: "Type", label: t("editor.menu.addText") },
        { id: "music", icon: "Music", label: t("editor.video.sound") },
        { id: "importLink", icon: "Link", label: t("editor.linkImport.open") },
        { id: "stock", icon: "Search", label: t("common.search") },
        { id: "record", icon: "Mic", label: t("comments.recordVoice") },
        { id: "shapes", icon: "Shapes", label: t("editor.rail.elements") },
        { id: "draw", icon: "PenLine", label: t("editor.draw.heading") },
        { id: "layers", icon: "Layers", label: t("editor.rail.layers") },
        { id: "brand", icon: "Stamp", label: t("editor.brand.heading") },
        { id: "page", icon: "RectangleVertical", label: t("editor.app.pageSize") },
        { id: "scenes", icon: "Layers", label: t("editor.pages.label") },
        { id: "background", icon: "PaintBucket", label: t("editor.app.background") },
      ];
    }
    // In a video every layer can be cut at the playhead and animated.
    const timed: ToolButton[] = showTimeline
      ? [
          { id: "split", icon: "Scissors", label: t("editor.video.split") },
          { id: "animate", icon: "Wand", label: t("editor.video.animate") },
          { id: "motion", icon: "Timer", label: t("editor.motion.title") },
        ]
      : [];
    if (selected.kind === "audio") {
      return [
        { id: "captions", icon: "Type", label: captionProgress ? t(captionProgress.stage === "download" ? "editor.captions.downloading" : "editor.captions.working", { percent: Math.round(captionProgress.fraction * 100) }) : t("editor.captions.action") },
        { id: "split", icon: "Scissors", label: t("editor.video.split") },
        { id: "sound", icon: "Volume2", label: t("editor.video.volumeTool") },
        { id: "speed", icon: "Gauge", label: t("editor.video.speed") },
        { id: "duplicate", icon: "Copy", label: t("editor.menu.duplicate") },
        { id: "delete", icon: "Trash2", label: t("editor.menu.delete") },
      ];
    }
    if (selected.kind === "video") {
      return [
        { id: "replaceMedia", icon: "Image", label: t("editor.media.replace", { defaultValue: "Replace selected layer" }) },
        { id: "removeBg", icon: "Eraser", label: t(selected.videoMatte ? "editor.videoMatte.restore" : "editor.bgRemove.action") },
        { id: "shots", icon: "Clapperboard", label: t("editor.shots.detect") },
        { id: "highlights", icon: "Star", label: t("editor.highlights.title") },
        { id: "captions", icon: "Type", label: captionProgress ? t(captionProgress.stage === "download" ? "editor.captions.downloading" : "editor.captions.working", { percent: Math.round(captionProgress.fraction * 100) }) : t("editor.captions.action") },
        { id: "split", icon: "Scissors", label: t("editor.video.split") },
        { id: "speed", icon: "Gauge", label: t("editor.video.speed") },
        { id: "sound", icon: "Volume2", label: t("editor.video.volumeTool") },
        { id: "detachAudio", icon: "Music", label: t("editor.clipFix.detach") },
        { id: "removeBars", icon: "Crop", label: barsBusy === "bars" ? t("editor.clipFix.scanning") : t("editor.clipFix.removeBars") },
        { id: "reframe", icon: "Expand", label: barsBusy === "reframe" ? t("editor.clipFix.scanning") : t("editor.clipFix.reframe") },
        { id: "retakes", icon: "Repeat", label: barsBusy === "retakes" ? t("editor.clipFix.listening") : t("editor.clipFix.retakes") },
        { id: "speakers", icon: "Users", label: barsBusy === "speakers" ? t("editor.clipFix.listening") : t("editor.speakers.find") },
        { id: "reverse", icon: "Undo2", label: barsBusy === "reverse" ? t("editor.reverse.working", { percent: reversePercent }) : t("editor.reverse.action") },
        { id: "behind", icon: "Layers", label: barsBusy === "behind" ? t("editor.behind.working") : t("editor.behind.action") },
        ...(project && findAdjacentNext(project, selected.id) ? [{ id: "transition" as const, icon: "ArrowLeftRight" as IconName, label: t("editor.video.transition") }] : []),
        { id: "filters", icon: "Palette", label: t("editor.app.filters") },
        { id: "adjust", icon: "SlidersHorizontal", label: t("editor.app.adjust") },
        { id: "crop", icon: "Crop", label: t("editor.layer.crop") },
        { id: "fit", icon: "Expand", label: t("editor.app.fit") },
        { id: "animate", icon: "Wand", label: t("editor.video.animate") },
        // Keyframes need the playhead, so Motion shows with the timeline.
        ...(showTimeline ? [{ id: "motion" as const, icon: "Timer" as IconName, label: t("editor.motion.title") }] : []),
        { id: "position", icon: "Move", label: t("editor.app.position") },
        { id: "opacity", icon: "Blend", label: t("editor.app.opacityTool") },
        { id: "duplicate", icon: "Copy", label: t("editor.menu.duplicate") },
        { id: "delete", icon: "Trash2", label: t("editor.menu.delete") },
      ];
    }
    const common: ToolButton[] = [
      ...timed,
      { id: "shadow", icon: "Sun", label: t("editor.layer.shadow") },
      { id: "opacity", icon: "Blend", label: t("editor.app.opacityTool") },
      { id: "position", icon: "Move", label: t("editor.app.position") },
      { id: "arrange", icon: "Layers", label: t("editor.app.arrange") },
      { id: "blend", icon: "Blend", label: t("editor.layer.blend") },
      { id: "duplicate", icon: "Copy", label: t("editor.menu.duplicate") },
      { id: "delete", icon: "Trash2", label: t("editor.menu.delete") },
    ];
    if (selected.kind === "shape") {
      return [
        ...(selected.photoFrame ? [{ id: "replaceMedia" as const, icon: "Image" as IconName, label: t("editor.media.replace", { defaultValue: "Replace selected layer" }) }] : []),
        { id: "shapeStyle", icon: "Palette", label: t("editor.shape.style") },
        ...common,
      ];
    }
    if (selected.kind === "text") {
      return [
        { id: "edit", icon: "Pencil", label: t("editor.menu.editText") },
        { id: "font", icon: "Type", label: t("editor.app.font") },
        { id: "colour", icon: "Palette", label: t("editor.layer.colour") },
        { id: "style", icon: "Bold", label: t("editor.layer.textStyle") },
        { id: "label", icon: "RectangleHorizontal", label: t("editor.app.label") },
        { id: "outline", icon: "PenLine", label: t("editor.app.outline") },
        ...common,
      ];
    }
    return [
      { id: "replaceMedia", icon: "Image", label: t("editor.media.replace", { defaultValue: "Replace selected layer" }) },
      { id: "removeBg", icon: "Eraser", label: t("editor.bgRemove.action") },
      { id: "filters", icon: "Palette", label: t("editor.app.filters") },
      { id: "adjust", icon: "SlidersHorizontal", label: t("editor.app.adjust") },
      { id: "crop", icon: "Crop", label: t("editor.layer.crop") },
      { id: "corners", icon: "SquareRoundCorner", label: t("editor.app.corners") },
      { id: "fit", icon: "Expand", label: t("editor.app.fit") },
      ...common,
    ];
  }, [selected, t, showTimeline, project, captionProgress, _copy]);

  const tools: ToolButton[] = [
    { id: "subtitles", icon: "Type", label: t("editor.captions.textPanel", { defaultValue: "Edit captions" }) },
    ...selectionTools,
  ];

  const panelProps = {
    live: (p: Patch) => patchSelected(p, "live"),
    commit: (p: Patch) => patchSelected(p, "commit"),
    settle: h.settle,
  };

  const renderPanel = () => {
    if (!project || !tool) return null;
    if (tool === "subtitles") return <SubtitleFilesPanel key={project.id} project={project} onAdd={(result) => {
      const current = h.latest();
      if (!current || current.id !== project.id) return;
      h.commit({ ...current, tracks: [...current.tracks, result.track], clips: [...current.clips, ...result.clips] });
    }} onTextApply={plan => {
      const current = h.latest();
      if (!current || current.id !== project.id || h.isEditing()) return false;
      const next = applyCaptionText(current, plan);
      if (next !== current) h.commit(next);
      return true;
    }} onCaptionSeek={clip => {
      if (h.latest()?.id !== project.id) return;
      setPlaying(false); setTime(clip.start); setSelectedId(clip.id);
    }} current={h.latest} subscribe={h.subscribe} onStart={() => {
      if (h.isEditing()) return null;
      setPlaying(false);
      const current = h.latest();
      return current?.id === project.id ? h.holdEdits(projectReviewSnapshotKey(current)) : null;
    }} onApply={(plan, updates) => {
      const current = h.latest();
      if (!current || current.id !== project.id) return false;
      const next = applyCaptionTranslation(current, plan, updates);
      if (next !== current) h.commit(next);
      return true;
    }} />;
    if (tool === "record") return <RecordingPanel key={project.id} scope={h.scopeVersion()} recordingScope={`${recoveryScope}|${project.id}`} subscribe={h.subscribe} at={canvasTime} onStart={() => {
      setPlaying(false);
      const current = h.latest();
      return current ? h.holdEdits(projectReviewSnapshotKey(current)) : null;
    }} onAdd={(media, start) => {
      const current = h.latest();
      if (!current || current.id !== project.id) return;
      const trackId = newId(8), clipId = newId(10);
      h.commit({ ...current,
        tracks: [...current.tracks, { id: trackId, kind: media.kind === "audio" ? "audio" : "video", name: media.name, muted: false, hidden: false }],
        clips: [...current.clips, { id: clipId, kind: media.kind === "audio" ? "audio" : "video", trackId, start, duration: media.duration ?? 5, trimIn: 0, mediaId: media.id, sourceDuration: media.duration }],
      });
      setTimelineOpen(true); select(clipId);
    }} />;
    if (tool === "stock") return <StockPanel at={canvasTime} scope={h.scopeVersion()} subscribe={h.subscribe} onStart={() => { setPlaying(false); return h.holdEdits(); }} onAdd={(media, start) => {
      const current = h.latest();
      if (!current) return;
      const next = media.kind === "image" ? addImage(current, media.id) : addClip(current, { ...media, kind: media.kind, duration: media.duration ?? 5 }, start);
      h.commit(media.kind === "image" ? atPlayhead(next.project, next.clipId, start) : next.project);
      select(next.clipId);
    }} />;
    if (tool === "scenes") {
      const pages = getPages(project.settings, project.clips);
      return <ScenesPanel details={project.settings.pageDetails} pages={pages} current={pageAt(pages, canvasTime).index}
        onDuration={(index, duration) => {
          const current = h.latest();
          if (!current || current.id !== project.id) return;
          const page = setPageDuration(current.settings, current.clips, index, duration, () => newId(10));
          if (!page) return;
          h.commit({ ...current, settings: page.settings, clips: page.clips });
          setTime(page.start); setPlaying(false); setSelectedId(null);
        }}
        onMove={(from, to) => {
          const current = h.latest();
          if (!current || current.id !== project.id) return;
          const page = reorderPage(current.settings, current.clips, from, to, () => newId(10));
          if (!page) return;
          h.commit({ ...current, settings: page.settings, clips: page.clips });
          setTime(page.start); setPlaying(false); setSelectedId(null);
        }}
        onPick={start => { setPlaying(false); setTime(start); setSelectedId(null); }}
        onAdd={duplicate => {
          const page = appendPage(project.settings, project.clips, canvasTime, duplicate, () => newId(10));
          h.commit({ ...project, settings: page.settings, clips: page.clips });
          setTime(page.start); setPlaying(false); setSelectedId(null);
        }}
        onDelete={index => {
          const page = removePage(project.settings, project.clips, index, () => newId(10));
          if (!page) { toastError(t("common.somethingWentWrong")); return; }
          h.commit({ ...project, settings: page.settings, clips: page.clips });
          setTime(page.start); setPlaying(false); setSelectedId(null);
        }} />;
    }
    if (tool === "page") return <AspectPanel value={project.settings.aspectPreset} onPick={(a: Exclude<AspectPreset, "custom">) => h.commit(setAspect(project, a))} />;
    if (tool === "background") return <Swatches label={t("editor.app.background")} value={project.settings.background} onPick={(c) => h.commit(setBackground(project, c))} />;
    if (tool === "shapes") {
      return (
        <ShapesPanel
          onAdd={(preset) => {
            const { project: next, clipId } = addShape(project, preset.shape, elementPresetPatch(preset, project.settings.width, project.settings.height));
            h.commit(atPlayhead(next, clipId));
            select(clipId);
          }}
        />
      );
    }
    if (tool === "draw") return <DrawPanel pen={pen} lastPen={lastPen} onChange={value => { setPlaying(false); setPen(value); if (value) setLastPen({ ...value, dash: value.dash ? [...value.dash] : undefined }); }} />;
    if (tool === "brand") {
      const designColors = project.clips.flatMap((c) => (c.kind === "text" ? [c.color] : c.kind === "shape" && c.fill ? [c.fill] : []));
      return (
        <BrandPanel
          kit={brand}
          onSaveStyles={() => { const latest = h.latest(); if (latest?.id === project.id) { h.commit({ ...latest, settings: { ...latest.settings, brandStyles: normaliseBrandStyles(brand) } }); toastSuccess(t("editor.brand.stylesSaved", { defaultValue: "Brand styles saved with this design" })); } }}
          onLoadStyles={project.settings.brandStyles ? () => updateBrand({ ...brand, ...normaliseBrandStyles(project.settings.brandStyles!) }) : undefined}

          designColors={[project.settings.background, ...designColors]}
          palette={SWATCHES}
          fonts={EDITOR_FONTS.map((f) => ({ family: f.family, css: fontCssOf(f) }))}
          canUseSelectedAsLogo={selected?.kind === "image"}
          onChange={updateBrand}
          onUseSelectedAsLogo={() => {
            if (selected?.kind === "image") updateBrand({ ...brand, logoMediaId: selected.mediaId });
            else toastError(t("editor.app.brandLogoHint"));
          }}
          onApply={() => {
            if (!hasBrand(brand)) return;
            h.commit(applyBrand(project, brand));
            toastSuccess(t("editor.brand.applied", { count: project.clips.length }));
          }}
          onUseDehubBrand={async () => {
            let logoMediaId: string | null = dehubLogoId.current;
            if (!logoMediaId) {
              try {
                logoMediaId = (await importGeneratedMedia({ url: DEHUB_LOGO_URL, kind: "image", name: "dehub-wordmark-white" })).id;
                dehubLogoId.current = logoMediaId;
              } catch { logoMediaId = null; /* offline: colours and fonts still apply */ }
            }
            const latest = h.latest();
            if (!latest) return;
            const kit: BrandKit = { colors: DEHUB_BRAND_COLORS, headingFont: DEHUB_BRAND_FONTS.heading, bodyFont: DEHUB_BRAND_FONTS.body, logoMediaId };
            updateBrand(kit);
            let next = applyBrand(latest, kit);
            if (logoMediaId) {
              const added = addImage(next, logoMediaId);
              next = updateClip(added.project, added.clipId, { transform: { x: 0.88, y: 0.1, scale: 0.16, rotation: 0 } });
            }
            h.commit(next);
            toastSuccess(t("editor.brand.dehubApplied", { count: latest.clips.length, defaultValue: "Riftn brand applied to {{count}} layers." }));
          }}
          onAddLogo={() => {
            if (!brand.logoMediaId) return;
            const { project: next, clipId } = addImage(project, brand.logoMediaId);
            h.commit(updateClip(next, clipId, { transform: { x: 0.88, y: 0.1, scale: 0.16, rotation: 0 } }));
          }}
        />
      );
    }
    if (tool === "layers") {
      return (
        <LayersPanel
          onRename={(id, value) => { const latest = h.latest(); if (latest?.id === project.id) { const next = renameDesignLayer(latest, id, value); if (next !== latest) h.commit(next); } }}
          layers={layerList(project)}
          selectedId={selectedId}
          onSelect={(id) => { setSelectedId(id); }}
          onToggle={(id, field) => {
            const c = project.clips.find((x) => x.id === id);
            if (c) h.commit(updateClip(project, id, { [field]: !c[field] }));
          }}
          onArrange={(id, dir) => h.commit(arrangeClip(project, id, dir))}
        />
      );
    }
    if (selected && (selected.kind === "video" || selected.kind === "audio")) {
      if (tool === "shots" && selected.kind === "video") return <ShotTools key={selected.id} clip={selected} detect={detectShots} apply={splitShots} preview={at => { setPlaying(false); setTime(at); }} />;
      if (tool === "highlights" && selected.kind === "video") return <HighlightTools key={selected.id} clip={selected} current={h.latest}
        transcribe={(clip, progress, signal) => {
          setPlaying(false);
          if (!canvasRef.current) return Promise.reject(new Error("canvas unavailable"));
          return canvasRef.current.transcribe(clip, progress, signal);
        }}
        sampleVisual={(clip, windows, signal, progress) => {
          setPlaying(false);
          if (!canvasRef.current) return Promise.reject(new Error("canvas unavailable"));
          return canvasRef.current.sampleVisual(clip, windows, signal, progress);
        }}
        create={createHighlights} preview={(start, end) => { highlightPreviewEnd.current = end; setTime(start); setPlaying(true); }} />;
      if (tool === "captions" && (selected.kind === "video" || selected.kind === "audio")) return <CaptionStylePanel busy={!!captionProgress} onRun={style => void addCaptions(style)} />;
      if (tool === "speed") return <SpeedPanel clip={selected} onPick={(sp) => h.commit(setSpeed(project, selected.id, sp))} />;
      if (tool === "sound") return <SoundPanel clip={selected} {...panelProps} processAudio={runAudioTool} runBeats={runBeatTool} progress={audioProgress} cancelAudio={() => audioController.current?.abort()} />;
      if (tool === "transition") {
        const next = findAdjacentNext(project, selected.id);
        if (!next) return null;
        const max = maxTransitionFor(selected, next);
        return (
          <TransitionPanel
            value={selected.transitionOut ?? null}
            max={max}
            onPick={(tr) => h.commit(setTransition(project, selected.id, tr))}
            onLiveDuration={(d) => h.live(setTransition(project, selected.id, { kind: selected.transitionOut?.kind ?? "fade", duration: d }))}
            onDone={h.settle}
          />
        );
      }
    }
    if (!selected || selected.kind === "audio") return null;
    const layer = selected as LayerClip;
    if (tool === "animate") return <AnimatePanel clip={layer} {...panelProps} />;
    if (tool === "motion") {
      return (
        <MotionPanel
          clip={layer}
          time={canvasTime}
          page={project.settings}
          {...panelProps}
          onSeek={(tt) => { setPlaying(false); setTime(tt); }}
          recording={recording}
          onRecord={setRecordMotion}
        />
      );
    }
    if (tool === "arrange") return <ArrangePanel onArrange={onArrange} />;
    if (tool === "blend") return <BlendPanel clip={layer} {...panelProps} />;
    if (tool === "shadow") return <ShadowPanel clip={layer} {...panelProps} />;
    if (tool === "opacity") return <OpacityPanel clip={layer} time={canvasTime} record={recording} {...panelProps} />;
    if (tool === "position") return <PositionPanel clip={layer} time={canvasTime} record={recording} {...panelProps} />;
    if (selected.kind === "shape") {
      if (tool === "shapeStyle") return <ShapeStylePanel clip={selected} {...panelProps} />;
      return null;
    }
    if (selected.kind === "text") {
      if (tool === "font") return <FontPanel clip={selected} {...panelProps} />;
      if (tool === "colour") return <TextColourPanel clip={selected} {...panelProps} />;
      if (tool === "style") return <TextStylePanel clip={selected} {...panelProps}
        onFitCaptions={project.tracks.some(track => track.id === selected.trackId && track.role === "captions") ? () => {
          const current = h.latest();
          if (!current || current.id !== project.id) return;
          const next = fitCaptionTrack(current, selected.trackId);
          if (next !== current) h.commit(next);
        } : undefined}
        captionsFitted={fitCaptionTrack(project, selected.trackId) === project} />;
      if (tool === "label") return <LabelPanel clip={selected} {...panelProps} />;
      if (tool === "outline") return <OutlinePanel clip={selected} {...panelProps} />;
      return null;
    }
    if (tool === "filters") return <FiltersPanel clip={selected} {...panelProps} />;
    if (tool === "adjust") return <AdjustPanel clip={selected} {...panelProps} onAutoEnhance={selected.kind === "image" ? () => { void autoEnhance(); } : undefined} />;
    if (tool === "crop") return <CropPanel clip={selected} page={project.settings} {...panelProps} />;
    if (tool === "corners") return <CornersPanel clip={selected} {...panelProps} />;
    if (tool === "fit") return <FitPanel clip={selected} {...panelProps} />;
    return null;
  };

  // Web fonts the page needs, picked the way the web picks them.
  const fontCss = useMemo(() => {
    const set = new Set<string>();
    clipFontFamilies(project?.clips ?? []).forEach(family => { const href = fontStylesheet(family); if (href) set.add(href); });
    return [...set];
  }, [project]);

  const exportClipDownloads = async (format: "mp4" | "gif", quality: "720" | "1080", scope: ExportScope) => {
    if (!project || !canvasRef.current || rendering !== null) return;
    const ranges = clipExportRanges(project, scope === "selection" ? (selectedId ? [selectedId] : []) : undefined);
    if (!ranges.length) { toastError(t("editor.export.empty")); return; }
    if (format === "gif" && ranges.some(r => r.end - r.start > GIF_CONTENT_LIMIT)) { toastError(t("editor.export.gifTooLong")); return; }
    const ctl = new AbortController(); downloadController.current = ctl;
    const checkAbort = () => { if (ctl.signal.aborted) { const error = new Error("Download cancelled"); error.name = "AbortError"; throw error; } };
    setPlaying(false); setExportOpen(false); setRendering(0);
    const files: { name: string; uri: string; ext: string }[] = [];
    let archive: string | undefined;
    let size = 0;
    try {
      const k = quality === "1080" ? 1 : Math.min(1, 720 / Math.min(project.settings.width, project.settings.height));
      for (const [index, range] of ranges.entries()) {
        checkAbort();
        setClipDownloadLabel(t("editor.export.exportingClips", { current: index + 1, total: ranges.length }));
        const plan = gifPlan(project.settings.width, project.settings.height, 1, range.end - range.start + BRAND_OUTRO_DURATION, project.settings.fps);
        const out = await canvasRef.current!.exportVideo({
          width: format === "gif" ? plan.width : Math.round(project.settings.width * k),
          height: format === "gif" ? plan.height : Math.round(project.settings.height * k),
          bitrate: quality === "1080" ? 8_000_000 : 5_000_000,
          title: range.name, username: outroUsername(user?.username), format: format === "gif" ? "gif" : undefined, range,
        }, p => setRendering((index + p) / ranges.length * 0.95));
        files.push({ name: exportFilename(range.name, out.ext), uri: out.uri, ext: out.ext });
        checkAbort();
        const info = await FileSystem.getInfoAsync(out.uri);
        if (!info.exists || info.isDirectory || !info.size) throw new Error("Download file unavailable");
        size += info.size;
        if (size > ZIP_DOWNLOAD_LIMIT) throw new Error(t("editor.export.archiveTooLarge"));
      }
      checkAbort();
      if (files.length === 1) {
        const file = files[0];
        await saveEditorDownload(file.uri, ranges[0].name, file.ext, file.ext === "gif" ? "image/gif" : `video/${file.ext}`, ctl.signal);
      } else {
        archive = await zipDownloadFiles(files, project.title, ctl.signal);
        setRendering(1);
        await saveEditorDownload(archive, exportBaseName(project.title, "video", "-clips"), "zip", "application/zip", ctl.signal);
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") toastError((error as Error).message.includes("512 MiB") ? t("editor.export.archiveTooLarge") : t("editor.app.exportFailed"));
    } finally {
      for (const file of files) await FileSystem.deleteAsync(file.uri, { idempotent: true }).catch(() => {});
      if (archive) await FileSystem.deleteAsync(archive, { idempotent: true }).catch(() => {});
      if (downloadController.current === ctl) downloadController.current = null;
      setClipDownloadLabel(""); setRendering(null);
    }
  };

  // Timeline plus its media, for finishing in Premiere, Final Cut or Resolve.
  const downloadNle = async () => {
    const latest = h.latest(); if (!project || !latest || latest.id !== project.id || busy || rendering !== null) return;
    setPlaying(false); setBusy(true);
    const temp: string[] = []; let archive = "";
    try {
      const ids = [...new Set(latest.clips.flatMap(c => "mediaId" in c ? [c.mediaId] : []))];
      const metas = (await Promise.all(ids.map(id => getMedia(id)))).filter((m): m is NonNullable<typeof m> => !!m);
      if (!metas.length) { toastError(t("editor.export.empty")); return; }
      const media: NleMedia[] = metas.map(m => ({ id: m.id, name: m.name || m.file, kind: m.kind, duration: m.duration, width: m.width, height: m.height }));
      const xml = nleExport(latest, media);
      const write = async (name: string, text: string) => { const uri = `${FileSystem.cacheDirectory}${Date.now()}-${name}`; await FileSystem.writeAsStringAsync(uri, text); temp.push(uri); return { name, uri }; };
      const files = [
        await write(exportFilename(latest.title, "fcpxml"), xml.fcpxml),
        await write(exportFilename(latest.title, "xml", "-premiere"), xml.premiere),
        ...metas.map(m => ({ name: `media/${xml.mediaNames[m.id]}`, uri: mediaFileUri(m) })),
      ];
      archive = await zipDownloadFiles(files, latest.title);
      await saveEditorDownload(archive, exportBaseName(latest.title, "video", "-edit"), "zip", "application/zip");
      setExportOpen(false);
    } catch (error) {
      if ((error as Error).name !== "AbortError") toastError((error as Error).message.includes("512 MiB") ? t("editor.export.archiveTooLarge") : t("editor.app.exportFailed"));
    } finally {
      for (const uri of temp) await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
      if (archive) await FileSystem.deleteAsync(archive, { idempotent: true }).catch(() => {});
      setBusy(false);
    }
  };
  const downloadNotes = async (scope: PageExportScope) => {
    const latest = h.latest(); if (!project || !latest || latest.id !== project.id || busy || rendering !== null) return;
    setPlaying(false); setBusy(true);
    try { await exportPresentationNotes(latest, canvasTime, scope); setExportOpen(false); }
    catch (error) { toastError(error instanceof Error ? error.message : t("editor.app.exportFailed")); }
    finally { setBusy(false); }
  };
  const downloadDocument = async (format: "pdf" | "pptx", scope: PageExportScope, cropMarks = false, bookmarks = true, imageProfile: DocumentImageProfile = "standard") => {
    const current = h.latest();
    const canvas = canvasRef.current;
    if (!current || !canvas || rendering !== null || h.isEditing()) return;
    const lease = h.holdEdits(projectReviewSnapshotKey(current));
    if (!lease) return;
    const ctl = new AbortController(); downloadController.current = ctl;
    setPlaying(false); setExportOpen(false); setRendering(0);
    try {
      const capture = async (time: number) => { let links: DesignPdfLink[] = []; const profile = documentImageProfile(imageProfile), scale = documentImageScale(current.settings.width, current.settings.height, 1, imageProfile); const dataUrl = await canvas.exportImage("jpeg", profile.quality, time, false, value => { links = value; }, true, profile.maxEdge); return { dataUrl, links, width: Math.max(1, Math.round(current.settings.width * scale)), height: Math.max(1, Math.round(current.settings.height * scale)) }; };
      if (format === "pptx") await exportPresentation(current, canvasTime, scope, capture, ctl.signal, setRendering);
      else await exportPdf(current, canvasTime, scope, capture, ctl.signal, setRendering, cropMarks, bookmarks);
    } catch (error) {
      if ((error as Error).name !== "AbortError") toastError(t("editor.app.exportFailed"));
    } finally {
      lease.release();
      if (downloadController.current === ctl) downloadController.current = null;
      setRendering(null);
    }
  };

  const exportGif = async (scope: ExportScope = "timeline") => {
    if (scope !== "timeline") { await exportClipDownloads("gif", "1080", scope); return; }
    if (!project || !canvasRef.current || rendering !== null) return;
    if (duration <= 0) { toastError(t("editor.export.empty")); return; }
    if (duration > GIF_CONTENT_LIMIT) { toastError(t("editor.export.gifTooLong")); return; }
    setPlaying(false); setExportOpen(false); setRendering(0);
    let uri: string | undefined;
    try {
      const plan = gifPlan(project.settings.width, project.settings.height, 1, duration + BRAND_OUTRO_DURATION, project.settings.fps);
      const out = await canvasRef.current.exportVideo({ width: plan.width, height: plan.height, bitrate: 0, title: project.title, username: outroUsername(user?.username), format: "gif" }, setRendering);
      uri = out.uri; await saveGif(uri, project.title);
    } catch (error) { if ((error as Error).name !== "AbortError") toastError(t("editor.app.exportFailed")); }
    finally { if (uri) await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {}); setRendering(null); }
  };

  const exportVideo = async (quality: "720" | "1080", target: "photos" | "post", scope: ExportScope = "timeline") => {
    if (scope !== "timeline") { await exportClipDownloads("mp4", quality, scope); return; }
    if (!project || !canvasRef.current) return;
    if (!project.clips.length || duration <= 0) { toastError(t("editor.export.empty")); return; }
    if (target === "photos") {
      const { status } = await MediaLibrary.requestPermissionsAsync(true);
      if (status !== "granted") { toastError(t("editor.app.photosPermission")); return; }
    }
    setPlaying(false);
    setExportOpen(false);
    setRendering(0);
    const k = quality === "1080" ? 1 : 720 / Math.min(project.settings.width, project.settings.height);
    const width = Math.round(project.settings.width * Math.min(1, k));
    const height = Math.round(project.settings.height * Math.min(1, k));
    try {
      const out = await canvasRef.current.exportVideo(
        { width, height, bitrate: quality === "1080" ? 8_000_000 : 5_000_000, title: project.title, username: outroUsername(user?.username) },
        (p) => setRendering(p),
      );
      if (target === "photos") {
        await MediaLibrary.saveToLibraryAsync(out.uri);
        toastSuccess(t("editor.app.savedToPhotos"));
      } else {
        await flush();
        const remixCredits = [...new Set((await Promise.all(project.clips.flatMap(clip => clip.kind === "video" || clip.kind === "audio" || clip.kind === "image" ? [getMedia(clip.mediaId)] : [])))
          .flatMap(media => media?.provenance?.source === "dehub-remix" ? [media.provenance.attributionText] : []))].join("\n");
        nav.navigate(ScreenNames.Upload, {
          initialText: remixCredits || undefined,
          video: {
            uri: out.uri,
            width: width & ~1,
            height: height & ~1,
            duration: Math.round((duration + BRAND_OUTRO_DURATION) * 1000),
            mimeType: out.ext === "webm" ? "video/webm" : "video/mp4",
            fileName: exportFilename(project.title, out.ext),
          },
        });
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") toastError(t("editor.app.exportFailed"));
    } finally { setRendering(null); }
  };

  const exportDesign = async (format: "png" | "jpeg", target: "photos" | "post", scope: PageExportScope = "current", transparent = false, filenamePattern = "", jpegQuality = 0.92) => {
    if (!project || !canvasRef.current || busy || rendering !== null) return;
    if (!project.clips.length && !project.settings.pages?.length) { toastError(t("editor.export.empty")); return; }
    let frames: ReturnType<typeof pageExportFrames>;
    try { frames = pageExportFrames(project, canvasTime, scope, format === "jpeg" ? "jpg" : "png", filenamePattern); } catch (error) { toastError(error instanceof Error ? error.message : t("editor.app.exportFailed")); return; }
    if (frames.length > 1 && target === "photos") {
      const ctl = new AbortController(); downloadController.current = ctl;
      const canvas = canvasRef.current;
      setPlaying(false); setExportOpen(false); setRendering(0);
      try {
        await exportPageArchive(project, canvasTime, format, (f, q, at) => canvas.exportImage(f, q, at, transparent, undefined, true), ctl.signal,
          (fraction, current, total) => { setRendering(fraction); setClipDownloadLabel(t("editor.pages.exporting", { current, total })); }, scope, filenamePattern, imageJpegQuality(jpegQuality));
      } catch (error) { if ((error as Error).name !== "AbortError") toastError(t("editor.app.exportFailed")); }
      finally { if (downloadController.current === ctl) downloadController.current = null; setClipDownloadLabel(""); setRendering(null); }
      return;
    }
    setPlaying(false); setBusy(true);
    try {
      if (target === "photos") {
        const { status } = await MediaLibrary.requestPermissionsAsync(true);
        if (status !== "granted") { toastError(t("editor.app.photosPermission")); return; }
      }
      const frame = frames[0];
      const dataUrl = await canvasRef.current!.exportImage(format, imageJpegQuality(jpegQuality), frame.time, transparent, undefined, getPages(project.settings, project.clips).length > 1);
      const uri = await writeExport(dataUrl, format, frame.filename.slice(0, -4));
      setExportOpen(false);
      if (target === "photos") {
        await MediaLibrary.saveToLibraryAsync(uri);
        toastSuccess(t("editor.app.savedToPhotos"));
      } else {
        await flush();
        nav.navigate(ScreenNames.Upload, {
          images: [{ uri, width: project.settings.width, height: project.settings.height, mimeType: format === "png" ? "image/png" : "image/jpeg" }],
        });
      }
    } catch {
      toastError(t("editor.app.exportFailed"));
    } finally {
      setBusy(false);
    }
  };

  const close = useCallback(async () => {
    await flush();
    onClose();
  }, [flush, onClose]);

  useSwipeBackAction(() => { void close(); });

  // Hardware back leaves the design for the list, not the editor altogether.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { void close(); return true; });
    return () => sub.remove();
  }, [close]);

  // Send queued chat requests one at a time once the assistant is free.
  const agentWorking = chatBusy || openingGenerator || highlightChatState.busy || assemblyState.busy;
  useEffect(() => {
    if (agentWorking || !chatQueue.length) return;
    const [next, ...rest] = chatQueue;
    setChatQueue(rest);
    void sendToAgent(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentWorking, chatQueue]);

  if (!project) {
    return (
      <View className="flex-1 bg-theme-neutrals-900 items-center justify-center">
        <DeHubLoader />
      </View>
    );
  }

  const draft = drafts.draft;
  const textClip = draft?.kind === "text" ? draft.clip : null;

  // No inset padding here or on the toolbar: the root SafeAreaView in App.tsx
  // already keeps this screen clear of the status and navigation bars.
  return (
    <View className="flex-1 bg-theme-background">
      {/* Top bar */}
      <View className="flex-row items-center px-2 py-2" style={{ gap: 4 }}>
        <IconButton icon="ChevronLeft" label={t("common.goBack")} onPress={() => { void close(); }} />
        <View className="flex-1" />
        <IconButton
          icon="Film"
          label={showTimeline ? t("editor.canvas.hideTimeline") : t("editor.canvas.showTimeline")}
          onPress={() => { setPlaying(false); setTimelineOpen(!showTimeline); }}
        />
        <IconButton icon="Sparkles" label={t("editor.rail.agent")} onPress={() => setChatOpen(true)} />
        <IconButton icon="Undo2" label={t("editor.app.undo")} onPress={h.undo} disabled={!h.canUndo} />
        <IconButton icon="Redo2" label={t("editor.app.redo")} onPress={h.redo} disabled={!h.canRedo} />
        <IconButton icon="CloudUpload" label={t("editor.cloud.title")} onPress={() => { setPlaying(false); setCloudOpen(true); }} />
        <Pressable
          onPress={() => setExportOpen(true)}
          accessibilityRole="button"
          className="ml-1 rounded-[10px] bg-white px-4 py-2"
        >
          <Text className="text-black font-semibold">{t("editor.app.export")}</Text>
        </Pressable>
      </View>

      <DesignTools onGenerate={openGenerator} onPageChange={time => { setPlaying(false); setTime(time); setSelectedId(null); setPen(null); setTool(null); }} onEditContent={id => { const clip = h.latest()?.clips.find(clip => clip.id === id); if (!clip || clip.locked) return; setPlaying(false); setPen(null); select(id); if (clip.kind === "text") drafts.openText(id); else setTool(clip.kind === "shape" ? "shapeStyle" : "crop"); }} onPresent={rendering !== null || mediaLoading > 0 ? undefined : () => { h.settle(); setPlaying(false); setPen(null); setTool(null); const latest = h.latest(); if (latest) { cancelDesignColourPick(); setPresentation({ project: latest, time: canvasTime }); } }} boxes={() => canvasRef.current?.layoutBoxes() ?? []} recording={recording} key={project.id} holdEdits={() => { const latest = h.latest(); return latest ? h.holdEdits(projectReviewSnapshotKey(latest)) : null; }} time={canvasTime} select={select} project={project} selectedId={selectedId} current={h.latest} commit={next => { setPlaying(false); h.commit(next); }} seek={(id, time) => { setPlaying(false); setTime(time + 0.01); select(id); }} />
      {presentation && presentation.project.id === project.id && <PresentationView project={presentation.project} time={presentation.time} onApplyTimings={entries => { const latest = h.latest(); if (!latest || latest.id !== presentation.project.id || projectReviewSnapshotKey(latest) !== projectReviewSnapshotKey(presentation.project)) throw new Error("The design changed during this presentation. Reopen it before applying timings"); const result = applyRehearsedPageDurations(latest, entries, canvasTime, () => newId(10)); if (result.project !== latest) h.commit(result.project); setTime(result.time); setPresentation(null); }} onPage={setTime} onClose={() => setPresentation(null)} renderPage={async at => {
        const canvas = canvasRef.current;
        if (!canvas) return Promise.reject(new Error("The canvas is not ready"));
        let links: DesignPdfLink[] = [];
        const dataUrl = await canvas.exportImage("jpeg", 0.9, at, false, value => { links = value; }, true, 2048, presentation.project);
        return { dataUrl, links };
      }} />}
      {/* The name has this row: next to the buttons above it was cut to two dots. */}
      <LiveProjectSession
        projectId={project.id}
        editor={cloudDraftHistoryEditor(h)}
        title={
          <Pressable className="min-h-[32px] flex-1 justify-center" onPress={() => { drafts.openTitle(); }} accessibilityRole="button" accessibilityLabel={t("editor.app.rename")}>
            <Text className="text-white font-semibold" numberOfLines={1}>{project.title || t("creator.untitled")}</Text>
          </Pressable>
        }
      />
      {missing && (
        <StatusNote style={{ paddingHorizontal: 16, paddingBottom: 8 }}>{t("editor.app.missingMedia")}</StatusNote>
      )}
      <CloudProjects visible={cloudOpen} onClose={() => setCloudOpen(false)} current={h.latest} onReceive={(snapshot,expectedKey) => {
        const protectedUndo = h.receive(snapshot,expectedKey); setPlaying(false); setTime(value => Math.min(value,projectDuration(snapshot)));
        if (selectedId && !snapshot.clips.some(clip => clip.id === selectedId)) setSelectedId(null);
        return protectedUndo;
      }} onSeek={seconds => { setPlaying(false); setTime(seconds); }} preserve={async () => { const p = h.latest(); if (p) await saveProject(p); }} onOpen={async p => {
        setPlaying(false); setTime(0); setSelectedId(null); setTool(null); setMissing(false);
        persisted.current = true; h.reset(p); setCloudOpen(false);
      }} />

      {/* Page */}
      <View className="flex-1 px-3 pb-3">
        <EditorCanvas
          ref={canvasRef}
          project={project}
          time={canvasTime}
          playing={showTimeline && playing}
          onTime={setTime}
          onEnded={(end) => { setPlaying(false); setTime(end); }}
          onMediaReady={onMediaReady}
          onMediaLoading={setMediaLoading}
          fontCss={fontCss}
          selectedId={selectedId}
          onSelect={(id) => { setPlaying(false); select(id); }}
          onGestureStart={() => h.holdEdits(projectReviewSnapshotKey(project))}
          onLiveChange={h.live}
          onGestureEnd={h.settle}
          recording={recording}
          onEditText={id => { drafts.openText(id); }}
          cropping={tool === "crop"}
          onEditCrop={id => { setSelectedId(id); setTool("crop"); setPen(null); setPlaying(false); }}
          onMissingMedia={(ids) => setMissing(ids.length > 0)}
          pen={pen}
          onStroke={(pts, at, brush) => {
            const r = addStroke(project, pts, brush ?? pen ?? DEFAULT_PEN, at ?? canvasTime);
            if (r) h.commit(r.project);
          }}
        />
        {videoMatteProgress && (
          <View className="absolute top-3 left-6 right-6 items-center">
            <View className="flex-row items-center rounded-full bg-theme-background/75 px-4 py-2" style={{ gap: 8 }}>
              <DeHubLoader size={18} />
              <Text className="text-white text-xs">{videoMatteProgress.stage === "download" ? t("editor.bgRemove.downloading", { percent: Math.round(videoMatteProgress.fraction * 100) }) : t("editor.videoMatte.frames", { completed: videoMatteProgress.completed, total: videoMatteProgress.total })}</Text>
              <Pressable accessibilityRole="button" onPress={() => videoMatteController.current?.abort()}><Text className="text-white text-xs underline">{t("editor.videoMatte.cancel")}</Text></Pressable>
            </View>
          </View>
        )}
        {!videoMatteProgress && selected?.kind === "video" && !selected.videoMatte && matchesBackgroundRemovalScope(videoMatteFailure, project.id, selected) && (
          <View className="absolute top-3 left-6 right-6 rounded-xl bg-theme-background/90 p-3" accessibilityRole="alert" accessibilityLiveRegion="polite">
            <Text className="text-white text-xs">{videoMatteFailure?.message}</Text>
            <Pressable accessibilityRole="button" onPress={() => setVideoMatteFailure(null)} className="mt-2 self-end"><Text className="text-white text-xs underline">{t("common.close")}</Text></Pressable>
          </View>
        )}
        {cutting && (
          <View pointerEvents="none" className="absolute top-3 left-6 right-6 items-center">
            <View className="flex-row items-center rounded-full bg-theme-background/75 px-4 py-2" style={{ gap: 8 }}>
              <DeHubLoader size={18} />
              <Text className="text-white text-xs">
                {cutting.fraction < 1
                  ? t("editor.bgRemove.downloading", { percent: Math.round(cutting.fraction * 100) })
                  : t("editor.bgRemove.working")}
              </Text>
            </View>
          </View>
        )}
        {mediaLoading > 0 && rendering === null && (
          <View pointerEvents="none" className="absolute top-3 left-6 right-6 items-center">
            <View className="flex-row items-center rounded-full bg-theme-background/75 px-4 py-2" style={{ gap: 8 }}>
              <DeHubLoader size={18} />
              <Text className="text-white text-xs">
                {t("editor.video.loadingMedia")}
              </Text>
            </View>
          </View>
        )}
        {project.clips.length === 0 && (
          <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
            {/* On the canvas, whose colour the theme does not change. */}
            <KeepDarkScope>
              <Text className="text-sm" style={{ color: readableTableInk(project.settings.background) }}>{t("editor.app.emptyHint")}</Text>
            </KeepDarkScope>
          </View>
        )}
      </View>

      {showTimeline && (
        <Timeline
            onGestureStart={() => h.holdEdits(projectReviewSnapshotKey(project))}
            onGestureEnd={() => { h.settle(); dragBase.current = null; }}
          project={project}
          time={Math.min(time, duration)}
          playing={playing}
          selectedId={selectedId}
          thumbs={thumbs}
          onTogglePlay={togglePlay}
          onScrub={(tt) => { setPlaying(false); setTime(tt); }}
          onSelect={(id) => { setPlaying(false); select(id); }}
          onTrim={onTrim}
          onMove={onMove}
          onTransition={(id) => { setPlaying(false); setSelectedId(id); setTool("transition"); }}
          onToggleMute={(trackId) => {
            const tr = project.tracks.find((x) => x.id === trackId);
            if (tr) h.commit(setTrackMuted(project, trackId, !tr.muted));
          }}
          onKeyRetime={(id, from, to) => {
            const c = getClip(project, id);
            if (c) h.commit(updateClip(project, id, { keyframes: retimeKeys(c, from, to) }));
          }}
          onKeyDelete={(id, at) => {
            const c = getClip(project, id);
            if (c) h.commit(updateClip(project, id, { keyframes: removeKeysAt(c, at) }));
          }}
          onKeyOpen={(id) => {
            // A keyframe is a motion thing: bring up Motion to work on it.
            setPlaying(false);
            setSelectedId(id);
            setPen(null);
            setTool("motion");
          }}
        />
      )}

      {/* Tool panel. A flat 260dp left a ~640dp phone about 200dp of canvas
          once the header, timeline and toolbar took their share; past 35% of
          the window the panel scrolls instead. */}
      {/* It rises in and drops out instead of popping; switching tools
          fades the new controls in place. */}
      {tool && (
        <Animated.View
          entering={FadeInDown.duration(MOTION.open)}
          exiting={FadeOutDown.duration(MOTION.close)}
          className="bg-theme-neutrals-900 border-t border-white/10 px-4 pt-3 pb-1"
          style={{ maxHeight: Math.min(260, windowHeight * 0.35) }}
        >
          <EditorControlGestureContext.Provider key={`${project.id}:${selectedId}:${tool}`} value={{ scope: `${project.id}:${selectedId}:${tool}`, begin: () => h.holdEdits(projectReviewSnapshotKey(project)) }}>
            <Animated.View entering={FadeIn.duration(MOTION.quick)} style={{ flexShrink: 1 }}>
              <ScrollView keyboardShouldPersistTaps="handled">{renderPanel()}</ScrollView>
            </Animated.View>
          </EditorControlGestureContext.Provider>
        </Animated.View>
      )}

      {/* Toolbar */}
      <View className="bg-theme-neutrals-900 border-t border-white/10">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 8, paddingVertical: 8, gap: 4 }}>
          {tools.map((b) => {
            const on = tool === b.id;
            return (
              <Pressable
                key={b.id}
                onPress={() => onToolPress(b.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                className={`items-center justify-center rounded-xl px-3 py-2 ${on ? "bg-white/15" : ""}`}
                style={{ minWidth: 64, gap: 4 }}
              >
                <Icon name={b.icon} size={20} color={b.id === "delete" ? "#f87171" : "#fff"} />
                <Text className="text-white text-[11px]" numberOfLines={1}>{b.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {(busy || rendering !== null) && (
        <View className="absolute inset-0 items-center justify-center bg-black/50" style={{ gap: 12 }}>
          <ButtonLoader size={36} />
          {rendering !== null && (
            <>
              <Text className="text-white text-sm font-semibold">{t("editor.video.rendering", { percent: Math.round(rendering * 100) })}</Text>
              {!!clipDownloadLabel && <Text className="text-white text-xs">{clipDownloadLabel}</Text>}
              <Text className="text-theme-neutrals-300 text-xs px-8 text-center">{t("editor.video.exportHint")}</Text>
              <Pressable accessibilityRole="button" onPress={() => { downloadController.current?.abort(); canvasRef.current?.cancelExport(); }} className="rounded-[10px] border border-white/20 px-5 py-3">
                <Text className="text-white">{t("editor.export.cancel")}</Text>
              </Pressable>
            </>
          )}
        </View>
      )}

      <TextPrompt
        draftScope={`editor:${draft?.projectId ?? project.id}:text:${textClip?.id}`}
        visible={!!textClip && textClip.kind === "text"}
        title={t("editor.menu.editText")}
        initial={textClip?.kind === "text" ? textClip.text : ""}
        multiline
        onCancel={() => drafts.cancel(draft)}
        onDone={value => drafts.done(draft, value)}
      />

      <TextPrompt
        draftScope={`editor:${draft?.projectId ?? project.id}:title`}
        visible={draft?.kind === "title"}
        title={t("editor.app.rename")}
        initial={draft?.kind === "title" ? draft.title : project.title}
        placeholder={t("creator.untitled")}
        onCancel={() => drafts.cancel(draft)}
        onDone={value => drafts.done(draft, value, t("creator.untitled"))}
      />

      {libraryPreview && <AssemblyMediaPreview clip={libraryPreview} project={project} name={assemblyNames[libraryPreview.mediaId] ?? t("editor.video.video")}
        onClose={() => { setLibraryPreview(null); if (assembly.matchesSource()) setChatOpen(true); }} />}

      <LinkImportSheet visible={linkImportOpen} onClose={() => setLinkImportOpen(false)} onAdd={media => { setLinkImportOpen(false); addGenerated(media); }} />

      <AgentSheet
        visible={chatOpen}
        entries={chat}
        busy={chatBusy || openingGenerator || highlightChatState.busy || assemblyState.busy}
        assembly={{ state: assemblyState, session: assembly, changed: assemblySourceChanged, names: assemblyNames,
          onPreview: index => { const range = assembly.preview(index); if (!range) return; if (range.libraryClip) { setPlaying(false); setLibraryPreview(range.libraryClip); setChatOpen(false); return; } highlightPreviewEnd.current = range.end; setSelectedId(range.id); setTime(range.start); setPlaying(true); setChatOpen(false); },
          onCreate: () => { highlightPreviewEnd.current = null; setPlaying(false); void assembly.create().then(saved => { if (saved) setChat(old => [...old, { id: `${Date.now()}-assembly`, role: "assistant", content: t("common.done") }]); }); }, onClose: closeAssembly }}
        highlights={highlightChatState}
        highlightSourceChanged={highlightSourceChanged}
        onHighlightToggle={index => highlightChat.toggle(index)}
        onHighlightUndo={() => highlightChat.undo()}
        onHighlightPreview={index => { const preview = highlightChat.preview(index); if (!preview) return; highlightPreviewEnd.current = preview.end; setTime(preview.start); setPlaying(true); setChatOpen(false); }}
        onHighlightCreate={() => { highlightPreviewEnd.current = null; setPlaying(false); void highlightChat.create().then(recordHighlights); }}
        onHighlightClose={closeHighlightChat}
        onSend={sendToAgent}
        queue={chatQueue}
        onQueue={text => setChatQueue(q => [...q, text].slice(0, 10))}
        onUnqueue={index => setChatQueue(q => q.filter((_, i) => i !== index))}
        onStop={stopAgent}
        onRestore={restoreCheckpoint}
        onRate={(id, rating) => setChat(old => old.map(e => e.id === id ? { ...e, rating: e.rating === rating ? undefined : rating } : e))}
        onRewrite={rewriteChatPrompt}
        projectId={project.id}
        visualScope={highlightVisualScope(project, selectedId ? [selectedId] : [])}
        onOpenGenerator={draft => { void openGenerator(draft); }}
        onGenerateContent={() => { setPlaying(false); setChatOpen(false); setGeneratorWindow('open'); }}
        onUndo={h.undo}
        onClose={() => { if (assembly.state.busy || assemblyPreparation.current) closeAssembly(); setChatOpen(false); }}
        onClear={() => { closeHighlightChat(); closeAssembly(); setChat([]); setChatQueue([]); }}
      />

      <GenerationWindow key={user?.walletAddress || user?.address || 'guest'} state={generatorWindow} onState={setGeneratorWindow} draft={generatorDraft}
        onAdd={addGenerated} />

      <ExportSheet
        visible={exportOpen}
        width={project.settings.width}
        height={project.settings.height}
        timeline={{ duration, fps: project.settings.fps }}
        ranges={{ all: clipExportRanges(project), selected: clipExportRanges(project, selectedId ? [selectedId] : []) }}
        video={isVideoProject(project) ? { duration: duration + BRAND_OUTRO_DURATION, fps: project.settings.fps } : null}
        busy={busy || rendering !== null}
        onCancel={() => setExportOpen(false)}
        sections={designPageSections(project)}
        pageCount={getPages(project.settings, project.clips).length}
        onExport={exportDesign}
        onExportVideo={(q, target, scope) => { void exportVideo(q, target, scope); }}
        onExportGif={scope => { void exportGif(scope); }}
          onExportPdf={(scope, marks, bookmarks, quality) => { void downloadDocument("pdf", scope, marks, bookmarks, quality); }}
          onExportNotes={scope => { void downloadNotes(scope); }}
          onExportNle={project.clips.some(c => "mediaId" in c) ? () => { void downloadNle(); } : undefined}
          onExportPresentation={(scope, quality) => { void downloadDocument("pptx", scope, false, true, quality); }}
      />
    </View>
  );
}

function IconButton({ icon, label, onPress, disabled }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      className="w-10 h-10 items-center justify-center rounded-xl"
      style={{ opacity: disabled ? 0.35 : 1 }}
    >
      <Icon name={icon} size={22} color="#fff" />
    </Pressable>
  );
}

function TextPrompt(props: {
  draftScope: string;
  visible: boolean;
  title: string;
  initial: string;
  placeholder?: string;
  multiline?: boolean;
  onCancel: () => void;
  onDone: (value: string) => boolean;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useDraftState(props.draftScope, props.initial);
  const accountScope = useAccountDraftKey(props.draftScope);
  const history = useTextDraftHistory(`${accountScope}:${props.visible}`, value, setValue);
  const inputRef = useRef<TextInput>(null);
  const selection = useRef({ start: 0, end: 0 });
  useEffect(() => { selection.current = { start: 0, end: 0 }; }, [accountScope, props.visible]);
  const applyCase = (mode: TextCase) => {
    const next = changeSelectedTextCase(value, selection.current, mode);
    history.change(next.value); selection.current = next.selection;
    requestAnimationFrame(() => { inputRef.current?.focus(); inputRef.current?.setNativeProps({ selection: next.selection }); });
  };
  useEffect(() => { if (props.visible) setValue.initialize(props.initial); }, [props.visible, props.initial, setValue]);
  return (
    <Modal visible={props.visible} transparent animationType="fade" onRequestClose={props.onCancel}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} className="flex-1 justify-center bg-black/70 px-6 py-4">
        <ThemePanel solid className="rounded-2xl bg-theme-neutrals-800 p-4" style={{ flexShrink: 1, maxHeight: "100%" }}>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 12 }}>
          <Text className="text-white text-base font-semibold">{props.title}</Text>
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={history.change}
            onSelectionChange={event => { selection.current = event.nativeEvent.selection; }}
            autoFocus
            multiline={props.multiline}
            scrollEnabled={!!props.multiline}
            placeholder={props.placeholder}
            placeholderTextColor="#6b7280"
            selectTextOnFocus
            returnKeyType={props.multiline ? "default" : "done"}
            onSubmitEditing={props.multiline ? undefined : () => { if (props.onDone(value)) setValue.complete(value, value); }}
            className="rounded-xl bg-theme-background/40 text-white px-3 py-3"
            style={{ minHeight: props.multiline ? 96 : undefined, maxHeight: props.multiline ? 240 : undefined, textAlignVertical: props.multiline ? "top" : "center" }}
          />
          {props.multiline && <View className="flex-row flex-wrap" style={{ gap: 8 }}>{(["upper", "lower", "title"] as const).map(mode => <Pressable key={mode} accessibilityRole="button" onPress={() => applyCase(mode)} className="rounded-lg border border-white/20 px-3 py-2"><Text className="text-white text-xs">{t(`editor.text.case.${mode}`, { defaultValue: ({ upper: "UPPERCASE", lower: "lowercase", title: "Title Case" })[mode] })}</Text></Pressable>)}</View>}
          <View className="flex-row items-center justify-between" style={{ gap: 8 }}>
            <View className="flex-row" style={{ gap: 8 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={t("editor.undo", { defaultValue: "Undo text change" })} disabled={!history.canUndo} onPress={history.undo} className="rounded-lg border border-white/20 px-3 py-2" style={{ opacity: history.canUndo ? 1 : 0.35 }}><Text className="text-white text-xs">{t("common.undo", { defaultValue: "Undo" })}</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={t("editor.redo", { defaultValue: "Redo text change" })} disabled={!history.canRedo} onPress={history.redo} className="rounded-lg border border-white/20 px-3 py-2" style={{ opacity: history.canRedo ? 1 : 0.35 }}><Text className="text-white text-xs">{t("common.redo", { defaultValue: "Redo" })}</Text></Pressable>
            </View>
            <Text className="text-theme-neutrals-300 text-xs">{t("editor.text.characterCount", { defaultValue: "{{count}} characters", count: Array.from(value).length })}</Text>
          </View>
          <View className="flex-row justify-end" style={{ gap: 8 }}>
            <Chip label={t("common.cancel")} onPress={props.onCancel} />
            <Chip label={t("common.done")} active onPress={() => { if (props.onDone(value)) setValue.complete(value, value); }} />
          </View>
          </ScrollView>
        </ThemePanel>
        <KeyboardSpace bare />
      </KeyboardAvoidingView>
    </Modal>
  );
}


function nearestAspect(ratio: number): Exclude<AspectPreset, "custom"> {
  const all: [Exclude<AspectPreset, "custom">, number][] = [["16:9", 16 / 9], ["1:1", 1], ["4:5", 4 / 5], ["9:16", 9 / 16]];
  return all.reduce((best, cur) => (Math.abs(Math.log(cur[1] / ratio)) < Math.abs(Math.log(best[1] / ratio)) ? cur : best))[0];
}
