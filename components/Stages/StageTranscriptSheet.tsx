import { translateCopy as _translateCopy } from '../../i18n/copy';
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import { ensureAiConsent, hasAiConsent } from "../../libs/ai-consent";
import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  Image,
  Share,
} from "react-native";
import { shareWithRef } from "../../libs/shareRef";
import { supabase } from "../../services/supabase";
import { withWalletHeader } from "../../libs/supabase-wallet-client";
import { useAuth } from "../../context/AuthContext";
import { toastSuccess, toastError, toastInfo } from "../../libs/toast";
import { copyToClipboard } from "../../libs/clipboard.utils";
import Icon from "../ui/Icon";
import Dropdown from "../ui/Dropdown";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import StageRecordingPlayer from "./StageRecordingPlayer";
import { seekStageRecordingToTime, useStagePlayback } from "../../libs/stage-playback";
import { setStageRecordingLanguage, useStageRecordingLanguage } from '../../libs/stage-recording-language';
import type { AudioSpace, StageTranscript, Segment, Chapter, SpeakerMapEntry, SpeakerOverride } from "../../hooks/useStages";
import { ButtonLoader, DeHubLoader } from "../DeHubLoader";
import { usePendingAction } from "../../hooks/usePendingAction";
import { FIELD_TEXT } from "../../theme/inputs";
import { useThemeRootStyle } from "../../context/ThemeContext";
import { ShareLinks } from "../../navigation/linking.config";
import * as FileSystem from "expo-file-system/legacy";
import { Alert, Platform } from "react-native";
import { someone } from "../../libs/person-name";

interface Props {
  space: AudioSpace | null;
  visible: boolean;
  onClose: () => void;
}

const LANGUAGES = [
  { get label() { return _translateCopy("copy.ab9ea682af4e", { defaultValue: "Original Language" }); }, value: "original" },
  { get label() { return _translateCopy("copy.ba118bf7fc9c", { defaultValue: "English" }); }, value: "en" },
  { get label() { return _translateCopy("copy.b785e11e822c", { defaultValue: "Español (Spanish)" }); }, value: "es" },
  { get label() { return _translateCopy("copy.51d624360ae7", { defaultValue: "Français (French)" }); }, value: "fr" },
  { get label() { return _translateCopy("copy.cd0a5a7df7be", { defaultValue: "Deutsch (German)" }); }, value: "de" },
  { get label() { return _translateCopy("copy.b74330ed801a", { defaultValue: "Português (Portuguese)" }); }, value: "pt" },
  { get label() { return _translateCopy("copy.0090dc269d25", { defaultValue: "Italiano (Italian)" }); }, value: "it" },
  { get label() { return _translateCopy("copy.6da707c478f8", { defaultValue: "日本語 (Japanese)" }); }, value: "ja" },
  { get label() { return _translateCopy("copy.30f959f34501", { defaultValue: "한국어 (Korean)" }); }, value: "ko" },
  { get label() { return _translateCopy("copy.4df4ce91fa85", { defaultValue: "中文 (Chinese)" }); }, value: "zh" },
  { get label() { return _translateCopy("copy.10d878fbdf00", { defaultValue: "العربية (Arabic)" }); }, value: "ar" },
  { get label() { return _translateCopy("copy.fab2abfce453", { defaultValue: "हिन्दी (Hindi)" }); }, value: "hi" },
  { get label() { return _translateCopy("copy.ea81bf0fd464", { defaultValue: "Русский (Russian)" }); }, value: "ru" },
  { get label() { return _translateCopy("copy.d7ba05ad20ad", { defaultValue: "Türkçe (Turkish)" }); }, value: "tr" },
  { get label() { return _translateCopy("copy.11b8712670ff", { defaultValue: "Bahasa Indonesia" }); }, value: "id" },
];

const SPEAKER_COLORS = [
  "text-zinc-100",
  "text-zinc-200",
  "text-zinc-300",
  "text-zinc-400",
  "text-zinc-100",
  "text-zinc-300",
];

const formatTimestamp = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }
  return `${m}:${s.toString().padStart(2, "0")}`;
};

const formatTxt = (segments: Segment[], getSpeakerLabel: (spk: string) => string): string => {
  return segments
    .map((s) => `[${formatTimestamp(s.start)}] ${getSpeakerLabel(s.speaker)}: ${s.text}`)
    .join("\n");
};

