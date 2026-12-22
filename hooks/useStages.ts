import { stageRoomLabel } from '../i18n/stage-room-copy';
import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { newStageChannelName } from "../libs/stage-radio-show";
import { AppState, Platform, PermissionsAndroid } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import createAgoraRtcEngine, {
  type IRtcEngine,
  type IRtcEngineEventHandler,
  type RtcConnection,
  ChannelProfileType,
  ClientRoleType,
  UserOfflineReasonType,
  type ChannelMediaOptions,
  AudioEffectPreset,
  RemoteVideoState,
  type RemoteVideoStateReason,
  VideoStreamType,
  ConnectionStateType,
  ConnectionChangedReasonType,
  AudioMixingStateType,
} from "react-native-agora";
import { supabase, fetchAgoraToken } from "../services/supabase";
import { AGORA_APP_ID } from "../config/agora.config";
import { useAuth } from "../context/AuthContext";
import { createLogger } from "../libs/logger";
import i18n, { t } from "i18next";
import { toastError, toastInfo, toastLoading, toastSuccess, dismissToast } from "../libs/toast";
import { persistableAvatar } from "../libs/misc";
import env from "../config/env";
import { getAuthToken } from "../libs/auth.utils";
import { storageWalletHeaders } from '../libs/storage-upload';
import { dehubAuthHeaders } from "../services/ai.service";
import { withWalletHeader } from "../libs/supabase-wallet-client";
import { deleteStageRecordings } from "../libs/stage-recording-delete";
import { largestStoredBytes, strandedRecordingStep } from "../libs/stage-recording-keep";
import { openStagesHub } from "../libs/openStagesHub";
import { watchStages, type StageChange } from "../libs/stage-broadcast";
import { useFrontRow } from './useSuperpowers';
import { askToEndStage } from "../components/Stages/confirmEndStage";
import { setStageLevel } from "../libs/stage-level";
import { noteCrowdReaction } from "../libs/stage-crowd-energy";
import { ensureAiConsent, hasAiConsent } from "../libs/ai-consent";
import { personName } from "../libs/person-name";
import { useStageCaptionPublisher } from "./useStageCaptionPublisher";

/** The "Reconnecting" toast on screen, so the next connection state can clear it. */
let stageConnectionToast: string | number | null = null;
const clearStageConnectionToast = () => {
  if (stageConnectionToast !== null) dismissToast(stageConnectionToast);
  stageConnectionToast = null;
};

const log = createLogger("useStages");

/**
 * Stage recordings are AAC in an ADTS elementary stream — the only compressed
 * shape Agora's recorder can write (`encode: true`; the alternative is raw
 * WAV, which for a half-hour stage is ~100 MB off a phone). It is not an MP4,
 * so the extension and the Content-Type both have to say AAC. Three consumers
 * read them and none of them should have to sniff: `finalize-stage-recording`
 * remuxes the stream into a seekable MP4 and hands it on to the speech
 * service, dehubweb plays the object URL in a plain `<audio>`, and
 * `libs/stage-playback` feeds it to ExoPlayer.
 */
const RECORDING_EXT = "aac";
const RECORDING_MIME = "audio/aac";
const RECORDING_OBJECT = `recording.${RECORDING_EXT}`;

/** A host's recording file on the phone: stage_<stage id>_<started at>.aac */
const STAGE_RECORDING_FILE = new RegExp(`^stage_([0-9a-f-]{36})_(\\d+)\\.${RECORDING_EXT}$`, "i");
/** Recording files older than this belong to a stage nobody is coming back to. */
const STRANDED_RECORDING_MAX_AGE_MS = 48 * 60 * 60 * 1000;

/** Every recording file on the phone for one stage, oldest first. */
async function stageRecordingFiles(spaceId: string): Promise<string[]> {
  const dir = FileSystem.cacheDirectory;
  if (!dir) return [];
  const found: { path: string; at: number }[] = [];
  for (const name of await FileSystem.readDirectoryAsync(dir)) {
    const match = STAGE_RECORDING_FILE.exec(name);
    if (match && match[1].toLowerCase() === spaceId.toLowerCase()) {
      found.push({ path: `${dir}${name}`, at: Number(match[2]) });
    }
  }
  return found.sort((a, b) => a.at - b.at).map((file) => file.path);
}

/** Every column AudioSpace declares; the stage lists never need the rest. */
const SPACE_COLUMNS =
  "id,host_wallet_address,host_username,host_avatar,title,description,status,channel_name," +
  "listener_count,speaker_count,started_at,ended_at,created_at,recording_url,scheduled_at," +
  "cover_image_url,short_id,entry_locked,topic";

/** Trailing debounce on list refreshes driven by realtime status changes. */
const SPACES_REFRESH_DEBOUNCE_MS = 2000;

export interface AudioSpace {
  entry_locked?: boolean;
  topic?: string | null;
  id: string;
  host_wallet_address: string;
  host_username?: string | null;
  host_avatar?: string | null;
  title: string;
  description?: string | null;
  /**
   * `scheduled` is a stage announced ahead of time — the row exists and is
   * shareable, but no Agora channel has been opened. It becomes `live` when
   * the host starts it.
   */
  status: "scheduled" | "live" | "ended";
  channel_name: string;
  listener_count: number;
  speaker_count: number;
  started_at: string;
  ended_at?: string | null;
  /** Last time a host or speaker was heard; silent 30 minutes auto-ends the stage. */
  last_speech_at?: string | null;
  created_at: string;
  recording_url?: string | null;
  /** Intended start time — set only on `scheduled` stages. */
  scheduled_at?: string | null;
  /** Optional cover graphic, backing the announcement card and the live room. */
  cover_image_url?: string | null;
  /**
   * Short share id backing dehub.io/stages/:n. Nullable because a row created
   * before the column existed never got one, and those still share by uuid.
   */
  short_id?: number | null;
}

/** What the schedule form collects. */
export interface ScheduleSpaceInput {
  title: string;
  description?: string;
  /** ISO timestamp for the intended start. */
  scheduledAt: string;
  /** Public URL of an already-uploaded cover graphic. */
  coverImageUrl?: string | null;
  /** A radio show: music first, listed in Explore's Radio row. */
  radio?: boolean;
}

export type SpaceRole = "host" | "speaker" | "listener";

export interface SpaceParticipant {
  id: string;
  space_id: string;
  wallet_address: string;
  username?: string | null;
  avatar?: string | null;
  role: SpaceRole;
  is_muted: boolean;
  hand_raised: boolean;
  joined_at: string;
  left_at?: string | null;
}

export interface RaiseHandRequest {
  id: string;
  space_id: string;
  wallet_address: string;
  username?: string | null;
  avatar?: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  resolved_at?: string | null;
}

export interface FloatingReaction {
  id: number;
  emoji: string;
  x: number;
  /** Who sent it, lowercased, so the room can show it on their avatar (web does). */
  wallet?: string;
}

export interface TtsVoice {
  voice_id: string;
  name: string;
  labels: Record<string, string>;
  preview_url?: string | null;
}

export const VOICE_EFFECTS = [
  { id: "none",     emoji: "🎙️", name: "Normal"   },
  { id: "deep",     emoji: "🔊", name: "Deep"      },
  { id: "chipmunk", emoji: "🐿️", name: "Chipmunk"  },
  { id: "robot",    emoji: "🤖", name: "Robot"     },
  { id: "echo",     emoji: "🏔️", name: "Echo"      },
  { id: "radio",    emoji: "📻", name: "Radio"     },
] as const;

export interface Segment {
  speaker: string;
  text: string;
  start: number;
  end: number;
}

export interface Chapter {
  title: string;
  start: number;
  end: number;
}

export interface SpeakerMapEntry {
  type: "ai" | "user" | "unknown";
  label?: string;
  source?: string;
  wallet?: string;
}

export interface SpeakerOverride {
  username?: string;
  wallet?: string;
}

export interface StageTranscript {
  id: string;
  stage_id: string;
  /** 'empty' is a finished run that found no speech — its own state so it can
   *  be retried and does not render as a working transcript with nothing in it. */
  status: "pending" | "processing" | "ready" | "empty" | "failed";
  source_language: string | null;
  full_text: string | null;
  segments: Segment[];
  speaker_map: Record<string, SpeakerMapEntry> | null;
  speaker_overrides: Record<string, SpeakerOverride> | null;
  summary: string | null;
  chapters: Chapter[] | null;
  summary_status: "pending" | "processing" | "ready" | "skipped" | "failed";
  privacy: "public" | "members" | "private";
  /** How many transcription runs this row has spent. Past five, asking again
   *  produces nothing but a spinner. */
  attempts?: number;
  error: string | null;
  created_at: string;
}


export interface UseStagesReturn {
  liveSpaces: AudioSpace[];
  pastSpaces: AudioSpace[];
  scheduledSpaces: AudioSpace[];
  currentSpace: AudioSpace | null;
  participants: SpaceParticipant[];
  handRequests: RaiseHandRequest[];
  isLoading: boolean;
  isConnected: boolean;
  isMuted: boolean;
  myRole: SpaceRole | null;
  hasRaisedHand: boolean;
  isModalOpen: boolean;
  initialModalView: "browse" | "create" | "live";
  floatingReactions: FloatingReaction[];
  voiceEffect: string;
  ttsVoices: TtsVoice[];
  isTtsVoicesLoading: boolean;
  isTtsGenerating: boolean;
  isRecording: boolean;
  activeSpeakerUids: number[];
  /** Audio seat number -> wallet, for the people who have announced theirs. */
  seatWallets: Record<string, string>;
  /**
   * Agora uid of whoever is sharing a screen into this stage, or null. A web
   * host publishes it; this app only ever watches — see joinStageChannel.
   */
  screenShareUid: number | null;
  transcript: StageTranscript | null;
  isTranscriptLoading: boolean;
  openModal: (view?: "browse" | "create" | "live") => void;
  closeModal: () => void;
  createSpace: (title: string, description?: string, coverImageUrl?: string | null, options?: { radio?: boolean }) => Promise<AudioSpace | null>;
  scheduleSpace: (input: ScheduleSpaceInput) => Promise<AudioSpace | null>;
  startScheduledSpace: (spaceId: string) => Promise<boolean>;
  cancelScheduledSpace: (spaceId: string) => Promise<boolean>;
  /** Host-only: delete an ended stage's row and its recording file, if any. */
  deleteEndedSpace: (space: AudioSpace) => Promise<boolean>;
  joinSpace: (spaceId: string) => Promise<boolean>;
  /**
   * Listen to a live stage without an account — matches dehubweb's
   * `guestListen()`. Subscriber-only Agora token (the edge function accepts
   * one with no auth), no `space_participants` row, no headcount bump.
   * `myRole` stays null so every speak/raise-hand control (gated on
   * "host"/"speaker"/"listener") stays hidden for a guest automatically.
   */
  guestListenSpace: (spaceId: string) => Promise<boolean>;
  leaveSpace: () => Promise<void>;
  endSpace: () => Promise<void>;
  /**
   * Take a stage you host off the air without being in it — the way out of a
   * room whose host never managed to connect to it.
   */
  endStageById: (spaceId: string) => Promise<boolean>;
  toggleMute: () => void;
  raiseHand: () => Promise<void>;
  lowerHand: () => Promise<void>;
  approveSpeaker: (walletAddress: string) => Promise<void>;
  /** Turn a raised hand down without bringing the person up. */
  declineHand: (walletAddress: string) => Promise<void>;
  removeSpeaker: (walletAddress: string) => Promise<void>;
  inviteSpeaker: (walletAddress: string) => Promise<void>;
  sendReaction: (emoji: string) => void;
  dismissFloatingReaction: (id: number) => void;
  applyVoiceEffect: (effectId: string) => void;
  fetchTtsVoices: () => Promise<TtsVoice[]>;
  generateTts: (text: string, voiceId?: string) => Promise<boolean>;
  /** Pad currently playing through the channel, or null. */
  playingSoundId: string | null;
  /**
   * Play a soundboard clip into the Agora channel so everyone hears it, the
   * same route TTS takes. `id` is only an identity for the pressed-pad state.
   */
  playSoundEffect: (url: string, id: string) => Promise<void>;
  stopSoundEffect: () => void;
  fetchTranscript: (spaceId: string) => Promise<void>;
  refreshSpaces: () => Promise<void>;
}

