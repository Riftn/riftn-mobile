import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useAudioRecorder, RecordingPresets, type AudioRecorder } from 'expo-audio';
import { configureForRecording, releaseRecording } from '../libs/audioSession';
import { runWithPermissions } from '../libs/permissions.util';

const MAX_DURATION_MS = 29_000;
const WAVEFORM_BARS = 64;

export interface VoiceNoteResult { uri: string; durationMs: number; mimeType: string }
export interface UseVoiceRecorderOpts {
  onRecordingComplete: (result: VoiceNoteResult) => void;
  onCancel: () => void;
  /** Longest take before it stops itself. Message voice notes keep the 29 second cap; comments pass their badge's. */
  maxDurationMs?: number;
  /** At the limit, stop and wait for Send instead of sending by itself. */
  holdAtLimit?: boolean;
}
export interface VoiceRecorderHandle {
  isRecording: boolean;
  isStopping: boolean;
  /** Recording stopped and the take waits for Send or Cancel. */
  isFull: boolean;
  elapsedMs: number;
  meterBars: number[];
  startRecording: () => Promise<void>;
  holdRecording: () => void;
  stopRecording: () => Promise<void>;
  cancelRecording: () => Promise<void>;
}

export function useVoiceRecorder(callbacks: UseVoiceRecorderOpts): VoiceRecorderHandle {
  const audioRecorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const recordingRef = useRef<AudioRecorder | null>(null);
  const mounted = useRef(true);
  const starting = useRef(false);
  const stopping = useRef(false);
  const cancelled = useRef(false);
  const startedAt = useRef(0);
  /** Duration and pending file write for a stopped take. */
  const held = useRef<{ durationMs: number; stopped: Promise<void> } | null>(null);
  const latest = useRef(callbacks);
  latest.current = callbacks;
  const [isRecording, setIsRecording] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const [isFull, setIsFull] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [meterBars, setMeterBars] = useState<number[]>([]);

  const finish = useCallback(async (cancel: boolean) => {
    if (cancel) cancelled.current = true;
    // A synchronous latch covers two taps in the same render, including auto-stop.
    if (stopping.current) return;
    const rec = recordingRef.current;
    if (!rec) return;
    stopping.current = true;
    if (mounted.current) setIsStopping(true);
    let result: VoiceNoteResult | undefined;
    try {
      let durationMs: number;
      if (held.current) {
        await held.current.stopped;
        durationMs = held.current.durationMs;
      } else {
        const status = rec.getStatus();
        if (status.isRecording) await rec.stop();
        durationMs = status.durationMillis || Date.now() - startedAt.current;
      }
      if (rec.uri && durationMs > 500) {
        result = { uri: rec.uri, durationMs, mimeType: Platform.OS === 'ios' ? 'audio/m4a' : 'audio/mp4' };
      }
    } catch (error) {
      console.error('[VoiceRecorder] stop error', error);
    } finally {
      recordingRef.current = null;
      held.current = null;
      await releaseRecording().catch(() => {});
      stopping.current = false;
      if (mounted.current) {
        setIsRecording(false);
        setIsStopping(false);
        setIsFull(false);
        setElapsedMs(0);
        setMeterBars([]);
      }
    }
    if (!mounted.current) return;
    if (result && !cancelled.current) latest.current.onRecordingComplete(result);
    else latest.current.onCancel();
  }, []);

  const stopRecording = useCallback(() => finish(false), [finish]);
  const cancelRecording = useCallback(() => finish(true), [finish]);

  const holdRecording = useCallback((duration?: number) => {
    if (stopping.current || held.current) return;
    const rec = recordingRef.current;
    if (!rec) {
      // Releasing while permission is pending must not start a hidden recording.
      if (starting.current) cancelled.current = true;
      return;
    }
    const limit = latest.current.maxDurationMs ?? MAX_DURATION_MS;
    const durationMs = Math.min(duration ?? (rec.getStatus().durationMillis || Date.now() - startedAt.current), limit);
    if (durationMs <= 500) { void cancelRecording(); return; }
    const stopped = rec.stop().catch(error => {
      console.error('[VoiceRecorder] stop error', error);
      cancelled.current = true;
    });
    held.current = { durationMs, stopped };
    setElapsedMs(durationMs);
    setIsFull(true);
  }, [cancelRecording]);

  useEffect(() => {
    if (!isRecording || isFull) return;
    const timer = setInterval(() => {
      const elapsed = Date.now() - startedAt.current;
      const limit = latest.current.maxDurationMs ?? MAX_DURATION_MS;
      setElapsedMs(latest.current.holdAtLimit ? Math.min(elapsed, limit) : elapsed);
      if (elapsed >= limit) {
        if (!latest.current.holdAtLimit) void stopRecording();
        else holdRecording(limit);
        return;
      }
      try {
        const level = recordingRef.current?.getStatus().metering;
        const normalized = level == null || level <= -160 ? 0.05 : Math.max(0.05, Math.min(1, (level + 40) / 40));
        setMeterBars(bars => [...bars.slice(-(WAVEFORM_BARS - 1)), normalized]);
      } catch {}
    }, 150);
    return () => clearInterval(timer);
  }, [isRecording, isFull, stopRecording, holdRecording]);

  const startRecording = useCallback(async () => {
    if (starting.current || stopping.current || recordingRef.current) return;
    starting.current = true;
    cancelled.current = false;
    let ownsSession = false;
    try {
      let allowed = false;
      await runWithPermissions(['microphone'], async () => { allowed = true; });
      if (!mounted.current || cancelled.current) return;
      if (!allowed) { latest.current.onCancel(); return; }
      ownsSession = true;
      await configureForRecording();
      await audioRecorder.prepareToRecordAsync();
      if (!mounted.current || cancelled.current) {
        await audioRecorder.stop().catch(() => {});
        return;
      }
      audioRecorder.record();
      recordingRef.current = audioRecorder;
      startedAt.current = Date.now();
      ownsSession = false; // finish/unmount now owns releasing this session.
      setIsRecording(true);
      setElapsedMs(0);
      setMeterBars([]);
    } catch (error) {
      console.error('[VoiceRecorder] start error', error);
      await audioRecorder.stop().catch(() => {});
      if (mounted.current) latest.current.onCancel();
    } finally {
      if (ownsSession) await releaseRecording().catch(() => {});
      starting.current = false;
    }
  }, [audioRecorder]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancelled.current = true;
      const rec = recordingRef.current;
      if (rec && !stopping.current) {
        recordingRef.current = null;
        void (held.current?.stopped ?? rec.stop()).catch(() => {}).finally(() => releaseRecording().catch(() => {}));
      }
    };
  }, []);

  return { isRecording, isStopping, isFull, elapsedMs, meterBars, startRecording, stopRecording, cancelRecording, holdRecording };
}