const srtTime = (sec: number): string => {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const pad = (n: number, w = 2) => n.toString().padStart(w, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms % 1000, 3)}`;
};

/** Same cues as web's formatSrt (lib/transcript-format). */
const formatSrt = (segments: Segment[], getSpeakerLabel: (spk: string) => string): string =>
  segments
    .map((s, i) => `${i + 1}\n${srtTime(s.start)} --> ${srtTime(s.end || s.start + 2)}\n${getSpeakerLabel(s.speaker)}: ${s.text}\n`)
    .join("\n");

// The query is raw search-box text; a lone ? ( + * [ or \ would otherwise
// make the RegExp constructor throw during render and unmount the app.
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const HighlightText: React.FC<{ text: string; query: string }> = ({ text, query }) => {
  const q = query.trim().toLowerCase();
  if (!q) return <Text style={{ color: "#E4E4E7" }} className="text-sm leading-relaxed">{text}</Text>;

  const parts = text.split(new RegExp(`(${escapeRegExp(query.trim())})`, "gi"));
  return (
    <Text style={{ color: "#E4E4E7" }} className="text-sm leading-relaxed">
      {parts.map((part, i) => {
        const isMatch = part.toLowerCase() === q;
        return (
          <Text
            key={i}
            className={isMatch ? "bg-white/20 text-white font-semibold rounded px-0.5" : ""}
            style={isMatch ? { backgroundColor: "rgba(255,255,255,0.22)" } : undefined}
          >
            {part}
          </Text>
        );
      })}
    </Text>
  );
};

// One shared empty map, so the label lookup keeps its identity between renders.
const NO_OVERRIDES: Record<string, SpeakerOverride> = {};

interface SegmentRowProps {
  segment: Segment;
  speakerLabel: string;
  textColClass: string;
  isActive: boolean;
  canRename: boolean;
  query: string;
  quoteLabel: string;
  onRename: (speakerId: string) => void;
  onQuote: (segmentText: string, speakerLabel: string) => void;
  onSeek: (seconds: number) => void;
}

const SegmentRow = React.memo(function SegmentRow({
  segment, speakerLabel, textColClass, isActive, canRename, query, quoteLabel, onRename, onQuote, onSeek,
}: SegmentRowProps) {
  return (
    <View
      className={`border rounded-xl p-3 mb-2 transition ${
        isActive
          ? "bg-zinc-800/50 border-purple-500/40"
          : "bg-zinc-900/20 border-zinc-900/40"
      }`}
      style={
        isActive
          ? { backgroundColor: "rgba(255,255,255,0.1)", borderColor: "rgba(255,255,255,0.3)" }
          : { backgroundColor: "rgba(255,255,255,0.03)", borderColor: "rgba(255,255,255,0.05)" }
      }
    >
      {/* Segment Header */}
      <View className="flex-row items-center justify-between mb-2">
        <View className="flex-row items-center gap-2 flex-1">
          <View className="w-5 h-5 rounded bg-white/10 items-center justify-center">
            <Icon name="User" size={11} color="#D4D4D8" />
          </View>
          <Text
            className={`text-xs font-bold ${textColClass} flex-1`}
            numberOfLines={1}
          >
            {speakerLabel}
          </Text>
          {canRename && (
            <TouchableOpacity
              onPress={() => onRename(segment.speaker)}
              className="p-1 rounded bg-white/10 mr-1"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Icon name="Pencil" size={10} color="#A6A9AC" />
            </TouchableOpacity>
          )}
        </View>
        <View className="flex-row items-center gap-2">
          <TouchableOpacity
            onPress={() => onQuote(segment.text, speakerLabel)}
            className="p-1 rounded bg-white/10"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text className="text-[10px] text-purple-300 font-semibold px-1">{quoteLabel}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => onSeek(segment.start)}
            className="bg-white/5 border border-white/10 rounded px-1.5 py-0.5"
          >
            <Text style={{ color: "#A6A9AC" }} className="text-[10px] font-mono font-medium">
              {formatTimestamp(segment.start)}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Segment Text */}
      <HighlightText text={segment.text} query={query} />
    </View>
  );
});

interface SegmentListProps {
  segments: Segment[];
  activeIndex: number;
  query: string;
  isHost: boolean;
  speakerMap: Record<string, SpeakerMapEntry> | null | undefined;
  speakerOrder: Map<string, number>;
  getSpeakerLabel: (speakerId: string) => string;
  quoteLabel: string;
  onRename: (speakerId: string) => void;
  onQuote: (segmentText: string, speakerLabel: string) => void;
  onSeek: (seconds: number) => void;
}

/**
 * The transcript's rows. The sheet re-renders twice a second while the
 * recording plays (the playhead), and a long stage is hundreds of rows: kept
 * apart and memoised, a tick that stays inside the same line redraws nothing
 * here, and one that crosses into the next redraws those two rows only.
 */
const SegmentList = React.memo(function SegmentList({
  segments, activeIndex, query, isHost, speakerMap, speakerOrder, getSpeakerLabel, quoteLabel, onRename, onQuote, onSeek,
}: SegmentListProps) {
  // One label per speaker, not one lookup (and translation) per row.
  const labels = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of segments) if (!map.has(s.speaker)) map.set(s.speaker, getSpeakerLabel(s.speaker));
    return map;
  }, [segments, getSpeakerLabel]);
  return (
    <>
      {segments.map((segment, i) => (
        <SegmentRow
          key={i}
          segment={segment}
          speakerLabel={labels.get(segment.speaker) ?? ""}
          textColClass={SPEAKER_COLORS[(speakerOrder.get(segment.speaker) ?? 0) % SPEAKER_COLORS.length]}
          isActive={i === activeIndex}
          canRename={isHost && speakerMap?.[segment.speaker]?.type !== "ai"}
          query={query}
          quoteLabel={quoteLabel}
          onRename={onRename}
          onQuote={onQuote}
          onSeek={onSeek}
        />
      ))}
    </>
  );
});

export const StageTranscriptSheet: React.FC<Props> = ({ space, visible, onClose }) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  // A Modal draws outside the root view, so the theme's colour variables are
  // put back here or System Light paints white text on its light sheet.
  const themeVars = useThemeRootStyle();
  const privacyOptions = useMemo(
    () => [
      { label: `👁️ ${t("settings.public")}`, value: "public" },
      { label: `👥 ${t("communities.membersLabel")}`, value: "members" },
      { label: t("settings.private"), value: "private" },
    ],
    [t]
  );
  const languageOptions = useMemo(
    () => LANGUAGES.map((l) => (l.value === "original" ? { ...l, label: t("stages.originalLanguage") } : l)),
    [t],
  );
  const walletAddress = user?.walletAddress || user?.address || "";

  // Playback is the shared engine's (libs/stage-playback), the same one behind
  // the Recorded list and the stage card in the feed. This sheet used to run a
  // second player of its own, so opening it stopped whatever the list was
  // playing and started the same file again from zero.
  const playback = useStagePlayback();
  const isThisLoaded = !!space && playback.spaceId === space.id;
  const playheadSec = isThisLoaded ? playback.position : 0;

  // Transcript state
  const [transcript, setTranscript] = useState<StageTranscript | null>(null);
  const [isTranscriptLoading, setIsTranscriptLoading] = useState(false);
  const [isRequestingTranscribe, setIsRequestingTranscribe] = useState(false);
  const [hasRetriedLegacy, setHasRetriedLegacy] = useState(false);

  // Translation state
  const selectedAudio = useStageRecordingLanguage(space?.id);
  const language = selectedAudio.language;
  const setLanguage = (value: string) => { if (space) setStageRecordingLanguage(space.id, value); };
  const translationKey = useRef('');
  const [translationLanguage, setTranslationLanguage] = useState('');
  const [translation, setTranslation] = useState<{
    status: "processing" | "ready" | "failed";
    segments: Segment[];
    summary: string | null;
    chapters: Chapter[];
    error: string | null;
  } | null>(null);
  const [isTranslationLoading, setIsTranslationLoading] = useState(false);

  // UI filters & editing states
  const [searchQuery, setSearchQuery] = useSurfaceDraft("components/Stages/StageTranscriptSheet.tsx:searchQuery", "");
  const [renamingSpeaker, setRenamingSpeaker] = useState<string | null>(null);
  const [renameText, setRenameText] = useSurfaceDraft("components/Stages/StageTranscriptSheet.tsx:renameText", "");

  const stageId = space?.id;
  // The translation cache keys on the transcript row, not the stage — one
  // store now serves stages and videos alike.
  const transcriptId = (transcript as any)?.id ?? null;
  translationKey.current = `${transcriptId}:${language}`;
  const dubLanguage = language !== 'original' && language !== transcript?.source_language ? language : null;
  const replayDub = { ready: selectedAudio.status === 'ready' || selectedAudio.status === 'original', failed: selectedAudio.status === 'failed' };
  const isHost =
    !!walletAddress &&
    !!space?.host_wallet_address &&
    walletAddress.toLowerCase() === space.host_wallet_address.toLowerCase();

  // Load transcription status
  const fetchTranscript = useCallback(async () => {
    if (!stageId) return;
    setIsTranscriptLoading(true);
    try {
      // Stage and video transcripts share one table now. The columns are
      // aliased back to the names this sheet has always used, so only the
      // query moved.
      const read = () => supabase
        .from("transcripts")
        .select(
          // full_text is left out: nothing here reads it, and it repeats every segment's words.
          "id, stage_id:source_ref, status, source_language:source_lang, segments, " +
            "speaker_map, speaker_overrides, summary, chapters, summary_status, " +
            "privacy:visibility, attempts, error",
        )
        .eq("source_kind", "stage")
        .eq("source_ref", stageId);
      let { data, error } = await read().maybeSingle();
      // A transcript the host made private shows up only for the host, so ask
      // again as this wallet. Public ones never wait for a signature.
      if (!error && !data && walletAddress) {
        ({ data, error } = await withWalletHeader(read(), walletAddress).maybeSingle());
      }

      if (error) throw error;
      setTranscript(data as StageTranscript | null);
    } catch (e) {
      console.warn("Failed to fetch transcript", e);
    } finally {
      setIsTranscriptLoading(false);
    }
  }, [stageId, walletAddress]);

  // Load translation cache
  const fetchTranslation = useCallback(async () => {
    const key = `${transcriptId}:${language}`;
    if (!transcriptId || language === "original") {
      setTranslation(null);
      return;
    }
    setIsTranslationLoading(true);
    try {
      const { data, error } = await supabase
        .from("transcript_translations")
        .select("status, segments, summary, chapters, error")
        .eq("transcript_id", transcriptId)
        .eq("language", language)
        .maybeSingle();

      if (error) throw error;
      if (translationKey.current === key) {
        setTranslation(data as any);
        setTranslationLanguage(language);
      }
    } catch (e) {
      console.warn("Failed to fetch translation", e);
    } finally {
      setIsTranslationLoading(false);
    }
  }, [transcriptId, language]);

  /**
   * Languages already asked for in this session.
   *
   * The cache lookup below returns null when nothing is stored yet, and stays
   * null until the edge function writes its row — which is not immediate. The
   * effect that calls this reacts to exactly that null, so without a record of
   * what has been asked for it would invoke the function again on every pass.
   */
  const requestedRef = useRef<Set<string>>(new Set());

  // Handle requesting translation edge function
  const triggerTranslation = useCallback(async () => {
    if (!transcriptId || language === "original" || transcript?.status !== "ready") return;
    if (translation?.status === "ready" || translation?.status === "processing") return;
    if (!hasAiConsent()) return;

    const requestKey = `${transcriptId}:${language}`;
    if (requestedRef.current.has(requestKey)) return;
    requestedRef.current.add(requestKey);

    try {
      // A language somebody already asked for — on any client — is a row read
      // from the shared cache rather than a second bill.
      await supabase.functions.invoke("translate-transcript", {
        body: { transcriptId, lang: language },
      });
      // Refetch after invoking
      fetchTranslation();
    } catch (e) {
      console.warn("Translate function invoke failed", e);
    }
  }, [transcriptId, language, transcript?.status, translation, fetchTranslation]);

  // Request transcription trigger
  const handleTranscribe = useCallback(async (silent = false, force = false) => {
    if (!stageId) return;
    // Sends the recording to an AI provider: a tap asks, the automatic start never does.
    if (!hasAiConsent() && (silent || !(await ensureAiConsent()))) return;
    setIsRequestingTranscribe(true);
    try {
      const { error } = await supabase.functions.invoke("transcribe", {
        body: { kind: "stage", ref: stageId, action: "start", force },
      });
      if (error) throw error;
      if (!silent) toastSuccess(t("transcript.starting"));
      fetchTranscript();
    } catch (e) {
      if (!silent) toastError(e, t("transcript.startFailed"));
    } finally {
      setIsRequestingTranscribe(false);
    }
  }, [stageId, fetchTranscript]);

  /**
   * A chapter or a transcript line is a timestamp, so tapping one jumps there —
   * starting the recording if it was not already the one loaded. Recordings
   * whose container carries no index cannot be seeked at all (see
   * libs/stage-playback); the lines stay tappable and simply start playback,
   * because refusing the tap outright reads as a dead transcript.
   */
  const seekTo = useCallback(
    (seconds: number) => {
      if (!space) return;
      seekStageRecordingToTime(space, seconds);
    },
    [space],
  );

  // Closing the sheet resets what belongs to the sheet. Playback is no longer
  // one of those things: a recording carried out to the corner player keeps
  // going, and StageRecordingPlayer's own unmount stops one that was not.
  useEffect(() => {
    if (!visible) {
      setTranscript(null);
      setTranslation(null);
      setSearchQuery.initialize("");
      setRenamingSpeaker(null);
      setHasRetriedLegacy(false);
    } else {
      fetchTranscript();
    }
  }, [visible, space?.recording_url, fetchTranscript, setSearchQuery]);

  // Realtime subscriptions
  useEffect(() => {
    if (!visible || !stageId) return;

    const transcriptChan = supabase
      .channel(`mobile-stage-transcript-${stageId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "transcripts",
          filter: `source_ref=eq.${stageId}`,
        },
        () => {
          fetchTranscript();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "transcript_translations",
          filter: `transcript_id=eq.${transcriptId ?? stageId}`,
        },
        () => {
          fetchTranslation();
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          fetchTranscript();
          fetchTranslation();
        }
      });

    return () => {
      supabase.removeChannel(transcriptChan);
    };
  }, [visible, stageId, fetchTranscript, fetchTranslation]);

  // Trigger translation when selection changes
  useEffect(() => {
    if (language !== "original" && visible) {
      fetchTranslation();
    }
  }, [language, visible, fetchTranslation]);

  // Ask for a translation once the cache lookup comes back empty.
  //
  // This tested `translation === undefined`, which never happens: the state is
  // typed `... | null`, starts as null, and every path that writes it stores
  // either a row or null — maybeSingle() returns null for "no such row". So
  // the condition was unreachable and the edge function was never invoked.
  // Picking a language showed a permanent empty transcript, and because the
  // request is what other clients' cached rows come from, nobody could ever
  // populate one from the phone.
  //
  // Waiting for the lookup to finish keeps this from firing before we know
  // whether a translation already exists.
  useEffect(() => {
    if (visible && language !== "original" && !translation && !isTranslationLoading) {
      triggerTranslation();
    }
  }, [visible, language, translation, isTranslationLoading, triggerTranslation]);

  // Auto-transcribe legacy or missing transcripts
  useEffect(() => {
    if (!visible || !stageId || !space?.recording_url || isTranscriptLoading) return;
    if (transcript === null) {
      handleTranscribe(true, false);
      return;
    }
    if (transcript && transcript.status === "failed") {
      handleTranscribe(true, false);
      return;
    }
    // Retry if speakers mapping is missing
    const hasMap = transcript.speaker_map && Object.keys(transcript.speaker_map).length > 0;
    if (transcript.status === "ready" && !hasMap && !hasRetriedLegacy) {
      setHasRetriedLegacy(true);
      handleTranscribe(true, true);
    }
  }, [visible, stageId, transcript, space?.recording_url, isTranscriptLoading, hasRetriedLegacy, handleTranscribe]);

  // Derived variables
  const status = transcript?.status || "pending";
  const useTranslated = language !== "original" && translationLanguage === language && translation?.status === "ready";
  const segments: Segment[] = useTranslated
    ? translation!.segments
    : transcript?.segments || [];
  const summary: string | null = useTranslated ? translation!.summary : transcript?.summary || null;
  const chapters: Chapter[] = useTranslated ? translation!.chapters || [] : transcript?.chapters || [];
  const overrides = transcript?.speaker_overrides || NO_OVERRIDES;

  const fallbackSpeakerMap = useMemo(() => {
    const map = new Map<string, number>();
    segments.forEach((s) => {
      if (!map.has(s.speaker)) {
        map.set(s.speaker, map.size);
      }
    });
    return map;
  }, [segments]);

  const filteredSegments = useMemo(() => {
    if (!searchQuery.trim()) return segments;
    const q = searchQuery.toLowerCase();
    return segments.filter((s) => s.text.toLowerCase().includes(q));
  }, [segments, searchQuery]);

  const getSpeakerLabel = useCallback(
    (speakerId: string): string => {
      const ov = overrides[speakerId];
      if (ov?.username) return `@${ov.username}`;
      const entry = transcript?.speaker_map?.[speakerId];
      if (entry?.type === "ai") return entry.label || t("stages.aiVoice");
      if (entry?.type === "user" && entry.wallet) {
        return someone();
      }
      const idx = fallbackSpeakerMap.get(speakerId) ?? 0;
      return t("stages.speakerN", { n: idx + 1 });
    },
    [overrides, transcript?.speaker_map, fallbackSpeakerMap, t]
  );

  const activeSegmentIndex = useMemo(() => {
    if (!isThisLoaded) return -1;
    return segments.findIndex(
      (s) => playheadSec >= s.start && playheadSec < (s.end || s.start + 2),
    );
  }, [segments, playheadSec, isThisLoaded]);

  // Actions
  const handleCopy = () => {
    const formatted = formatTxt(segments, getSpeakerLabel);
    copyToClipboard(formatted);
    toastSuccess(t("transcript.copied"));
  };

  // Save as a file, like web's .txt / .srt download. iOS shares the file
  // itself (Save to Files, AirDrop); Android's share sheet takes text.
  const saveAs = async (ext: "txt" | "srt") => {
    const body = ext === "srt" ? formatSrt(segments, getSpeakerLabel) : formatTxt(segments, getSpeakerLabel);
    const name = `${(space?.title || "stage").replace(/[^\w\- ]+/g, "").trim().slice(0, 60) || "stage"}.${ext}`;
    try {
      if (Platform.OS === "ios" && FileSystem.cacheDirectory) {
        const uri = `${FileSystem.cacheDirectory}${name}`;
        await FileSystem.writeAsStringAsync(uri, body);
        await Share.share({ url: uri, title: name });
      } else {
        await Share.share({ message: body, title: name });
      }
    } catch {
      /* dismissed */
    }
  };
  const handleDownload = () => {
    Alert.alert(t("settings.download"), undefined, [
      { text: ".txt", onPress: () => void saveAs("txt") },
      { text: ".srt", onPress: () => void saveAs("srt") },
      { text: t("common.cancel"), style: "cancel" },
    ]);
  };

  const handleShare = () => {
    // The stage's own link (dehub.io/stages/<n>). A bare uuid after /stages
    // opened the hub instead of the stage in the app.
    const url = space ? ShareLinks.stage(space) : `https://riftn.com/stage/${stageId}`;
    shareWithRef({
      message: `${t("stages.transcriptShare", { title: space?.title || t("stages.audioStage") })}\n\n${t("stages.transcriptLink", { url })}`,
      title: space?.title || t("stages.audioStageTranscript"),
    }, undefined, "stage").catch(() => {});
  };

  const handleQuote = (segmentText: string, speakerLabel: string) => {
    const quote = `> "${segmentText}"\n${t("stages.quoteOnStage", { speaker: speakerLabel, title: space?.title || t("stages.audioStage") })}`;
    copyToClipboard(quote);
    toastSuccess(t("transcript.quoteCopied"));
  };

  // Host operations
  const setPrivacy = async (next: "public" | "members" | "private") => {
    if (!stageId) return;
    // Signed as the host, and checked for a row: a refused write comes back as
    // no rows and no error.
    const { data: saved, error } = await withWalletHeader(
      supabase
        .from("transcripts")
        .update({ visibility: next })
        .eq("source_kind", "stage")
        .eq("source_ref", stageId)
        .select("source_ref"),
      walletAddress,
    );

    if (error || !saved?.length) {
      toastError(error, t("transcript.privacyFailed"));
    } else {
      toastSuccess(
        t("transcript.privacySet", {
          value: privacyOptions.find((o) => o.value === next)?.label ?? next,
        })
      );
      fetchTranscript();
    }
  };

  const saveRename = async () => {
    if (!renamingSpeaker || !transcript) return;
    const username = renameText.trim().replace(/^@/, "");
    const nextOverrides = { ...overrides };
    if (username) {
      nextOverrides[renamingSpeaker] = { username };
    } else {
      delete nextOverrides[renamingSpeaker];
    }

    const { data: saved, error } = await withWalletHeader(
      supabase
        .from("transcripts")
        .update({ speaker_overrides: nextOverrides as any })
        .eq("source_kind", "stage")
        .eq("source_ref", stageId!)
        .select("source_ref"),
      walletAddress,
    );

    if (error || !saved?.length) {
      toastError(error, t("transcript.labelFailed"));
    } else {
      toastSuccess(t("transcript.speakerRenamed"));
      setRenamingSpeaker(null);
      fetchTranscript();
    }
  };

  // The rename row stays open until the write lands, so without a mark the
  // Save button looks inert for the whole round trip.
  const { pending: isSavingRename, run: runSaveRename } = usePendingAction(saveRename);

  const openRenamePrompt = (speakerId: string) => {
    setRenamingSpeaker(speakerId);
    setRenameText(overrides[speakerId]?.username || "");
  };

  // The rows are memoised, so they get handlers that never change identity and
  // read the latest closures through a ref.
  const rowActions = useRef({ openRenamePrompt, handleQuote });
  rowActions.current = { openRenamePrompt, handleQuote };
  const renameSpeaker = useCallback((speakerId: string) => rowActions.current.openRenamePrompt(speakerId), []);
  const quoteSegment = useCallback(
    (segmentText: string, speakerLabel: string) => rowActions.current.handleQuote(segmentText, speakerLabel),
    [],
  );

  // No early return: GlassModal stays mounted so the sheet slides away on close.

  return (
    // A fixed height, not just a ceiling: everything inside is flex-1, and a
    // flex-1 column in a panel with no height of its own measures 0, so the
    // sheet opened as a thin strip stuck to the bottom of the screen.
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" dragFromContent maxHeight="90%" panelHeight="90%">
      <View className="flex-1 w-full rounded-t-3xl p-4 relative" style={themeVars}>
        {/* Header */}
        <View className="flex-row items-center justify-between border-b border-white/10 pb-3 mb-3">
          <View className="flex-row items-center gap-2">
            <Icon name="FileText" size={20} color="#D4D4D8" />
            <View>
              <Text style={{ color: "#FFFFFF" }} className="font-bold text-base" numberOfLines={1}>{t("transcript.title")}</Text>
              {space?.title && (
                <Text style={{ color: "#A6A9AC" }} className="text-xs" numberOfLines={1}>
                  {space.title}
                </Text>
              )}
            </View>
          </View>
          <View className="flex-row items-center gap-2">
            {isHost && transcript && (
              <View className="w-28 mr-1">
                <Dropdown
                  options={privacyOptions}
                  value={transcript.privacy}
                  onChange={(val) => setPrivacy(val as any)}
                />
              </View>
            )}
            <TouchableOpacity
              onPress={onClose}
              hitSlop={8}
              className="w-8 h-8 rounded-xl bg-white/10 items-center justify-center"
              accessibilityRole="button"
              accessibilityLabel={t("common.close")}
            >
              <Icon name="X" size={16} color="#A6A9AC" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Loading / Status overlay */}
        {isTranscriptLoading && !transcript ? (
          <View className="flex-1 items-center justify-center py-20 gap-3">
            <DeHubLoader size={56} />
            <Text style={{ color: "#A6A9AC" }} className="text-sm">{t("transcript.loading")}</Text>
          </View>
        ) : !space?.recording_url ? (
          <View className="flex-1 items-center justify-center py-20 gap-3">
            <Icon name="FileText" size={40} color="rgba(255,255,255,0.2)" />
            <Text style={{ color: "#A6A9AC" }} className="text-sm">{t("transcript.noRecording")}</Text>
          </View>
        ) : status === "pending" || status === "processing" ? (
          <View className="flex-1 items-center justify-center py-20 gap-3">
            <DeHubLoader size={56} />
            <Text style={{ color: "#FFFFFF" }} className="font-semibold">{t("transcript.generating")}</Text>
            <Text style={{ color: "#A6A9AC" }} className="text-xs text-center px-6">
              {t("transcript.generatingHint")}
            </Text>
          </View>
        ) : status === "failed" ? (
          <View className="flex-1 items-center justify-center py-20 gap-4">
            <Icon name="RefreshCw" size={32} color="#F4F4F5" />
            <Text style={{ color: "#A6A9AC" }} className="text-sm">{t("transcript.failed")}</Text>
            {transcript?.error && <Text style={{ color: "#E4E4E7" }} className="text-xs px-6 text-center">{transcript.error}</Text>}
            <TouchableOpacity
              onPress={() => handleTranscribe(false, true)}
              disabled={isRequestingTranscribe}
              className="px-4 py-2 bg-white/10 rounded-xl border border-white/15 flex-row items-center gap-2"
            >
              {isRequestingTranscribe ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={{ color: "#FFFFFF" }} className="text-xs font-semibold">{t("transcript.retry")}</Text>
              )}
            </TouchableOpacity>
          </View>
        ) : (
          <View className="flex-1">
            {/* The same player as the Recorded list and the feed card, on the
                same audio — opening this sheet over a playing recording now
                picks it up where it is instead of restarting it. */}
            {!!space && (
              <View className="mb-3">
                <StageRecordingPlayer
                  playbackDisabled={!replayDub.ready}
                  spaceId={space.id}
                  recordingUrl={space.recording_url}
                  title={space.title}
                  startedAt={space.started_at}
                  endedAt={space.ended_at}
                />
              </View>
            )}
            {!!dubLanguage && <Text accessibilityRole="text" className="text-xs text-theme-neutrals-400 mb-2">
              {t(replayDub.ready ? 'dub.dubbed' : replayDub.failed ? 'dub.noVoice' : 'dub.preparing')}
            </Text>}

            {/* AI Summary and chapters panel */}
            {(summary || chapters.length > 0 || transcript?.summary_status === "processing") && (
              <View className="bg-white/5 border border-white/10 rounded-xl p-3 mb-3 gap-2">
                <View className="flex-row items-center gap-2">
                  <Icon name="Sparkles" size={13} color="#D4D4D8" />
                  <Text className="text-purple-300 font-bold text-xs uppercase tracking-wider">{t("stages.aiSummary")}</Text>
                  {transcript?.summary_status === "processing" && (
                    <Text className="text-[10px] text-zinc-400 font-medium italic">{t("stages.generatingSummary")}</Text>
                  )}
                </View>
                {summary ? (
                  <Text style={{ color: "#E4E4E7" }} className="text-xs leading-relaxed">{summary}</Text>
                ) : null}
                {chapters.length > 0 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-row gap-2 mt-1">
                    {chapters.map((chapter, i) => (
                      <TouchableOpacity
                        key={i}
                        onPress={() => seekTo(chapter.start)}
                        className="px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/15 flex-row items-center mr-2"
                      >
                        <Text className="text-purple-300 font-mono text-[10px] mr-1.5">
                          {formatTimestamp(chapter.start)}
                        </Text>
                        <Text style={{ color: "#FFFFFF" }} className="text-[11px] font-medium">{chapter.title}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                ) : null}
              </View>
            )}

            {/* Toolbar: Search, then Language & Actions */}
            <View className="flex-row items-center mb-2">
              {/* Search bar */}
              <View className="flex-1 flex-row items-center bg-white/5 border border-white/10 rounded-xl h-10 px-2.5">
                <Icon name="Search" size={14} color="#A6A9AC" />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder={t("transcript.searchPlaceholder")}
                  placeholderTextColor="#8B8D90"
                  className="flex-1 ml-2 text-white text-xs"
                  style={FIELD_TEXT}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setSearchQuery.complete(searchQuery, "")}>
                    <Icon name="X" size={12} color="#A6A9AC" />
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* Language and actions on their own row: five controls side by
                side left the search box a few letters wide on a phone. */}
            <View className="flex-row items-center gap-2 mb-3">
              {/* Language Selector */}
              <View className="flex-1">
                <Dropdown
                  options={languageOptions}
                  value={language}
                  onChange={(value) => { setTranslation(null); setTranslationLanguage(''); setLanguage(value); }}
                  placeholder={t("settings.language")}
                />
              </View>

              {/* Toolbar Buttons */}
              <TouchableOpacity
                onPress={handleCopy}
                className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 items-center justify-center"
              >
                <Icon name="Copy" size={16} color="#fff" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleDownload}
                disabled={segments.length === 0}
                className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 items-center justify-center"
                accessibilityRole="button"
                accessibilityLabel={t("settings.download")}
              >
                <Icon name="Download" size={16} color="#fff" />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleShare}
                className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 items-center justify-center"
              >
                <Icon name="Share2" size={16} color="#fff" />
              </TouchableOpacity>
            </View>

            {/* Loading/Error for Translation */}
            {language !== "original" && translation?.status === "processing" && (
              <View className="flex-row items-center gap-2 mb-2 ml-1">
                <ActivityIndicator size="small" color="#D4D4D8" />
                <Text className="text-xs text-purple-300 italic">{t("transcript.translating")}</Text>
              </View>
            )}
            {language !== "original" && translation?.status === "failed" && (
              <Text style={{ color: "#E4E4E7" }} className="text-xs mb-2 ml-1">{t("transcript.translationFailed")}</Text>
            )}

            {/* Transcript scrollable segments list */}
            <SheetScrollView className="flex-1 pr-1" showsVerticalScrollIndicator={false}>
              {transcript?.source_language && language === "original" && (
                <Text className="text-[10px] text-zinc-400 font-semibold uppercase tracking-wider mb-2 ml-1">
                  {t("transcript.detectedLanguage", { lang: transcript.source_language })}
                </Text>
              )}
              {filteredSegments.length > 0 ? (
                <SegmentList
                  segments={filteredSegments}
                  activeIndex={activeSegmentIndex}
                  query={searchQuery}
                  isHost={isHost}
                  speakerMap={transcript?.speaker_map}
                  speakerOrder={fallbackSpeakerMap}
                  getSpeakerLabel={getSpeakerLabel}
                  quoteLabel={t("transcript.quote")}
                  onRename={renameSpeaker}
                  onQuote={quoteSegment}
                  onSeek={seekTo}
                />
              ) : (
                <View className="py-12 items-center justify-center">
                  <Text className="text-zinc-400 text-sm">
                    {searchQuery ? t("stages.noMatchingSegments") : t("stages.noSegments")}
                  </Text>
                </View>
              )}
            </SheetScrollView>
          </View>
        )}

        {/* Rename Speaker Overlay Popover */}
        {renamingSpeaker && (
          <View
            style={StyleSheet.absoluteFillObject}
            className="dark-surface bg-black/70 items-center justify-center p-4 z-50 rounded-xl"
          >
            <View
              className="border border-white/10 rounded-xl p-4 w-full max-w-xs shadow-2xl"
              style={{ backgroundColor: "#0C0C0E" }}
            >
              <Text className="text-white font-bold text-sm mb-1">{t("transcript.renameSpeaker")}</Text>
              <Text className="text-theme-neutrals-400 text-[11px] mb-3">{t("transcript.renameHint")}</Text>
              <TextInput
                value={renameText}
                onChangeText={setRenameText}
                placeholder={t("transcript.speakerPlaceholder")}
                placeholderTextColor="#8B8D90"
                className="dark-surface bg-black/50 border border-white/10 rounded-xl h-10 px-3 text-white text-xs mb-4"
                autoFocus
              />
              <View className="flex-row justify-end gap-2">
                <TouchableOpacity
                  onPress={() => setRenamingSpeaker(null)}
                  className="px-3.5 py-2 rounded-xl bg-white/10 border border-white/15"
                >
                  <Text className="text-white text-xs font-semibold">{t("common.cancel")}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => void runSaveRename()}
                  disabled={isSavingRename}
                  className="px-4 py-2 rounded-xl bg-purple-600 flex-row items-center gap-1.5"
                >
                  {isSavingRename && <ButtonLoader size={14} />}
                  <Text className="text-white text-xs font-semibold">{t("common.save")}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}
      </View>
    </GlassModal>
  );
};