/**
 * How long a scheduled stage stays on the upcoming shelf after its start time
 * passes. Hosts run late, and a stage vanishing from the list at the exact
 * minute it was due — while people are still arriving from the link — reads as
 * the feature being broken. Kept in step with dehubweb's StageContext.
 */
const SCHEDULED_GRACE_MS = 2 * 60 * 60 * 1000;

/**
 * Wallet equality, the way the rest of the stack does it — every RLS policy on
 * a stage table compares `lower(...)`, and so does dehubweb.
 */
export function sameWallet(a?: string | null, b?: string | null): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}

/**
 * Recount a room's headcounts from the participant rows themselves.
 *
 * This used to be a blind `listener_count + 1` on join and `- 1` on leave,
 * which drifts on every rejoin (the upsert collides, so no row is added but
 * the counter still moved) and on every crash-out (the decrement never runs).
 * Speakers were never counted at all, so promoting someone left the figure
 * stale until the next full refresh. dehubweb recounts on both edges for
 * exactly this reason; a count derived from the rows is self-healing, and both
 * clients now converge on the same number instead of fighting over it.
 */
async function recountSpace(spaceId: string): Promise<void> {
  try {
    // Through the RPC rather than counting and writing from here. Once
    // audio_spaces UPDATE is host-only, a listener writing these columns
    // directly is refused — and a listener arriving or leaving is exactly when
    // the count has to move. recount_space() is SECURITY DEFINER and derives
    // both figures server-side, so it hands out no privilege beyond these two
    // columns and there is no caller-supplied number to be wrong about.
    const { error } = await supabase.rpc("recount_space", { p_space_id: spaceId });
    if (!error) return;

    // The RPC does not exist until the staged migration is applied, and the
    // error comes back in the result object — shipping a build that depends on
    // it ahead of the DB would freeze every headcount this client touches,
    // exactly the regression web shipped and then hotfixed. Until the function
    // exists, recount inline the way this code did before the RPC; once the
    // migration lands, the RPC answers first and this path never runs again.
    const { count: listeners } = await supabase
      .from("space_participants")
      .select("*", { count: "exact", head: true })
      .eq("space_id", spaceId)
      .eq("role", "listener")
      .is("left_at", null);

    const { count: speakers } = await supabase
      .from("space_participants")
      .select("*", { count: "exact", head: true })
      .eq("space_id", spaceId)
      .in("role", ["host", "speaker"])
      .is("left_at", null);

    await supabase
      .from("audio_spaces")
      .update({ listener_count: listeners ?? 0, speaker_count: speakers ?? 1 })
      .eq("id", spaceId);
  } catch (err) {
    // A headcount is not worth failing a join or a leave over.
    log.error("Failed to recount stage participants:", err);
  }
}

/**
 * Put a stage row back after a launch that never made it on air.
 *
 * The row is flipped to `live` BEFORE the host is connected, because the
 * publisher-token gate reads it to decide who may speak. So this put-back is
 * the only thing keeping a failed launch off the air — and when it misses, the
 * room is stranded for good: it sits in the live list with a ghost seat in it,
 * the in-room End button is unreachable (you cannot get into a room you could
 * never connect to), and the auto-end trigger fires on a participant LEAVING,
 * which this participant never did.
 *
 * Hence the retry, and the complaint when it still does not land.
 */
async function rollbackStageStatus(
  spaceId: string,
  status: "ended" | "scheduled",
  wallet: string | null,
): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const { error } = await withWalletHeader(
      supabase.from("audio_spaces").update({ status }).eq("id", spaceId) as never,
      wallet,
    );
    if (!error) return;
    if (attempt === 1) {
      log.error("Stage left advertised as live after a failed launch:", { spaceId, status, error });
    }
  }
}

let stageEngineInstance: IRtcEngine | null = null;
let stageEngineInit = false;

function getStageEngine(): IRtcEngine {
  if (!stageEngineInstance) {
    stageEngineInstance = createAgoraRtcEngine();
  }
  return stageEngineInstance;
}

