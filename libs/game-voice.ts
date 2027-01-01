/**
 * Voice chat in the online arcade games (Riftoff, Street Slayer co-op,
 * Chartopia's floor). Same rules as the web app's lib/game-voice:
 *
 * The game server says who is in the room (`voice`: an Agora channel, your
 * uid, everyone's uid and name) and how loud each of them should be for you
 * (`vol`: full in a lobby, by distance in the world, enemies included). This
 * joins the room's Agora channel natively (the game itself runs in a WebView,
 * which never touches the mic), plays everyone at the volume the server set,
 * and sends your mic when you turn it on or hold it.
 *
 * Listening starts on its own; the mic stays off (not even captured) until
 * the player asks for it.
 *
 * The Agora engine is shared with calls and stages, so this never releases
 * it: it registers its own handler and leaves its own channel.
 */
import { PermissionsAndroid, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import createAgoraRtcEngine, {
  AudioScenarioType,
  ChannelProfileType,
  ClientRoleType,
  LocalAudioStreamReason,
  LocalAudioStreamState,
  type IRtcEngine,
  type IRtcEngineEventHandler,
  type RtcConnection,
} from 'react-native-agora';
import { fetchAgoraToken } from '../services/supabase';
import { getAuthToken } from './auth.utils';
import { createLogger } from './logger';

const log = createLogger('GameVoice');

export interface VoiceRoster {
  ch: string | null;
  me?: number;
  people?: { uid: number; name: string; id?: string }[];
  guest?: boolean;
}

export interface VoiceVolumes {
  m: 'all' | 'near';
  g: Record<string, number>;
}

export type VoicePhase = 'off' | 'guest' | 'connecting' | 'on' | 'soon' | 'failed';

export interface VoicePerson {
  uid: number;
  name: string;
  here: boolean;
  speaking: boolean;
  gain: number;
  muted: boolean;
}

export interface VoiceState {
  phase: VoicePhase;
  mode: 'all' | 'near';
  live: boolean;
  open: boolean;
  speaking: boolean;
  micBlocked: boolean;
  people: VoicePerson[];
}

/** Agora reports 0..255. */
const SPEAKING_LEVEL = 22;
const MUTES_KEY = 'riftn.gameVoice.muted.v1';

class GameVoice {
  private state: VoiceState = {
    phase: 'off',
    mode: 'all',
    live: false,
    open: false,
    speaking: false,
    micBlocked: false,
    people: [],
  };
  private readonly listeners = new Set<() => void>();
  private ch: string | null = null;
  private me = 0;
  private wallet: string | null = null;
  private names = new Map<number, string>();
  private gains = new Map<number, number>();
  private mutes = new Set<number>();
  private here = new Set<number>();
  private speaking = new Set<number>();
  private engine: IRtcEngine | null = null;
  private joined = false;
  private micReady = false;
  private gen = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private holding = false;
  private handler: IRtcEngineEventHandler;

  constructor() {
    void AsyncStorage.getItem(MUTES_KEY)
      .then((raw) => {
        const list = JSON.parse(raw || '[]');
        if (Array.isArray(list)) for (const n of list.slice(-200)) if (Number.isFinite(n)) this.mutes.add(n);
      })
      .catch(() => undefined);
    this.handler = {
      onJoinChannelSuccess: (c: RtcConnection) => {
        if (c.channelId !== this.ch) return;
        this.joined = true;
        this.set({ phase: 'on' });
        for (const uid of this.names.keys()) this.applyVolume(uid);
        if (this.state.open) void this.openMic(true);
      },
      onUserJoined: (c: RtcConnection, uid: number) => {
        if (c.channelId !== this.ch) return;
        this.here.add(uid);
        this.applyVolume(uid);
        this.paintPeople();
      },
      onUserOffline: (c: RtcConnection, uid: number) => {
        if (c.channelId !== this.ch) return;
        this.here.delete(uid);
        this.speaking.delete(uid);
        this.paintPeople();
      },
      onAudioVolumeIndication: (c: RtcConnection, speakers: { uid?: number; volume?: number }[]) => {
        if (c.channelId !== this.ch) return;
        let changed = false;
        const loud = new Set<number>();
        let mine = false;
        for (const s of speakers || []) {
          const uid = Number(s.uid ?? 0);
          const level = Number(s.volume ?? 0);
          if (uid === 0) mine = level > SPEAKING_LEVEL;
          else if (level > SPEAKING_LEVEL && !this.mutes.has(uid) && (this.gains.get(uid) ?? 1) > 0.02) loud.add(uid);
        }
        if (loud.size !== this.speaking.size || [...loud].some((u) => !this.speaking.has(u))) {
          this.speaking = loud;
          changed = true;
        }
        mine = mine && this.state.live;
        if (mine !== this.state.speaking) this.set({ speaking: mine });
        if (changed) this.paintPeople();
      },
      onLocalAudioStateChanged: (_c: RtcConnection, state: LocalAudioStreamState, reason: LocalAudioStreamReason) => {
        // Said no to the microphone (iOS asks on first use).
        if (state === LocalAudioStreamState.LocalAudioStreamStateFailed && reason === LocalAudioStreamReason.LocalAudioStreamReasonDeviceNoPermission) {
          this.micReady = false;
          this.set({ micBlocked: true, live: false, open: false, speaking: false });
        }
      },
      onError: (err: number, msg: string) => {
        log.warn('Agora error', err, msg);
      },
    };
  }

  // ---------------------------------------------------------------- store

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getState = () => this.state;

  private set(patch: Partial<VoiceState>) {
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }

  private paintPeople() {
    const people: VoicePerson[] = [];
    for (const [uid, name] of this.names) {
      if (uid === this.me) continue;
      people.push({
        uid,
        name,
        here: this.here.has(uid),
        speaking: this.speaking.has(uid),
        gain: this.gains.get(uid) ?? 1,
        muted: this.mutes.has(uid),
      });
    }
    this.set({ people });
  }

  /** The signed-in account, for the token request. */
  setWallet(wallet: string | null | undefined) {
    this.wallet = wallet ? wallet.toLowerCase() : null;
  }

  // ---------------------------------------------------------------- feed

  roster(r: VoiceRoster | null) {
    if (!r || (!r.ch && !r.guest)) {
      this.leave();
      this.names.clear();
      this.set({ phase: 'off', people: [], open: false });
      return;
    }
    if (r.guest || !r.ch) {
      this.leave();
      this.names.clear();
      this.set({ phase: 'guest', people: [] });
      return;
    }
    this.names = new Map((r.people || []).map((p) => [Number(p.uid), String(p.name || '').slice(0, 32)]));
    if (r.ch !== this.ch || (r.me ?? 0) !== this.me) {
      this.leave();
      this.ch = r.ch;
      this.me = r.me ?? 0;
      void this.join();
    }
    this.paintPeople();
  }

  volumes(v: VoiceVolumes | null) {
    if (!v || typeof v !== 'object') return;
    const g = v.g && typeof v.g === 'object' ? v.g : {};
    for (const [k, n] of Object.entries(g)) {
      const uid = Number(k);
      const gain = Math.max(0, Math.min(1, Number(n)));
      if (Number.isFinite(uid) && Number.isFinite(gain)) {
        this.gains.set(uid, gain);
        this.applyVolume(uid);
      }
    }
    const mode = v.m === 'near' ? 'near' : 'all';
    if (mode !== this.state.mode) this.set({ mode });
    this.paintPeople();
  }

  // ---------------------------------------------------------------- channel

  private async join() {
    const gen = ++this.gen;
    const ch = this.ch;
    if (!ch) return;
    this.set({ phase: 'connecting' });
    try {
      if (!(await getAuthToken())) {
        this.set({ phase: 'guest' });
        return;
      }
      let token: { token: string; appId: string; uid: number };
      try {
        token = await fetchAgoraToken(ch, 'publisher', this.me, this.wallet);
      } catch (e) {
        if (gen !== this.gen) return;
        const message = String((e as { message?: string })?.message || '');
        const status = (e as { context?: { status?: number } })?.context?.status;
        // The token service from before game rooms answers them with a flat "not entitled".
        const old = /not entitled/i.test(message) || status === 403 || /non-2xx/i.test(message);
        this.set({ phase: old ? 'soon' : 'failed' });
        this.scheduleRetry(old ? 120_000 : 20_000);
        return;
      }
      if (gen !== this.gen) return;
      const engine = createAgoraRtcEngine();
      this.engine = engine;
      // Already set up by a call or a stage earlier: that answer is not an error here.
      engine.initialize({ appId: token.appId });
      engine.registerEventHandler(this.handler);
      engine.setChannelProfile(ChannelProfileType.ChannelProfileCommunication);
      engine.setClientRole(ClientRoleType.ClientRoleBroadcaster);
      // Game audio from the page keeps playing at media volume alongside voices.
      engine.setAudioScenario(AudioScenarioType.AudioScenarioGameStreaming);
      engine.enableAudio();
      // No capture (no mic light, no prompt) until the player turns the mic on.
      engine.enableLocalAudio(false);
      engine.muteLocalAudioStream(true);
      engine.enableAudioVolumeIndication(200, 3, true);
      engine.setDefaultAudioRouteToSpeakerphone(true);
      this.micReady = false;
      const result = engine.joinChannel(token.token, ch, token.uid ?? this.me, {
        clientRoleType: ClientRoleType.ClientRoleBroadcaster,
        channelProfile: ChannelProfileType.ChannelProfileCommunication,
        publishMicrophoneTrack: false,
        publishCameraTrack: false,
        autoSubscribeAudio: true,
        autoSubscribeVideo: false,
      });
      if (result < 0) throw new Error(`joinChannel ${result}`);
    } catch (e) {
      if (gen !== this.gen) return;
      log.warn('Game voice join failed', e);
      this.set({ phase: 'failed' });
      this.scheduleRetry(20_000);
    }
  }

  private scheduleRetry(ms: number) {
    if (this.retry) clearTimeout(this.retry);
    const gen = this.gen;
    this.retry = setTimeout(() => {
      this.retry = null;
      if (gen === this.gen && this.ch && this.state.phase !== 'on') void this.join();
    }, ms);
  }

  reconnect() {
    if (!this.ch) return;
    const ch = this.ch;
    const me = this.me;
    this.leave();
    this.ch = ch;
    this.me = me;
    void this.join();
  }

  private leave() {
    this.gen++;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    const engine = this.engine;
    this.engine = null;
    if (engine) {
      const steps = [
        () => engine.unregisterEventHandler(this.handler),
        () => engine.muteLocalAudioStream(true),
        () => engine.enableLocalAudio(false),
        () => engine.leaveChannel(),
      ];
      for (const step of steps) {
        try {
          step();
        } catch (e) {
          log.warn('Game voice leave step failed', e);
        }
      }
    }
    this.joined = false;
    this.micReady = false;
    this.here.clear();
    this.speaking.clear();
    this.gains.clear();
    this.ch = null;
    this.me = 0;
    this.set({ live: false, speaking: false, mode: 'all' });
  }

  // ---------------------------------------------------------------- playback

  private applyVolume(uid: number) {
    if (!this.engine || !this.joined) return;
    const gain = this.mutes.has(uid) ? 0 : this.gains.get(uid) ?? 1;
    try {
      this.engine.adjustUserPlaybackSignalVolume(uid, Math.round(gain * 100));
    } catch {
      /* not in the channel yet */
    }
  }

  toggleMute(uid: number) {
    if (this.mutes.has(uid)) this.mutes.delete(uid);
    else this.mutes.add(uid);
    void AsyncStorage.setItem(MUTES_KEY, JSON.stringify([...this.mutes])).catch(() => undefined);
    this.applyVolume(uid);
    this.paintPeople();
  }

  // ---------------------------------------------------------------- mic

  private async openMic(keepOpen: boolean): Promise<boolean> {
    const engine = this.engine;
    if (!engine || !this.joined) return false;
    try {
      if (!this.micReady) {
        if (Platform.OS === 'android') {
          const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
          if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
            this.set({ micBlocked: true, live: false });
            return false;
          }
        }
        if (this.engine !== engine) return false;
        // iOS asks for the microphone here, the first time.
        engine.enableLocalAudio(true);
        engine.updateChannelMediaOptions({ publishMicrophoneTrack: true });
        this.micReady = true;
      }
      engine.muteLocalAudioStream(false);
      this.set({ live: true, open: keepOpen, micBlocked: false });
      return true;
    } catch (e) {
      log.warn('Game voice mic failed', e);
      this.set({ live: false, micBlocked: true });
      return false;
    }
  }

  private closeMic() {
    try {
      this.engine?.muteLocalAudioStream(true);
    } catch {
      /* left */
    }
    this.set({ live: false, open: false, speaking: false });
  }

  async toggleMic() {
    if (this.state.live) this.closeMic();
    else await this.openMic(true);
  }

  async holdStart() {
    if (this.state.open) return;
    this.holding = true;
    const ok = await this.openMic(false);
    if (ok && !this.holding) this.closeMic();
  }

  holdEnd() {
    this.holding = false;
    if (!this.state.open && this.state.live) this.closeMic();
  }
}

export const gameVoice = new GameVoice();