export function useStages(): UseStagesReturn {
  const [liveSpaces, setLiveSpaces] = useState<AudioSpace[]>([]);
  const [pastSpaces, setPastSpaces] = useState<AudioSpace[]>([]);
  const [scheduledSpaces, setScheduledSpaces] = useState<AudioSpace[]>([]);
  const [currentSpace, setCurrentSpace] = useState<AudioSpace | null>(null);
  const [participants, setParticipants] = useState<SpaceParticipant[]>([]);
  const [handRequests, setHandRequests] = useState<RaiseHandRequest[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [myRole, setMyRole] = useState<SpaceRole | null>(null);
  const [hasRaisedHand, setHasRaisedHand] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [voiceEffect, setVoiceEffect] = useState("none");
  const [playingSoundId, setPlayingSoundId] = useState<string | null>(null);
  const [ttsVoices, setTtsVoices] = useState<TtsVoice[]>([]);
  const [isTtsVoicesLoading, setIsTtsVoicesLoading] = useState(false);
  const [isTtsGenerating, setIsTtsGenerating] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [activeSpeakerUids, setActiveSpeakerUids] = useState<number[]>([]);
  const [screenShareUid, setScreenShareUid] = useState<number | null>(null);
  /** Audio seat number -> the person who announced it (see the seats channel). */
  const [seatWallets, setSeatWallets] = useState<Record<string, string>>({});
  const [transcript, setTranscript] = useState<StageTranscript | null>(null);
  const [isTranscriptLoading, setIsTranscriptLoading] = useState(false);

  const recordingPathRef = useRef<string | null>(null);
  /** A join or start in progress; a second tap must not start another. */
  const roomSwitchInFlightRef = useRef(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [initialModalView, setInitialModalView] = useState<"browse" | "create" | "live">("browse");

  const { user } = useAuth();
  const userAddress = user?.walletAddress || user?.address || "";

  const currentSpaceRef = useRef<AudioSpace | null>(null);
  useEffect(() => { currentSpaceRef.current = currentSpace; }, [currentSpace]);

  const myRoleRef = useRef<SpaceRole | null>(null);
  useEffect(() => { myRoleRef.current = myRole; }, [myRole]);

  const userAddressRef = useRef<string>("");
  useEffect(() => { userAddressRef.current = userAddress; }, [userAddress]);

  const hasRaisedHandRef = useRef(false);
  useEffect(() => { hasRaisedHandRef.current = hasRaisedHand; }, [hasRaisedHand]);
  const participantsRef = useRef<SpaceParticipant[]>([]);
  useEffect(() => { participantsRef.current = participants; }, [participants]);
  /** The audio seat this join was given, and the room it is in. A new pass for
   *  the same seat (taking the mic, a pass about to run out) sends it back. */
  const seatRef = useRef<{ channel: string; guest: boolean; uid: number; uidProof?: string } | null>(null);
  /** True between the connection dropping and coming back. */
  const reconnectingRef = useRef(false);

  /**
   * Every stage WRITE goes through this.
   *
   * The stage tables' write policies check `get_request_wallet_address()`,
   * which reads the `x-wallet-address` request header, and the plain supabase
   * client never sends it. Reads are `USING (true)` and need nothing; a write
   * that skips this is refused once the policies are tightened — and refused
   * SILENTLY, because a policy failure on an un-inspected update returns no
   * rows rather than throwing.
   *
   * Deliberately reads `userAddress` rather than the ref: this is only ever
   * called from inside a callback that already has the address in scope, and a
   * stale ref would sign a write for the previous account.
   */
  const signed = useCallback(
    <T,>(query: T): T => withWalletHeader(query as never, userAddress) as T,
    [userAddress],
  );

  // Stages with nobody talking for 30 minutes are ended server-side, so a
  // host/speaker who is audibly talking bumps `last_speech_at` — at most once
  // a minute here, and the RPC throttles again.
  const isMutedRef = useRef(true);
  useEffect(() => { isMutedRef.current = isMuted; }, [isMuted]);
  const lastSpeechTouchRef = useRef(0);
  const touchStageSpeech = useCallback(() => {
    const space = currentSpaceRef.current;
    const role = myRoleRef.current;
    if (!space || !role || role === "listener" || isMutedRef.current) return;
    const now = Date.now();
    if (now - lastSpeechTouchRef.current < 60_000) return;
    lastSpeechTouchRef.current = now;
    void (async () => {
      const { error } = await withWalletHeader(
        supabase.rpc("touch_stage_speech" as never, { space_id: space.id } as never) as never,
        userAddressRef.current,
      );
      if (error) log.error("Failed to record stage speech:", error);
    })();
  }, []);

  // The host's phone checks in twice a minute while it is in the room. A stage
  // whose host stopped checking in (app killed, phone off) and where nobody is
  // talking is closed by the server a few minutes later, instead of sitting
  // "live" and silent.
  const hostingSpaceId = currentSpace?.status === "live" && myRole === "host" ? currentSpace.id : null;
  useEffect(() => {
    if (!hostingSpaceId) return;
    let stopped = false;
    const checkIn = () => {
      if (stopped) return;
      void (async () => {
        try {
          const { error } = await withWalletHeader(
            supabase.rpc("touch_stage_host" as never, { space_id: hostingSpaceId } as never) as never,
            userAddressRef.current,
          ) as unknown as { error: { code?: string } | null };
          // Not there yet on this database: nothing to check in to.
          if (error?.code === "PGRST202") stopped = true;
        } catch {
          // Offline; the next round retries.
        }
      })();
    };
    checkIn();
    const timer = setInterval(checkIn, 30_000);
    // Back from the background: check in at once rather than wait out a timer
    // the system may have held.
    const foreground = AppState.addEventListener("change", (state) => {
      if (state === "active") checkIn();
    });
    return () => {
      clearInterval(timer);
      foreground.remove();
    };
  }, [hostingSpaceId]);

  const reactionCounterRef = useRef(0);
  const lastReactionTimeRef = useRef(0);
  const reactionsChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // ── Modal ─────────────────────────────────────────────────────────────────

  /**
   * "browse" is a screen, not a modal.
   *
   * Discovery used to be `StagesBrowseModal` — a bottom sheet with all three
   * lists stacked inside one 520pt scroller — and every entry point in the app
   * asks for it by calling this with "browse". It is StagesScreen now, so the
   * word keeps its meaning ("show me the stages") and lands somewhere better;
   * the modal state stays for the two views that really are overlays.
   */
  const openModal = useCallback((view: "browse" | "create" | "live" = "browse") => {
    if (view === "browse") {
      openStagesHub();
      return;
    }
    setInitialModalView(view);
    setIsModalOpen(true);
  }, []);

  const closeModal = useCallback(() => setIsModalOpen(false), []);

  // ── Fetch live spaces ─────────────────────────────────────────────────────

  const refreshSpaces = useCallback(async () => {
    try {
      // Upcoming, soonest first. Stages whose time came and went without the
      // host starting them drop off the shelf after a grace period rather than
      // being deleted — the row stays reachable by link so a shared card still
      // resolves, it just stops sitting in the upcoming list forever.
      const cutoff = new Date(Date.now() - SCHEDULED_GRACE_MS).toISOString();
      // The three lists are asked for together. One after the other, the
      // shelves filled in one network round trip apart and everything reading
      // the stage context re-rendered three times; this is one wait and one
      // render. Results are still applied in the old order, stopping at the
      // first that failed.
      const [live, ended, scheduled] = await Promise.all([
        supabase
          .from("audio_spaces")
          .select(SPACE_COLUMNS)
          .eq("status", "live")
          .order("started_at", { ascending: false }),
        supabase
          .from("audio_spaces")
          .select(SPACE_COLUMNS)
          .eq("status", "ended")
          .order("ended_at", { ascending: false })
          .limit(50),
        supabase
          .from("audio_spaces")
          .select(SPACE_COLUMNS)
          .eq("status", "scheduled")
          .gte("scheduled_at", cutoff)
          .order("scheduled_at", { ascending: true }),
      ]);
      if (live.error) throw live.error;
      setLiveSpaces((live.data as unknown as AudioSpace[]) || []);

      if (ended.error) throw ended.error;
      setPastSpaces((ended.data as unknown as AudioSpace[]) || []);

      if (scheduled.error) throw scheduled.error;
      setScheduledSpaces((scheduled.data as unknown as AudioSpace[]) || []);
    } catch (err) {
      log.error("Error fetching stages:", err);
    }
  }, []);

  // ── Agora init ────────────────────────────────────────────────────────────

  const initStageEngine = useCallback(async (): Promise<IRtcEngine> => {
    const engine = getStageEngine();
    if (!stageEngineInit) {
      if (!AGORA_APP_ID) throw new Error("AGORA_APP_ID is not configured");
      engine.registerEventHandler(stageEventHandlerRef.current);
      await engine.initialize({ appId: AGORA_APP_ID });

      // ── Watch a shared screen, never send one ────────────────────────────
      //
      // A web host can put their display on a stage; this app has no way to
      // publish one — that needs a ReplayKit broadcast extension on iOS and a
      // MediaProjection service on Android, both native build work — so the
      // video module is turned on strictly to receive.
      //
      // `enableLocalVideo(false)` and `muteLocalVideoStream(true)` are the
      // load-bearing half of that. `enableVideo()` alone starts camera
      // capture, which in an audio room means a camera indicator lighting up
      // on a stage where nobody is on video, and on iOS a camera permission
      // prompt nobody asked for.
      //
      // Set here, once, rather than per join: `enableVideo()` resets the
      // engine (and, called from inside a channel, resets `enableLocalVideo`
      // and the remote-mute flags), while these settings survive
      // `leaveChannel` — so doing it at init keeps the reset off the path
      // every single stage join walks.
      //
      // Phones take the small copy of the screen the web host publishes
      // alongside the full one. A handset renders it a few hundred pixels
      // wide, and on cellular the 1080p stream is the difference between a
      // stage that plays and one that stutters.
      engine.enableVideo();
      engine.enableLocalVideo(false);
      engine.muteLocalVideoStream(true);
      engine.setRemoteDefaultVideoStreamType(VideoStreamType.VideoStreamLow);

      stageEngineInit = true;
      log.info("Stage Agora engine initialized");
    }
    return engine;
  }, []);

  /** Swap in a fresh pass for the seat already held. */
  const renewStagePassRef = useRef<() => Promise<void>>(async () => {});
  renewStagePassRef.current = async () => {
    const seat = seatRef.current;
    if (!seat) return;
    try {
      const role = myRoleRef.current;
      const fresh = await fetchAgoraToken(
        seat.channel,
        role === "host" || role === "speaker" ? "publisher" : "subscriber",
        seat.uid,
        seat.guest ? null : userAddressRef.current,
        seat,
      );
      getStageEngine().renewToken(fresh.token);
    } catch (err) {
      log.warn("Could not renew the stage pass:", err);
    }
  };

  // ── Event handler ─────────────────────────────────────────────────────────

  const stageEventHandlerRef = useRef<IRtcEngineEventHandler>({
    onUserJoined: (_connection: RtcConnection, remoteUid: number, _elapsed: number) => {
      log.info("Stage user joined:", remoteUid);
    },
    onUserOffline: (_connection: RtcConnection, remoteUid: number, _reason: UserOfflineReasonType) => {
      log.info("Stage user left:", remoteUid);
      setActiveSpeakerUids(prev => (prev.includes(remoteUid) ? prev.filter(u => u !== remoteUid) : prev));
      // A sharer who force-quits never gets to stop their video cleanly.
      setScreenShareUid(prev => (prev === remoteUid ? null : prev));
    },
    /**
     * The only video anyone publishes into a stage is a screen share — nobody
     * has a camera in here — so a remote video track appearing IS the share.
     *
     * `Starting` is included alongside `Decoding` so the surface is mounted
     * before the first frame arrives: RtcSurfaceView has to exist for the SDK
     * to render into, and waiting for `Decoding` on a slow connection shows a
     * gap where the screen should be. `Frozen` is deliberately not cleared —
     * that is a stall, not a stop, and blanking on it would flicker the whole
     * panel every time the network hiccuped.
     */
    onRemoteVideoStateChanged: (
      _connection: RtcConnection,
      remoteUid: number,
      state: RemoteVideoState,
      _reason: RemoteVideoStateReason,
      _elapsed: number,
    ) => {
      if (
        state === RemoteVideoState.RemoteVideoStateStarting ||
        state === RemoteVideoState.RemoteVideoStateDecoding
      ) {
        setScreenShareUid(remoteUid);
      } else if (
        state === RemoteVideoState.RemoteVideoStateStopped ||
        state === RemoteVideoState.RemoteVideoStateFailed
      ) {
        setScreenShareUid(prev => (prev === remoteUid ? null : prev));
      }
    },
    onAudioVolumeIndication: (_connection: RtcConnection, speakers: any[], _speakerCount: number, _totalVolume: number) => {
      const active = speakers
        .filter((s: any) => (s.volume || 0) > 10)
        .map((s: any) => s.uid as number);
      // This report lands several times a second for as long as the room is open. The
      // list sits in the stage context, so a new array each time re-rendered
      // every reader of it (mini players, link cards, the rails) at that rate
      // even with nobody talking. Keep the old one while the speakers are the same.
      setActiveSpeakerUids(prev => (
        prev.length === active.length && prev.every((uid, i) => uid === active[i]) ? prev : active
      ));
      // uid 0 is the local user in Agora's volume report.
      if (active.includes(0)) touchStageSpeech();
      // Loudest voice right now drives the moving lines around the speaker.
      let loudest = 0;
      for (const s of speakers) {
        if ((s.uid === 0 || s.uid == null) && isMutedRef.current) continue; // a muted mic is silent to the room
        loudest = Math.max(loudest, s.volume || 0);
      }
      setStageLevel(loudest / 255);
    },
    /**
     * Nothing used to listen for the connection itself, so a dropped network
     * left the room on screen, silent, with no word on why.
     */
    onConnectionStateChanged: (_connection: RtcConnection, state: ConnectionStateType, reason: ConnectionChangedReasonType) => {
      if (!currentSpaceRef.current) return;
      if (state === ConnectionStateType.ConnectionStateReconnecting) {
        reconnectingRef.current = true;
        clearStageConnectionToast();
        stageConnectionToast = toastLoading(t("stages.reconnecting"), { duration: 20000 });
      } else if (state === ConnectionStateType.ConnectionStateConnected) {
        if (reconnectingRef.current) {
          reconnectingRef.current = false;
          clearStageConnectionToast();
          toastSuccess(t("stages.reconnected"));
        }
      } else if (
        state === ConnectionStateType.ConnectionStateFailed &&
        reason !== ConnectionChangedReasonType.ConnectionChangedLeaveChannel
      ) {
        reconnectingRef.current = false;
        clearStageConnectionToast();
        toastError(null, t("stages.connectionLost"));
        void leaveSpaceRef.current();
      }
    },
    /** A pass lasts a set time; a long stage used to go silent when it ran out. */
    onTokenPrivilegeWillExpire: () => { void renewStagePassRef.current(); },
    onRequestToken: () => { void renewStagePassRef.current(); },
    /** A soundboard clip that plays to its end frees its pad by itself. */
    onAudioMixingStateChanged: (state: AudioMixingStateType) => {
      if (
        state === AudioMixingStateType.AudioMixingStateStopped ||
        state === AudioMixingStateType.AudioMixingStateFailed
      ) {
        setPlayingSoundId(null);
      }
    },
  });

  // ── Join / leave stage channel ─────────────────────────────────────────────

  const joinStageChannel = useCallback(async (space: AudioSpace, role: SpaceRole, guest = false): Promise<boolean> => {
    const channelName = space.channel_name;
    const agoraRole = role === "listener" ? "subscriber" : "publisher";
    const tokenData = await fetchAgoraToken(channelName, agoraRole, 0, guest ? null : userAddressRef.current);
    if (!tokenData) return false;

    try {
      const engine = await initStageEngine();
      engine.setChannelProfile(ChannelProfileType.ChannelProfileLiveBroadcasting);
      const clientRole = role === "listener" ? ClientRoleType.ClientRoleAudience : ClientRoleType.ClientRoleBroadcaster;
      engine.setClientRole(clientRole);

      // A listener never publishes a microphone track, so do not ask for one:
      // after two refusals Android answers never_ask_again with no dialog, and
      // the join used to die silently on that. Speakers and hosts are told
      // when the microphone is refused instead of getting a dead tap.
      if (Platform.OS === "android" && role !== "listener") {
        const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          log.error("RECORD_AUDIO permission denied");
          toastError(null, t("stages.microphoneDenied"));
          return false;
        }
      }

      engine.enableAudio();
      // Report audio levels every 120 ms so the speaker lines follow each word
      engine.enableAudioVolumeIndication(120, 3, false);
      if (role !== "listener") {
        // Start muted — host/speaker must press unmute to be heard (matches web UX)
        engine.muteLocalAudioStream(true);
      }
      const options: ChannelMediaOptions = {
        publishMicrophoneTrack: role !== "listener",
        publishCameraTrack: false,
        autoSubscribeAudio: true,
        // A web host can put their screen on the stage — see the receive-only
        // video setup in initStageEngine. Nothing else ever publishes video.
        autoSubscribeVideo: true,
      };
      // The return code is the only word on whether the SDK took the join. It
      // used to be ignored, so a refused join (already in another channel, a
      // bad token) still set isConnected and the room sat there silent.
      const joined = engine.joinChannel(tokenData.token, channelName, tokenData.uid ?? 0, options);
      if (joined < 0) {
        log.error("Stage joinChannel refused. Error code:", joined);
        return false;
      }
      seatRef.current = { channel: channelName, guest, uid: tokenData.uid ?? 0, uidProof: tokenData.uidProof };
      setIsConnected(true);

      // Host records the mixed channel audio for later transcription
      if (role === "host") {
        const recPath = `${FileSystem.cacheDirectory}stage_${space.id}_${Date.now()}.${RECORDING_EXT}`;
        const rawRecPath = recPath.startsWith("file://")
          ? decodeURIComponent(recPath.substring(7))
          : recPath;
        try {
          const ret = engine.startAudioRecording({
            filePath: rawRecPath,
            encode: true,        // AAC encoding
            // 3 = Mixed (local mic + all remote audio)
            fileRecordingType: 3 as any,
            // 2 = High quality
            quality: 2 as any,
          } as any);
          if (ret < 0) {
            log.error("Stage recording failed to start. Error code:", ret);
          } else {
            recordingPathRef.current = recPath;
            setIsRecording(true);
            log.info("Stage recording started successfully. Path:", rawRecPath);
          }
        } catch (recErr) {
          log.warn("Stage recording failed to start (non-fatal exception):", recErr);
        }
      }

      return true;
    } catch (err) {
      log.error("Failed to join stage channel:", err);
      return false;
    }
  }, [initStageEngine]);

  const leaveStageChannel = useCallback(async () => {
    const engine = getStageEngine();
    let savedRecPath: string | null = null;
    try {
      if (recordingPathRef.current) {
        engine.stopAudioRecording();
        savedRecPath = recordingPathRef.current;
        recordingPathRef.current = null;
        setIsRecording(false);
      }
      engine.setAudioEffectPreset(AudioEffectPreset.AudioEffectOff);
      // A soundboard clip is a mixing stream, not channel audio, so it
      // outlives leaveChannel and would keep playing into the next stage.
      engine.stopAudioMixing();
      await engine.leaveChannel();
    } catch (e) {
      log.warn("Stage leave error:", e);
    }
    seatRef.current = null;
    reconnectingRef.current = false;
    clearStageConnectionToast();
    setIsConnected(false);
    setIsMuted(true);
    setVoiceEffect("none");
    setPlayingSoundId(null);
    setActiveSpeakerUids([]);
    setStageLevel(0);
    setScreenShareUid(null);
    return savedRecPath;
  }, []);

  // ── Upgrade listener → speaker when host approves ─────────────────────────

  const upgradeSpeakerRef = useRef<() => Promise<void>>(async () => {});
  /** startScheduledSpace falls back to a plain rejoin, and is defined above joinSpace. */
  const joinSpaceRef = useRef<(spaceId: string) => Promise<boolean>>(async () => false);
  /** Leaving and ending are defined below the joins that have to call them. */
  const leaveSpaceRef = useRef<() => Promise<void>>(async () => {});
  const endSpaceRef = useRef<() => Promise<void>>(async () => {});
  /** Upload a finished host recording; every way out of a room hands it here. */
  const uploadRecordingRef = useRef<(recPath: string, spaceId: string) => Promise<void>>(async () => {});

  /** One upgrade at a time: the seat change and a retry tap can overlap. */
  const upgradeBusyRef = useRef(false);

  const upgradeSpeaker = useCallback(async () => {
    if (upgradeBusyRef.current) return;
    upgradeBusyRef.current = true;
    const engine = getStageEngine();
    try {
      // Listeners join without asking for the microphone; ask now, when the
      // seat actually needs one.
      if (Platform.OS === "android") {
        const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          log.error("RECORD_AUDIO permission denied on speaker upgrade");
          toastError(null, t("stages.micRetry"));
          return;
        }
      }
      // A listener's pass only lets them hear. Speaking needs a new pass for
      // the same seat, or the room never hears the new speaker.
      const seat = seatRef.current;
      if (seat) {
        const fresh = await fetchAgoraToken(seat.channel, "publisher", seat.uid, userAddressRef.current, seat);
        engine.renewToken(fresh.token);
      }
      engine.setClientRole(ClientRoleType.ClientRoleBroadcaster);
      engine.updateChannelMediaOptions({
        publishMicrophoneTrack: true,
        publishCameraTrack: false,
        autoSubscribeAudio: true,
        // Still watching the host's shared screen: false here blanked it the
        // moment a listener was brought up to speak.
        autoSubscribeVideo: true,
      });
      // Start muted — speaker must press unmute button to talk
      engine.muteLocalAudioStream(true);
      setMyRole("speaker");
      setIsMuted(true);
      setHasRaisedHand(false);
      log.info("Upgraded to speaker");
    } catch (err) {
      log.error("Failed to upgrade to speaker:", err);
      // Still a listener on this phone: say so, and the hand button retries.
      toastError(null, t("stages.micRetry"));
    } finally {
      upgradeBusyRef.current = false;
    }
  }, []);

  /** The host took the mic back: stop sending audio and sit with the listeners. */
  const stepDownRef = useRef<() => void>(() => {});
  const stepDownToListener = useCallback(() => {
    const engine = getStageEngine();
    try {
      engine.muteLocalAudioStream(true);
      engine.stopAudioMixing();
      engine.setAudioEffectPreset(AudioEffectPreset.AudioEffectOff);
      engine.updateChannelMediaOptions({
        publishMicrophoneTrack: false,
        publishCameraTrack: false,
        autoSubscribeAudio: true,
        autoSubscribeVideo: true,
      });
      engine.setClientRole(ClientRoleType.ClientRoleAudience);
    } catch (err) {
      log.warn("Failed to step down to listener:", err);
    }
    setMyRole("listener");
    setIsMuted(true);
    setVoiceEffect("none");
    setPlayingSoundId(null);
    toastInfo(t("stages.movedToAudience"));
  }, []);
  useEffect(() => { stepDownRef.current = stepDownToListener; }, [stepDownToListener]);

  useEffect(() => { upgradeSpeakerRef.current = upgradeSpeaker; }, [upgradeSpeaker]);

  // ── Floating reactions ─────────────────────────────────────────────────────

  const spawnFloatingReaction = useCallback((emoji: string, wallet?: string | null) => {
    // Every reaction, sent or received, also feeds the room's crowd energy.
    const roomId = currentSpaceRef.current?.id;
    if (roomId) noteCrowdReaction(roomId, emoji);
    const id = ++reactionCounterRef.current;
    const x = 8 + Math.random() * 70; // 8–78% so emoji stays on screen
    setFloatingReactions(prev => [...prev, { id, emoji, x, wallet: wallet ? wallet.toLowerCase() : undefined }]);
  }, []);

  const dismissFloatingReaction = useCallback((id: number) => {
    setFloatingReactions(prev => prev.filter(r => r.id !== id));
  }, []);

  // ── Voice effects ──────────────────────────────────────────────────────────

  const applyVoiceEffect = useCallback((effectId: string) => {
    if (myRole === "listener") return;
    const engine = getStageEngine();
    let preset = AudioEffectPreset.AudioEffectOff;
    switch (effectId) {
      case "deep":     preset = AudioEffectPreset.VoiceChangerEffectUncle; break;
      case "chipmunk": preset = AudioEffectPreset.VoiceChangerEffectBoy;   break;
      case "robot":    preset = AudioEffectPreset.PitchCorrection;          break;
      case "echo":     preset = AudioEffectPreset.RoomAcousticsKtv;         break;
      case "radio":    preset = AudioEffectPreset.VoiceChangerEffectOldman; break;
    }
    engine.setAudioEffectPreset(preset);
    setVoiceEffect(effectId);
  }, [myRole]);

  // ── TTS ────────────────────────────────────────────────────────────────────

  const pendingVoices = useRef<Promise<TtsVoice[]> | null>(null);
  const sendingSpeech = useRef(false);
  const fetchTtsVoices = useCallback(async (): Promise<TtsVoice[]> => {
    if (ttsVoices.length) return ttsVoices;
    if (pendingVoices.current) return pendingVoices.current;
    setIsTtsVoicesLoading(true);
    pendingVoices.current = (async () => {
      const base = `${env.SUPABASE_URL}/functions/v1/elevenlabs-voices?page_size=30`;
      const headers = {
        apikey: env.SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_PUBLISHABLE_KEY}`,
        ...(await dehubAuthHeaders(userAddress)),
      };
      const language = encodeURIComponent(i18n.resolvedLanguage || i18n.language || 'en-US');
      let res = await fetch(`${base}&provider=google&language=${language}`, { headers });
      if (res.status >= 500) res = await fetch(base, { headers });
      if (!res.ok) throw new Error(t('stages.loadVoices'));
      const data = await res.json() as { voices?: TtsVoice[] };
      const voices = (data.voices || []).filter(voice => !!voice.voice_id);
      if (!voices.length) throw new Error(t('stages.loadVoices'));
      setTtsVoices(voices);
      return voices;
    })().catch((err) => {
      log.error("Failed to fetch TTS voices:", err);
      toastError(t('stages.previewFailed'));
      return [];
    }).finally(() => {
      pendingVoices.current = null;
      setIsTtsVoicesLoading(false);
    });
    return pendingVoices.current;
  }, [ttsVoices, userAddress]);

  const generateTts = useCallback(async (text: string, selectedVoice?: string) => {
    const spaceId = currentSpaceRef.current?.id;
    if (!text.trim() || !spaceId || sendingSpeech.current) return false;
    const canPlayHere = () => currentSpaceRef.current?.id === spaceId &&
      (myRoleRef.current === "host" || myRoleRef.current === "speaker");
    if (!canPlayHere()) return false;
    sendingSpeech.current = true;
    setIsTtsGenerating(true);
    try {
      if (!hasAiConsent() && !(await ensureAiConsent())) return false;
      const voiceId = selectedVoice || (await fetchTtsVoices())[0]?.voice_id;
      if (!voiceId || !canPlayHere()) return false;
      const response = await fetch(
        `${env.SUPABASE_URL}/functions/v1/elevenlabs-tts`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: env.SUPABASE_PUBLISHABLE_KEY,
            Authorization: `Bearer ${env.SUPABASE_PUBLISHABLE_KEY}`,
            // elevenlabs-tts authenticates on the Riftn token, not on the
            // Supabase key above it. Without this the call is a 401 and the
            // stage hears nothing.
            ...(await dehubAuthHeaders(userAddress)),
          },
          body: JSON.stringify({ text: text.trim(), voiceId }),
        },
      );
      if (!response.ok) {
        const detail = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(detail.error || t("copy.19c37423d4b4", { defaultValue: "TTS failed ({{value1}})", value1: response.status }));
      }

      const arrayBuffer = await response.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      let binary = "";
      const chunkSize = 8192;
      for (let i = 0; i < bytes.byteLength; i += chunkSize) {
        binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunkSize)) as number[]);
      }
      const base64 = btoa(binary);
      const tempPath = `${FileSystem.cacheDirectory}tts_${Date.now()}.mp3`;
      await FileSystem.writeAsStringAsync(tempPath, base64, { encoding: FileSystem.EncodingType.Base64 });

      // Inject into the Agora channel so all participants hear it
      const rawTempPath = tempPath.startsWith("file://")
        ? decodeURIComponent(tempPath.substring(7))
        : tempPath;
      if (!canPlayHere()) return false;
      const result = getStageEngine().startAudioMixing(rawTempPath, false, 1);
      if (result !== 0) throw new Error(t('stages.previewFailed'));
      return true;
    } catch (err) {
      log.error("TTS generation failed:", err);
      toastError(err instanceof Error ? err.message : t('stages.previewFailed'));
      return false;
    } finally {
      sendingSpeech.current = false;
      setIsTtsGenerating(false);
    }
  }, [fetchTtsVoices, userAddress]);

  /**
   * Soundboard playback.
   *
   * The clips are the same files web's soundboard serves out of its public
   * dir, fetched over the network and cached on disk rather than bundled:
   * they are unencoded WAV and total ~19.5MB, with one 9.7MB file among them,
   * so shipping them would roughly double the download size of the app for a
   * host-only novelty. Cached by URL, so each clip crosses the network once
   * per install and is instant after that.
   *
   * Playback itself is startAudioMixing, the route generateTts already uses —
   * that is what puts the sound in the channel rather than only in the host's
   * earpiece, and it is why this works while the host is muted. Agora allows
   * one mixing stream at a time, so a second pad cuts straight to the new clip
   * without any explicit stop, which is the DJ-deck behaviour web has.
   */
  const playSoundEffect = useCallback(async (url: string, id: string) => {
    setPlayingSoundId(id);
    try {
      const cacheName = `stage_sfx_${url.replace(/[^a-zA-Z0-9]/g, "_").slice(-96)}`;
      const cachePath = `${FileSystem.cacheDirectory}${cacheName}`;
      const existing = await FileSystem.getInfoAsync(cachePath);
      if (!existing.exists) {
        const { status } = await FileSystem.downloadAsync(url, cachePath);
        if (status !== 200) throw new Error(`Sound download failed (${status})`);
      }
      // startAudioMixing wants a plain filesystem path, not a file:// URL.
      const rawPath = cachePath.startsWith("file://")
        ? decodeURIComponent(cachePath.substring(7))
        : cachePath;
      getStageEngine().startAudioMixing(rawPath, false, 1);
    } catch (err) {
      log.error("Soundboard playback failed:", err);
      // Only clear if this pad is still the active one — a pad tapped while
      // this one was loading has already claimed the slot.
      setPlayingSoundId((cur) => (cur === id ? null : cur));
      throw err;
    }
  }, []);

  const stopSoundEffect = useCallback(() => {
    try {
      getStageEngine().stopAudioMixing();
    } catch (err) {
      log.warn("Failed to stop soundboard clip:", err);
    }
    setPlayingSoundId(null);
  }, []);

  const sendReaction = useCallback((emoji: string) => {
    const now = Date.now();
    if (now - lastReactionTimeRef.current < 300) return; // 300ms cooldown
    lastReactionTimeRef.current = now;

    // Broadcast to other participants via Supabase
    if (reactionsChannelRef.current) {
      reactionsChannelRef.current.send({
        type: "broadcast",
        event: "reaction",
        payload: { emoji, wallet: userAddress },
      });
    }
    spawnFloatingReaction(emoji, userAddress);
  }, [spawnFloatingReaction, userAddress]);

  // ── Realtime subscriptions for current space ──────────────────────────────

  useEffect(() => {
    if (!currentSpace) return;
    const spaceId = currentSpace.id;

    // Participants (active only — left_at IS NULL)
    const loadParticipants = () => {
      supabase.from("space_participants").select("*")
        .eq("space_id", spaceId).is("left_at", null)
        .then(({ data }) => { if (data) setParticipants(data as SpaceParticipant[]); });
    };

    // Hand requests (host only)
    const loadHandRequests = () => {
      // A pending row outlives a reload or a dropped socket; show the hand as
      // still up so the next tap lowers it instead of raising it again.
      if (myRoleRef.current === "listener" && userAddressRef.current) {
        supabase.from("raise_hand_requests").select("id")
          .eq("space_id", spaceId).eq("wallet_address", userAddressRef.current)
          .eq("status", "pending").limit(1)
          .then(({ data }) => { if (data && data.length > 0) setHasRaisedHand(true); });
      }
      if (myRoleRef.current !== "host") return;
      supabase.from("raise_hand_requests").select("*")
        .eq("space_id", spaceId).eq("status", "pending")
        .then(({ data }) => { if (data) setHandRequests(data as RaiseHandRequest[]); });
    };

    loadParticipants();
    loadHandRequests();

    // Participants channel — incremental updates from payload
    const pChan = supabase
      .channel(`space-${spaceId}-participants`)
      .on("postgres_changes", { event: "*", schema: "public", table: "space_participants", filter: `space_id=eq.${spaceId}` },
        (payload: any) => {
          if (payload.eventType === "INSERT") {
            const p = payload.new as SpaceParticipant;
            if (!p.left_at) {
              setParticipants(prev => prev.some(x => x.id === p.id) ? prev : [...prev, p]);
            }
          } else if (payload.eventType === "UPDATE") {
            const p = payload.new as SpaceParticipant;
            if (p.left_at) {
              setParticipants(prev => prev.filter(x => x.id !== p.id));
            } else {
              // Coming back to a room reuses the old seat row, so it arrives as
              // an update for a row this list no longer holds: add it.
              setParticipants(prev => prev.some(x => x.id === p.id) ? prev.map(x => x.id === p.id ? p : x) : [...prev, p]);
              if (sameWallet(p.wallet_address, userAddressRef.current)) {
                // Approved as a speaker: open the mic path.
                if (p.role === "speaker" && myRoleRef.current === "listener") upgradeSpeakerRef.current();
                // Moved back by the host: the mic must close on this phone too.
                else if (p.role === "listener" && myRoleRef.current === "speaker") stepDownRef.current();
              }
            }
          } else if (payload.eventType === "DELETE") {
            const p = payload.old as SpaceParticipant;
            setParticipants(prev => prev.filter(x => x.id !== p.id));
          }
        })
      // Re-read on every join: Realtime's change feed starts cold when nobody
      // else is subscribed, and a rejoin after a dropped socket replays nothing.
      .subscribe((status) => { if (status === "SUBSCRIBED") loadParticipants(); });

    // Hand requests channel — incremental updates
    const hChan = supabase
      .channel(`space-${spaceId}-hands`)
      .on("postgres_changes", { event: "*", schema: "public", table: "raise_hand_requests", filter: `space_id=eq.${spaceId}` },
        (payload: any) => {
          if (payload.eventType === "INSERT") {
            const r = payload.new as RaiseHandRequest;
            if (r.status === "pending") {
              // Said out loud too: a host reading the chat or on another page
              // left a hand up for minutes without seeing it.
              if (myRoleRef.current === "host") toastInfo(t("stages.handRaisedBy", { name: personName(r) }));
              setHandRequests(prev => prev.some(x => x.id === r.id) ? prev : [...prev, r]);
            }
          } else if (payload.eventType === "UPDATE") {
            const r = payload.new as RaiseHandRequest;
            if (r.status !== "pending") {
              setHandRequests(prev => prev.filter(x => x.id !== r.id));
              if (sameWallet(r.wallet_address, userAddressRef.current)) setHasRaisedHand(false);
            }
          } else if (payload.eventType === "DELETE") {
            const r = payload.old as RaiseHandRequest;
            setHandRequests(prev => prev.filter(x => x.id !== r.id));
          }
        })
      .subscribe((status) => { if (status === "SUBSCRIBED") loadHandRequests(); });

    // Stage status channel — detect when host ends the stage
    const sChan = supabase
      .channel(`space-${spaceId}-status`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "audio_spaces", filter: `id=eq.${spaceId}` },
        async (payload: any) => {
          const updated = payload.new as AudioSpace;
          if (updated.status === "ended") {
            // Silent for 30 minutes means the server closed it, not the host.
            // Silence from before the stage went live does not count.
            const lastSpoke = Math.max(
              updated.last_speech_at ? new Date(updated.last_speech_at).getTime() : 0,
              updated.started_at ? new Date(updated.started_at).getTime() : 0,
            );
            if (lastSpoke > 0 && Date.now() - lastSpoke >= 29 * 60_000) {
              toastInfo(t("stages.autoEnd.title"), {
                description: t("stages.autoEnd.description", { title: updated.title }),
              });
            }
            // A host still in the room when the server closes it (30 silent
            // minutes) was recording; the file used to be dropped right here.
            const recPath = await leaveStageChannel();
            if (recPath) void uploadRecordingRef.current(recPath, spaceId);
            setCurrentSpace(null);
            setMyRole(null);
            setParticipants([]);
            setHandRequests([]);
            setHasRaisedHand(false);
            closeModal();
          } else {
            setCurrentSpace(updated);
          }
        })
      .subscribe();

    // Reactions broadcast channel
    const reactChan = supabase
      .channel(`stage-reactions:${spaceId}`)
      .on("broadcast", { event: "reaction" }, (payload: any) => {
        const emoji = payload?.payload?.emoji;
        if (emoji) spawnFloatingReaction(emoji, payload?.payload?.wallet);
      })
      .subscribe();
    reactionsChannelRef.current = reactChan;

    // Who holds which audio seat. Voice levels come back per seat number, and
    // a number says nothing about who it is; everyone in the room announces
    // theirs here (web does the same), which turns a loud seat into a person.
    const seatChan = supabase.channel(`stage-seats:${spaceId}`);
    seatChan
      .on("presence", { event: "sync" }, () => {
        const seats: Record<string, string> = {};
        const state = seatChan.presenceState() as Record<string, { uid?: number; wallet?: string }[]>;
        for (const entries of Object.values(state)) {
          for (const entry of entries) {
            if (entry?.uid && entry?.wallet) seats[String(entry.uid)] = String(entry.wallet).toLowerCase();
          }
        }
        setSeatWallets(seats);
      })
      .subscribe((status) => {
        const seat = seatRef.current;
        const wallet = userAddressRef.current;
        if (status === "SUBSCRIBED" && seat?.uid && wallet && !seat.guest) {
          void seatChan.track({ uid: seat.uid, wallet: wallet.toLowerCase() });
        }
      });

    return () => {
      supabase.removeChannel(seatChan);
      setSeatWallets({});
      supabase.removeChannel(pChan);
      supabase.removeChannel(hChan);
      supabase.removeChannel(sChan);
      supabase.removeChannel(reactChan);
      reactionsChannelRef.current = null;
    };
  }, [currentSpace?.id, leaveStageChannel, closeModal, spawnFloatingReaction]);

  // ── Actions ───────────────────────────────────────────────────────────────

  /**
   * Make way for another room before entering one.
   *
   * Every way into a stage (the home rail, the carousel, a link card, the
   * list) called straight into join with no thought for the room already
   * open. Agora refused the second join, the app carried on as if it had
   * worked, and the old seat was never given up. Tapping your own live stage
   * again was worse for a host: the join ran a second time, muted them and
   * restarted the recorder, throwing away everything recorded so far.
   *
   * 'same' when already seated in `nextSpaceId` (nothing to do), false when
   * the move is off, true once the old room is left. A host is asked first,
   * because leaving takes their stage off the air for everyone.
   */
  const vacateCurrentRoom = useCallback(async (nextSpaceId: string | null): Promise<boolean | "same"> => {
    const current = currentSpaceRef.current;
    if (!current) return true;
    // A guest listener holds no seat, so signing in to the same room is a real join.
    if (current.id === nextSpaceId && myRoleRef.current) return "same";
    if (myRoleRef.current === "host") {
      if (!(await askToEndStage(t, current.title))) return false;
      await endSpaceRef.current();
      return true;
    }
    await leaveSpaceRef.current();
    return true;
  }, []);

  const createSpace = useCallback(async (title: string, description?: string, coverImageUrl?: string | null, options?: { radio?: boolean }): Promise<AudioSpace | null> => {
    if (!userAddress) return null;
    if (roomSwitchInFlightRef.current) return null;
    roomSwitchInFlightRef.current = true;
    setIsLoading(true);
    try {
      if (!(await vacateCurrentRoom(null))) return null;
      const channelName = newStageChannelName(!!options?.radio);
      const { data, error } = await signed(
        supabase
          .from("audio_spaces")
          .insert({
            host_wallet_address: userAddress,
            host_username: user?.username || null,
            host_avatar: persistableAvatar(user?.avatarImageUrl),
            title,
            description,
            status: "live",
            cover_image_url: coverImageUrl ?? null,
            channel_name: channelName,
            speaker_count: 1,
            listener_count: 0,
            started_at: new Date().toISOString(),
          })
          .select()
          .single(),
      );
      if (error) throw error;
      const space = data as AudioSpace;

      // Everything from here to being on air is inside the put-back's reach.
      // The seat write used to sit above it, so a seat that failed to write
      // threw with the row already advertised as live — and nothing ever ends
      // a row in that state, because the auto-end trigger fires on a
      // participant LEAVING and this participant never arrived.
      try {
        // Add host as participant so they appear in the speakers list. Not
        // cosmetic: the publisher-token gate reads this row to decide the
        // caller may speak.
        const { error: seatError } = await signed(
          supabase.from("space_participants").insert({
            space_id: space.id,
            wallet_address: userAddress,
            username: user?.username || null,
            avatar: persistableAvatar(user?.avatarImageUrl),
            role: "host",
            is_muted: true,
          }),
        );
        if (seatError) throw seatError;

        const success = await joinStageChannel(space, "host");
        if (!success) throw new Error("Failed to join Agora channel");
      } catch (err) {
        await rollbackStageStatus(space.id, "ended", userAddress);
        throw err;
      }

      setCurrentSpace(space);
      setMyRole("host");
      setIsMuted(true);
      await refreshSpaces();
      return space;
    } catch (err) {
      log.error("Failed to create space:", err);
      return null;
    } finally {
      roomSwitchInFlightRef.current = false;
      setIsLoading(false);
    }
  }, [userAddress, user, joinStageChannel, refreshSpaces, signed, vacateCurrentRoom]);

  // ── Scheduling ────────────────────────────────────────────────────────────

  /**
   * Announce a stage for later. No Agora, no participant row — nothing exists
   * yet except the announcement itself and the link that points at it.
   */
  const scheduleSpace = useCallback(async (input: ScheduleSpaceInput): Promise<AudioSpace | null> => {
    if (!userAddress) return null;
    setIsLoading(true);
    try {
      // Minted now and kept for the whole life of the stage, so the link handed
      // out today is the room people walk into.
      const channelName = newStageChannelName(!!input.radio);
      const { data, error } = await signed(
        supabase
          .from("audio_spaces")
          .insert({
            host_wallet_address: userAddress,
            host_username: user?.username || null,
            host_avatar: persistableAvatar(user?.avatarImageUrl),
            title: input.title,
            description: input.description,
            status: "scheduled",
            scheduled_at: input.scheduledAt,
            cover_image_url: input.coverImageUrl ?? null,
            channel_name: channelName,
            speaker_count: 0,
            listener_count: 0,
          })
          .select()
          .single(),
      );
      if (error) throw error;

      await refreshSpaces();
      return data as AudioSpace;
    } catch (err) {
      log.error("Failed to schedule space:", err);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [userAddress, user, refreshSpaces, signed]);

  /** Take a stage that was scheduled earlier live now. Host only. */
  const startScheduledSpace = useCallback(async (spaceId: string): Promise<boolean> => {
    if (!userAddress) return false;
    if (roomSwitchInFlightRef.current) return false;
    setIsLoading(true);
    let claimed = false;
    try {
      const { data: existing, error: readErr } = await supabase
        .from("audio_spaces")
        .select("*")
        .eq("id", spaceId)
        .single();
      if (readErr || !existing) throw readErr || new Error("Stage not found");
      // Case-insensitive, like the RLS policies and dehubweb. A raw !==
      // depended on the auth layer normalising, and a row carrying a
      // checksummed address refused its own host.
      if (!sameWallet(existing.host_wallet_address, userAddress)) return false;
      // joinSpace takes the in-flight claim itself, so hand over before taking it.
      if (existing.status === "live") return await joinSpaceRef.current(spaceId);
      if (existing.status !== "scheduled") return false;
      if (roomSwitchInFlightRef.current) return false;
      roomSwitchInFlightRef.current = claimed = true;
      // Starting your own stage from inside someone else's room: leave it
      // first, so the two do not play at once.
      if (!(await vacateCurrentRoom(spaceId))) return false;

      const { data, error } = await signed(
        supabase
          .from("audio_spaces")
          .update({
            status: "live",
            // started_at defaulted to the moment the row was inserted, which for
            // a scheduled stage is whenever it was announced. Stamp the real
            // start so duration and the recorded list stay honest.
            started_at: new Date().toISOString(),
            // last_speech_at was stamped at announcement too, so the 30-minute
            // idle sweep ended the stage within minutes of going live.
            last_speech_at: new Date().toISOString(),
            speaker_count: 1,
          })
          .eq("id", spaceId)
          .select()
          .single(),
      );
      if (error) throw error;
      const space = data as AudioSpace;

      try {
        const { error: seatError } = await signed(
          supabase.from("space_participants").insert({
            space_id: space.id,
            wallet_address: userAddress,
            username: user?.username || null,
            avatar: persistableAvatar(user?.avatarImageUrl),
            role: "host",
            is_muted: true,
          }),
        );
        if (seatError) throw seatError;

        const success = await joinStageChannel(space, "host");
        if (!success) throw new Error("Failed to join Agora channel");
      } catch (err) {
        // Back to scheduled, not ended — a failed start must not quietly
        // destroy an announcement people are already holding a link to.
        await rollbackStageStatus(space.id, "scheduled", userAddress);
        throw err;
      }

      setCurrentSpace(space);
      setMyRole("host");
      setIsMuted(true);
      await refreshSpaces();
      return true;
    } catch (err) {
      log.error("Failed to start scheduled space:", err);
      return false;
    } finally {
      if (claimed) roomSwitchInFlightRef.current = false;
      setIsLoading(false);
    }
  }, [userAddress, user, joinStageChannel, refreshSpaces, signed, vacateCurrentRoom]);

  /** Call off a scheduled stage. Host only; the row is removed outright. */
  const cancelScheduledSpace = useCallback(async (spaceId: string): Promise<boolean> => {
    if (!userAddress) return false;
    try {
      // The delete policy compares the host wallet to the x-wallet-address
      // header, and the plain client never sends it — without this the row
      // silently stays.
      const { error } = await withWalletHeader(
        supabase.from("audio_spaces").delete().eq("id", spaceId).eq("status", "scheduled"),
        userAddress,
      );
      if (error) throw error;
      await refreshSpaces();
      return true;
    } catch (err) {
      log.error("Failed to cancel scheduled space:", err);
      return false;
    }
  }, [userAddress, refreshSpaces]);

  /**
   * Delete an ended stage's record, matching dehubweb's PastStagesList
   * handleDelete: remove everything in the stage's recording folder first,
   * then the row. Host only -- callers gate the button on
   * sameWallet(host_wallet_address), and the row and bucket delete policies
   * both check the same thing server-side against the wallet header.
   */
  const deleteEndedSpace = useCallback(async (space: AudioSpace): Promise<boolean> => {
    if (!userAddress) return false;
    try {
      // The whole folder, not only the object recording_url names: finalising
      // writes a seekable copy beside the original and repoints the URL at it.
      const { error: storageError } = await deleteStageRecordings(space.id, userAddress);
      if (storageError) {
        // Stop rather than delete the row on top of files that are still
        // there -- nothing would point at them and they could never be found.
        log.warn("Failed to remove stage recording files:", storageError);
        return false;
      }
      const { error } = await withWalletHeader(
        supabase.from("audio_spaces").delete().eq("id", space.id).eq("status", "ended"),
        userAddress,
      );
      if (error) throw error;
      await refreshSpaces();
      return true;
    } catch (err) {
      log.error("Failed to delete ended space:", err);
      return false;
    }
  }, [userAddress, refreshSpaces]);

  const joinSpace = useCallback(async (spaceId: string): Promise<boolean> => {
    if (!userAddress) return false;
    // Two taps, or two cards, must not race two joins.
    if (roomSwitchInFlightRef.current) return false;
    roomSwitchInFlightRef.current = true;
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from("audio_spaces")
        .select("*")
        .eq("id", spaceId)
        .single();
      if (error || !data) throw error || new Error("Space not found");
      const space = data as AudioSpace;
      if (space.status !== "live") return false;
      if (space.entry_locked) {
        const { data: entry, error: entryError } = await signed(
          supabase.rpc("request_stage_entry", { p_space_id: spaceId }),
        );
        if (entryError) throw entryError;
        if (entry !== "allowed") {
          toastInfo(stageRoomLabel(t, entry === 'pending' ? 'entryPending' : 'entryUnavailable'));
          return false;
        }
      }

      const vacated = await vacateCurrentRoom(spaceId);
      if (vacated === "same") return true;
      if (!vacated) return false;

      // Work out what this wallet comes back AS before writing anything. The
      // upsert below collides on (space_id, wallet_address), so joining with a
      // hardcoded "listener" overwrote the row the host already held: it
      // demoted them in everyone's participant list, handed them a subscriber
      // token so they could not talk in their own room, and left the auto-end
      // trigger with no row marked `host` to act on.
      const isHost = sameWallet(space.host_wallet_address, userAddress);
      const { data: existingParticipant } = await supabase
        .from("space_participants")
        .select("role")
        .eq("space_id", spaceId)
        .eq("wallet_address", userAddress)
        .is("left_at", null)
        .maybeSingle();

      const rejoiningRole: SpaceRole = isHost
        ? "host"
        : existingParticipant?.role === "speaker" || existingParticipant?.role === "host"
          ? "speaker"
          : "listener";

      const { error: seatError } = await signed(
        supabase.from("space_participants").upsert({
          space_id: spaceId,
          wallet_address: userAddress,
          username: user?.username || null,
          avatar: persistableAvatar(user?.avatarImageUrl),
          role: rejoiningRole,
          is_muted: true,
          left_at: null,
        }, { onConflict: "space_id,wallet_address" }),
      );

      if (seatError) throw seatError;
      // The headcount is settled while the audio connects, not before it: the
      // join needs the seat, not the count, and waiting on the recount held
      // the room's sound back by a round trip on every join. It never throws.
      const recounted = recountSpace(spaceId);

      const success = await joinStageChannel(space, rejoiningRole);
      if (!success) {
        await recounted;
        // The seat was taken above; give it back or the room keeps a ghost.
        await signed(
          supabase.from("space_participants")
            .update({ left_at: new Date().toISOString() })
            .eq("space_id", spaceId)
            .eq("wallet_address", userAddress),
        );
        await recountSpace(spaceId);
        return false;
      }

      setCurrentSpace(space);
      setMyRole(rejoiningRole);
      setIsMuted(true);
      setHasRaisedHand(false);
      return true;
    } catch (err) {
      log.error("Failed to join space:", err);
      return false;
    } finally {
      roomSwitchInFlightRef.current = false;
      setIsLoading(false);
    }
  }, [userAddress, user, joinStageChannel, signed, vacateCurrentRoom]);

  joinSpaceRef.current = joinSpace;

  // Signed-out visitors can listen to open rooms without taking a seat.
  const guestListenSpace = useCallback(async (spaceId: string): Promise<boolean> => {
    if (roomSwitchInFlightRef.current) return false;
    const current = currentSpaceRef.current;
    if (current?.id === spaceId) return true;
    // Every caller tries joinSpace first, which has already asked a host
    // about their own stage; this must not slip them into a second room.
    if (current && myRoleRef.current === "host") return false;
    roomSwitchInFlightRef.current = true;
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from("audio_spaces")
        .select("*")
        .eq("id", spaceId)
        .single();
      if (error || !data) throw error || new Error("Space not found");
      const space = data as AudioSpace;
      if (space.status !== "live") return false;

      if (space.entry_locked) {
        if (!userAddressRef.current) toastInfo(stageRoomLabel(t, 'entrySignIn'));
        return false;
      }
      if (current) await leaveSpaceRef.current();
      const success = await joinStageChannel(space, "listener", true);
      if (!success) return false;

      setCurrentSpace(space);
      setMyRole(null);
      setIsMuted(true);
      setHasRaisedHand(false);
      return true;
    } catch (err) {
      log.error("Failed to join space as guest:", err);
      return false;
    } finally {
      roomSwitchInFlightRef.current = false;
      setIsLoading(false);
    }
  }, [joinStageChannel]);

  const leaveSpace = useCallback(async () => {
    const space = currentSpaceRef.current;
    if (space && userAddress) {
      // A hand left up would sit in the host's list after its owner has gone.
      if (hasRaisedHandRef.current) {
        await signed(
          supabase.from("raise_hand_requests")
            .update({ status: "rejected", resolved_at: new Date().toISOString() })
            .eq("space_id", space.id)
            .eq("wallet_address", userAddress)
            .eq("status", "pending"),
        );
      }
      // Soft delete — preserve history by setting left_at
      await signed(
        supabase.from("space_participants")
          .update({ left_at: new Date().toISOString() })
          .eq("space_id", space.id)
          .eq("wallet_address", userAddress),
      );

      await recountSpace(space.id);
    }
    // A host leaving ends the stage (the seat release above is what fires the
    // auto-end), so whatever they recorded is the only copy of it. This used
    // to be dropped unless they had pressed End; Leave, the mini-player's
    // close and an end from the stage list all lost it.
    const recPath = await leaveStageChannel();
    if (recPath && space) void uploadRecordingRef.current(recPath, space.id);
    // Cleared now rather than on the next render, so a join that follows this
    // straight away does not think it is still in the old room.
    currentSpaceRef.current = null;
    myRoleRef.current = null;
    setCurrentSpace(null);
    setMyRole(null);
    setParticipants([]);
    setHandRequests([]);
    setHasRaisedHand(false);
    setFloatingReactions([]);
    closeModal();
    await refreshSpaces();
  }, [userAddress, leaveStageChannel, closeModal, refreshSpaces, signed]);

  // ── Recording upload + transcription ──────────────────────────────────────

  /** Stages whose recording is being uploaded right now, so it is never sent twice. */
  const uploadingRecordingsRef = useRef(new Set<string>());

  const uploadRecordingFile = useCallback(async (path: string, spaceId: string, objectName: string) => {
    // Agora writes a raw ADTS AAC elementary stream (startAudioRecording with
    // encode: true) — there is no MP4 container anywhere in these bytes, and
    // the SDK offers no option to write one. Name and type the object after
    // what it actually is: transcribe-stage forwards both on to the speech
    // service, and dehubweb hands the same URL to a bare <audio> element that
    // has nothing but the Content-Type to go on.
    const result = await FileSystem.uploadAsync(
      `${env.SUPABASE_URL}/storage/v1/object/stage-recordings/${spaceId}/${objectName}`,
      path,
      {
        httpMethod: "POST",
        uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: {
          ...await storageWalletHeaders(),
          Authorization: `Bearer ${env.SUPABASE_PUBLISHABLE_KEY}`,
          apikey: env.SUPABASE_PUBLISHABLE_KEY,
          "Content-Type": RECORDING_MIME,
          "x-upsert": "true",
        },
      },
    );
    log.info(`Upload response status for ${objectName}: ${result.status}`);
    if (result.status >= 200 && result.status < 300) return true;
    log.error(`Recording upload to Supabase storage failed with status ${result.status}. Response: ${result.body}`);
    return false;
  }, []);

  const uploadAndTranscribe = useCallback(async (recPath: string, spaceId: string) => {
    if (uploadingRecordingsRef.current.has(spaceId)) return;
    uploadingRecordingsRef.current.add(spaceId);
    try {
      log.info("Uploading stage recording:", recPath);

      // Wait up to 3 seconds for the Agora SDK to finish writing the file to disk
      let fileInfo = await FileSystem.getInfoAsync(recPath);
      let attempts = 0;
      while ((!fileInfo.exists || fileInfo.size === 0) && attempts < 10) {
        await new Promise((resolve) => setTimeout(resolve, 300));
        fileInfo = await FileSystem.getInfoAsync(recPath);
        attempts++;
      }
      log.info("Recording file info before upload:", fileInfo);

      // A host whose app was closed mid-stage comes back with a new recording
      // file; the ones from before are still on the phone. Every file with
      // audio in it goes up, oldest first, so the stage is kept whole.
      let known: string[] = [];
      try {
        known = await stageRecordingFiles(spaceId);
      } catch (listErr) {
        log.warn("Could not list earlier recording files:", listErr);
      }
      const files: string[] = [];
      for (const path of [...known.filter((p) => p !== recPath), recPath]) {
        const info = await FileSystem.getInfoAsync(path);
        if (!info.exists) continue;
        if (info.size === 0) {
          await FileSystem.deleteAsync(path, { idempotent: true });
          continue;
        }
        files.push(path);
      }
      if (files.length === 0) {
        log.error("No recording audio on disk for stage:", spaceId);
        return;
      }

      // The last file is the recording; the earlier ones sit beside it as
      // numbered parts and are joined in front of it when it is finalized.
      const earlier = files.slice(0, -1);
      for (let i = 0; i < earlier.length; i++) {
        if (!await uploadRecordingFile(earlier[i], spaceId, `recording.part${i + 1}.${RECORDING_EXT}`)) return;
      }
      if (!await uploadRecordingFile(files[files.length - 1], spaceId, RECORDING_OBJECT)) return;

      // Update recording_url in audio_spaces
      const recordingUrl = `${env.SUPABASE_URL}/storage/v1/object/public/stage-recordings/${spaceId}/${RECORDING_OBJECT}`;
      const { error: updateErr } = await signed(
        supabase
          .from("audio_spaces")
          .update({ recording_url: recordingUrl })
          .eq("id", spaceId),
      );
      if (updateErr) {
        log.error("Failed to update space recording_url in database:", updateErr);
      } else {
        log.info("Successfully updated recording_url in database");
      }

      // Finalize, then transcribe. An ADTS stream carries no duration and no
      // index, so ExoPlayer reports duration 0 and drops every seek — the
      // scrubber below is dead until this runs. finalize-stage-recording
      // re-wraps the same AAC frames in an MP4 (no transcode, identical
      // audio), repoints recording_url at it, and chains into
      // transcribe-stage itself, including when the remux fails.
      try {
        await supabase.functions.invoke("finalize-stage-recording", { body: { stageId: spaceId, timeline: [] } });
        log.info("Recording finalize + transcription triggered for stage:", spaceId);
      } catch (finalizeErr) {
        log.error("Failed to trigger stage finalize:", finalizeErr);
      }

      // Stored: the copies on the phone can go. A failed upload returns
      // before this, and the next launch has another go at it.
      for (const path of files) await FileSystem.deleteAsync(path, { idempotent: true });
    } catch (err) {
      log.error("Recording upload failed (non-fatal):", err);
    } finally {
      uploadingRecordingsRef.current.delete(spaceId);
    }
  }, [signed, uploadRecordingFile]);

  // A recording left on the phone — the app was closed before it could be
  // uploaded, or the stage was closed while its host was away — is filed the
  // next time they open the app.
  useEffect(() => {
    if (!userAddress) return;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const dir = FileSystem.cacheDirectory;
          if (!dir) return;
          const bySpace = new Map<string, { path: string; at: number }[]>();
          for (const name of await FileSystem.readDirectoryAsync(dir)) {
            const match = STAGE_RECORDING_FILE.exec(name);
            if (!match) continue;
            const list = bySpace.get(match[1]) ?? [];
            list.push({ path: `${dir}${name}`, at: Number(match[2]) });
            bySpace.set(match[1], list);
          }
          for (const [spaceId, list] of bySpace) {
            if (spaceId === currentSpaceRef.current?.id || uploadingRecordingsRef.current.has(spaceId)) continue;
            list.sort((a, b) => a.at - b.at);
            const forget = async () => {
              for (const file of list) await FileSystem.deleteAsync(file.path, { idempotent: true });
            };
            const { data, error } = await supabase
              .from("audio_spaces")
              .select("id,status,recording_url,host_wallet_address")
              .eq("id", spaceId)
              .maybeSingle();
            if (error) continue;
            const row = data as {
              status?: string; recording_url?: string | null; host_wallet_address?: string | null;
            } | null;
            const old = Date.now() - list[list.length - 1].at > STRANDED_RECORDING_MAX_AGE_MS;
            const ended = !!row && row.status === "ended";
            const mine = ended && sameWallet(row?.host_wallet_address, userAddress);
            const filed = !!row?.recording_url;
            // A recording filed for the stage did not come from these files:
            // this phone deletes them itself once its own upload is through.
            // Weigh the two before either is let go.
            let phoneBytes = 0;
            let storedBytes: number | null = null;
            if (mine && filed) {
              for (const file of list) {
                const info = await FileSystem.getInfoAsync(file.path);
                if (info.exists) phoneBytes += info.size ?? 0;
              }
              const { data: listed, error: listError } = await supabase.storage
                .from("stage-recordings")
                .list(spaceId, { limit: 200 });
              if (!listError && listed) storedBytes = largestStoredBytes(listed);
            }
            const step = strandedRecordingStep({ ended, mine, old, filed, phoneBytes, storedBytes });
            if (step === "forget") await forget();
            if (step === "upload") await uploadRecordingRef.current(list[list.length - 1].path, spaceId);
          }
        } catch (err) {
          log.warn("Stranded recording check failed (non-fatal):", err);
        }
      })();
    }, 10_000);
    return () => clearTimeout(timer);
  }, [userAddress]);

  const endSpace = useCallback(async () => {
    const space = currentSpaceRef.current;
    if (space && myRoleRef.current === "host") {
      await signed(
        supabase.from("audio_spaces")
          .update({ status: "ended", ended_at: new Date().toISOString() })
          .eq("id", space.id),
      );
    }
    // Uploads the recording on the way out, in the background.
    await leaveSpace();
  }, [leaveSpace, signed]);

  leaveSpaceRef.current = leaveSpace;
  endSpaceRef.current = endSpace;
  uploadRecordingRef.current = uploadAndTranscribe;

  /**
   * Close a stage you host but are not standing in.
   *
   * `endSpace` above only fires for the room this device is currently in and
   * holds `host` in — so the End button on your own card in the browse list did
   * nothing at all for the case that needs it most: a launch that failed after
   * the row went live, which can never be joined and so could never be ended.
   *
   * Clears the open seats too, because that is what the auto-end trigger keys
   * off and what stops the wallet looking like it is still in a room.
   */
  const endStageById = useCallback(async (spaceId: string): Promise<boolean> => {
    if (!userAddress) return false;
    try {
      const { data, error: readError } = await supabase
        .from("audio_spaces")
        .select("id, host_wallet_address, status")
        .eq("id", spaceId)
        .single();
      if (readError || !data) throw readError || new Error("Stage not found");
      if (!sameWallet(data.host_wallet_address, userAddress)) return false;

      if (data.status !== "ended") {
        const { error } = await signed(
          supabase
            .from("audio_spaces")
            .update({ status: "ended", ended_at: new Date().toISOString() })
            .eq("id", spaceId),
        );
        if (error) throw error;

        await signed(
          supabase
            .from("space_participants")
            .update({ left_at: new Date().toISOString() })
            .eq("space_id", spaceId)
            .is("left_at", null),
        );
      }

      if (currentSpaceRef.current?.id === spaceId) await leaveSpace();
      await refreshSpaces();
      return true;
    } catch (err) {
      log.error("Failed to end stage from outside it:", err);
      return false;
    }
  }, [userAddress, signed, leaveSpace, refreshSpaces]);

  const toggleMute = useCallback(() => {
    if (myRole === "listener") return;
    const next = !isMuted;
    getStageEngine().muteLocalAudioStream(next);
    setIsMuted(next);
    const space = currentSpaceRef.current;
    if (space && userAddress) {
      // `void`, not bare: a postgrest builder only issues its request inside
      // then(), so an un-awaited chain here sent nothing at all — every remote
      // participant stayed at the is_muted: true written on join, so the room
      // rendered everyone permanently muted however much they talked.
      void signed(
        supabase.from("space_participants")
          .update({ is_muted: next })
          .eq("space_id", space.id)
          .eq("wallet_address", userAddress),
      ).then(({ error }) => {
        if (error) log.error("Failed to persist mute state:", error);
      });
    }
  }, [isMuted, myRole, userAddress, signed]);

  // One hand write at a time: a second tap during the round trip used to
  // lower the hand it had just raised, so the host saw it flash and vanish.
  const handBusyRef = useRef(false);
  // And one second to see it: hands went up and down several times a second
  // because the second tap of a double tap lowered them.
  const handRaisedAtRef = useRef(0);

  const raiseHand = useCallback(async () => {
    const space = currentSpaceRef.current;
    if (!space || !userAddress || myRole !== "listener" || hasRaisedHand || handBusyRef.current) return;
    // Already given a speaker seat but the mic never opened (permission said
    // no, or the pass failed): the hand is the way to try again.
    const mine = participantsRef.current.find(p => sameWallet(p.wallet_address, userAddress));
    if (mine?.role === "speaker") { void upgradeSpeakerRef.current(); return; }
    handBusyRef.current = true;
    let error: { code?: string } | null = null;
    try {
      ({ error } = await signed(
        supabase.from("raise_hand_requests").insert({
          space_id: space.id,
          wallet_address: userAddress,
          username: user?.username || null,
          avatar: persistableAvatar(user?.avatarImageUrl),
          status: "pending",
        }),
      ));
    } finally {
      handBusyRef.current = false;
    }
    // The table is unique on (space, wallet, status), and a pending row
    // outlives a dropped connection while this state does not: a duplicate is
    // the hand already being up, as on web. Anything else never reached the
    // host, and the button must not light up as if it had.
    if (error && error.code !== "23505") {
      log.error("Failed to raise hand:", error);
      toastError(null, t("common.somethingWentWrong"));
      return;
    }
    handRaisedAtRef.current = Date.now();
    setHasRaisedHand(true);
  }, [userAddress, user, myRole, hasRaisedHand, signed]);

  const lowerHand = useCallback(async () => {
    const space = currentSpaceRef.current;
    if (!space || !userAddress || handBusyRef.current || Date.now() - handRaisedAtRef.current < 1000) return;
    handBusyRef.current = true;
    try {
      await signed(
        supabase.from("raise_hand_requests")
          .update({ status: "rejected", resolved_at: new Date().toISOString() })
          .eq("space_id", space.id)
          .eq("wallet_address", userAddress)
          .eq("status", "pending"),
      );
    } finally {
      handBusyRef.current = false;
    }
    setHasRaisedHand(false);
  }, [userAddress, signed]);

  /**
   * Move one person between the speakers and the listeners. False when no
   * seat moved: they had left, or the write was refused. That used to pass in
   * silence, so the host saw nothing happen and had no idea why.
   */
  const setSeatRole = useCallback(async (spaceId: string, walletAddress: string, role: "speaker" | "listener") => {
    const { data, error } = await signed(
      supabase.from("space_participants")
        .update({ role, is_muted: true })
        .eq("space_id", spaceId)
        .eq("wallet_address", walletAddress)
        .is("left_at", null)
        .select("id"),
    );
    if (error) log.error("Failed to change a stage seat:", error);
    return !error && !!data?.length;
  }, [signed]);

  const resolveHand = useCallback(async (spaceId: string, walletAddress: string, status: "approved" | "rejected") => {
    const { error } = await signed(
      supabase.from("raise_hand_requests")
        .update({ status, resolved_at: new Date().toISOString() })
        .eq("space_id", spaceId)
        .eq("wallet_address", walletAddress)
        .eq("status", "pending"),
    );
    if (error) log.error("Failed to resolve a raised hand:", error);
    return !error;
  }, [signed]);

  const approveSpeaker = useCallback(async (walletAddress: string) => {
    const space = currentSpaceRef.current;
    if (!space || myRoleRef.current !== "host") return;

    const moved = await setSeatRole(space.id, walletAddress, "speaker");
    // Clear the request either way: a hand from someone who has left is stale.
    await resolveHand(space.id, walletAddress, moved ? "approved" : "rejected");
    if (!moved) toastError(null, t("stages.couldNotBringUp"));

    // Recount rather than ±1: the arithmetic assumed the promoted wallet was a
    // listener sitting in the count and moved both figures even when it was
    // not, so a promotion could leave the room reporting a listener it did not
    // have.
    await recountSpace(space.id);
  }, [setSeatRole, resolveHand]);

  const declineHand = useCallback(async (walletAddress: string) => {
    const space = currentSpaceRef.current;
    if (!space || myRoleRef.current !== "host") return;
    const done = await resolveHand(space.id, walletAddress, "rejected");
    if (!done) toastError(null, t("stages.couldNotDecline"));
  }, [resolveHand]);

  const removeSpeaker = useCallback(async (walletAddress: string) => {
    const space = currentSpaceRef.current;
    if (!space || myRoleRef.current !== "host") return;

    const moved = await setSeatRole(space.id, walletAddress, "listener");
    if (!moved) toastError(null, t("stages.couldNotRemoveSpeaker"));
    await recountSpace(space.id);
  }, [setSeatRole]);

  const inviteSpeaker = useCallback(async (walletAddress: string) => {
    const space = currentSpaceRef.current;
    if (!space || myRoleRef.current !== "host") return;

    const moved = await setSeatRole(space.id, walletAddress, "speaker");
    if (!moved) toastError(null, t("stages.couldNotBringUp"));
    await recountSpace(space.id);
  }, [setSeatRole]);

  // ── Transcript fetch ───────────────────────────────────────────────────────

  const fetchTranscript = useCallback(async (spaceId: string) => {
    setIsTranscriptLoading(true);
    try {
      // One store for stage and video transcripts alike; the columns are
      // aliased back to the names callers already use.
      const { data, error } = await supabase
        .from("transcripts")
        .select(
          "id, stage_id:source_ref, status, source_language:source_lang, full_text, segments, " +
            "speaker_map, speaker_overrides, summary, chapters, summary_status, " +
            "privacy:visibility, attempts, error, created_at",
        )
        .eq("source_kind", "stage")
        .eq("source_ref", spaceId)
        .order("created_at", { ascending: false })
        .limit(1)
        .single();
      if (error && error.code !== "PGRST116") throw error;
      setTranscript(data as StageTranscript | null);
    } catch (err) {
      log.error("Failed to fetch transcript:", err);
    } finally {
      setIsTranscriptLoading(false);
    }
  }, []);

  // ── Initial fetch + live spaces realtime ──────────────────────────────────

  // Status of every stage the lists hold, so a realtime UPDATE can tell a
  // status change (the lists need re-querying) from a headcount tick (patch the
  // row in place). listener_count moves on every join and leave, and treating
  // those as list changes re-ran three queries per event on every client.
  const knownStatusRef = useRef<Map<string, AudioSpace["status"]>>(new Map());
  useEffect(() => {
    const m = new Map<string, AudioSpace["status"]>();
    for (const list of [liveSpaces, pastSpaces, scheduledSpaces]) {
      for (const sp of list) m.set(sp.id, sp.status);
    }
    knownStatusRef.current = m;
  }, [liveSpaces, pastSpaces, scheduledSpaces]);

  useEffect(() => {
    refreshSpaces();

    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        refreshSpaces();
      }, SPACES_REFRESH_DEBOUNCE_MS);
    };

    const patch = (row: Partial<AudioSpace> & { id: string }) => {
      const apply = (prev: AudioSpace[]) =>
        prev.some((sp) => sp.id === row.id)
          ? prev.map((sp) => (sp.id === row.id ? { ...sp, ...row } : sp))
          : prev;
      setLiveSpaces(apply);
      setScheduledSpaces(apply);
      setPastSpaces(apply);
    };

    // Re-read on every join as well: a broadcast sent while the app was not
    // joined is simply gone, so a stage that started during a dropped socket
    // would otherwise never reach the lists.
    const stopWatching = watchStages((payload: StageChange) => {
      if (payload.eventType === "UPDATE") {
        const next = payload.new;
        const id = next?.id;
        // The broadcast always carries the previous status; the lists' own
        // memory of it is only a fallback.
        const before = payload.old?.status
          ?? (id ? knownStatusRef.current.get(id) : undefined);
        if (id && next?.status && before === next.status) {
          patch(next);
          return;
        }
        // A non-status update to a row none of the lists hold.
        if (id && next?.status && before === undefined && next.status === "ended") return;
      }
      scheduleRefresh();
    }, scheduleRefresh);

    return () => {
      if (timer) clearTimeout(timer);
      stopWatching();
    };
  }, [refreshSpaces]);

  // Memoised because StageProvider hands this straight to its context value and
  // wraps the entire navigator. A fresh object literal gave every consumer —
  // AppDrawer, UploadScreen, every stage modal — a new context value on each of
  // this hook's two dozen state updates, whether or not the field they read had
  // moved.
  //
  // Deps come from Object.values rather than a hand-written list: the shape is a
  // fixed object literal, so the array length is stable across renders, and a
  // 45-name list would drift out of sync the first time a field was added.
  // Front Row — the Blue Whale rung. Sorted HERE rather than in each rail,
  // and that is the point: the carousel, the browse modal and every other
  // surface read this one hook, so a holder who bought the top of the rail
  // gets it everywhere instead of on whichever screen remembered to implement
  // it.
  //
  // Ordering only. Nothing is added to or removed from the list, so a build
  // that cannot reach the endpoint shows exactly what it showed before.
  const { data: frontRow } = useFrontRow();

  // Here rather than in the room, so a minimised speaker is still subtitled.
  useStageCaptionPublisher({
    spaceId: currentSpace?.id ?? null,
    speaking: isConnected && !isMuted && (myRole === "host" || myRole === "speaker"),
    wallet: userAddress ?? null,
    name: user?.displayName || user?.username || "",
    getEngine: getStageEngine,
  });
  const orderedLiveSpaces = useMemo(() => {
    const id = frontRow?.stageId;
    if (!id || liveSpaces.length < 2) return liveSpaces;
    const index = liveSpaces.findIndex(space => space?.id === id);
    // Already first, or not in this list at all — a Front Row bought on a
    // scheduled stage that has not started yet, for instance.
    if (index < 1) return liveSpaces;
    return [liveSpaces[index], ...liveSpaces.slice(0, index), ...liveSpaces.slice(index + 1)];
  }, [liveSpaces, frontRow?.stageId]);

  const fields = {
    liveSpaces: orderedLiveSpaces,
    pastSpaces,
    scheduledSpaces,
    currentSpace,
    participants,
    handRequests,
    isLoading,
    isConnected,
    isMuted,
    myRole,
    hasRaisedHand,
    isModalOpen,
    initialModalView,
    floatingReactions,
    voiceEffect,
    ttsVoices,
    isTtsVoicesLoading,
    isTtsGenerating,
    isRecording,
    activeSpeakerUids,
    seatWallets,
    screenShareUid,
    transcript,
    isTranscriptLoading,
    openModal,
    closeModal,
    createSpace,
    scheduleSpace,
    startScheduledSpace,
    cancelScheduledSpace,
    deleteEndedSpace,
    joinSpace,
    guestListenSpace,
    leaveSpace,
    endSpace,
    endStageById,
    toggleMute,
    raiseHand,
    lowerHand,
    approveSpeaker,
    declineHand,
    removeSpeaker,
    sendReaction,
    dismissFloatingReaction,
    applyVoiceEffect,
    fetchTtsVoices,
    generateTts,
    playingSoundId,
    playSoundEffect,
    stopSoundEffect,
    inviteSpeaker,
    fetchTranscript,
    refreshSpaces,
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => fields, Object.values(fields));
}
