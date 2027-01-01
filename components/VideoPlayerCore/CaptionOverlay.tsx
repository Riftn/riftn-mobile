import { QualityRows } from "./QualityRows";
import { useTranslation as _useCopy } from 'react-i18next';
import { MediaControlIcon } from "../common/MediaControlGlyph";
/**
 * Subtitles for the mobile video player.
 *
 * Mobile had none at all — the web player has had a CC button since June and
 * the app shipped without one. The transcript itself is written by the sweeper
 * before anybody watches, so this is a reader: pick a language, read the line
 * that matches the playhead.
 *
 * Timing comes from the player's own `timeUpdate` position rather than a timer
 * of our own, so captions stay glued to the frame through a seek, a pause and
 * a playback-rate change without any of them being special-cased.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import Icon from '../ui/Icon';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { VideoPlayer } from 'expo-video';
import {
  useTranscript,
  useTranscriptTranslation,
  type TranscriptSegment,
} from '../../hooks/useTranscript';
import { useDubSettings, setDubSettings } from '../../hooks/useVideoDub';
import { useVoiceDub, baseLang, findVoice, speechAvailable } from '../../hooks/useVoiceDub';
import { useCachedVideoDub } from '../../hooks/useCachedVideoDub';
import { useCachedDubAudio } from '../../hooks/useCachedDubAudio';
import { hasCachedDubLanguage } from '../../libs/cached-dub-languages';
import { useDubDiscovery } from '../../hooks/useDubDiscovery';
import { useMediaVolume } from '../../libs/video-preferences';
import { toastInfo } from '../../libs';
import {
  SUBTITLE_LANGUAGES,
  SUBTITLE_SIZES,
  getSubtitleLang,
  getSubtitleSize,
  getSubtitlesEnabled,
  setSubtitleLang,
  setSubtitlesEnabled,
  splitIntoLines,
  type SubtitleSize,
} from '../../libs/subtitlePrefs';
import {
  useTranscriptCorrections,
  applyCorrections,
} from '../../hooks/useTranscriptCorrections';
import CaptionFixSheet from './CaptionFixSheet';
import SheetModal from '../ui/SheetModal';

/** How far the caption line sits above the player's bottom chrome. */
const CAPTION_LIFT = 14;

interface Props {
  /** Numeric post id. The overlay renders nothing without one. */
  tokenId?: number | string | null;
  /** Playhead in milliseconds, from the player's timeUpdate. */
  positionMs: number;
  /** Hide the button with the rest of the chrome, but keep the text on. */
  controlsVisible?: boolean;
  /** Lift the caption line above whatever sits at the bottom of the player. */
  bottomOffset?: number;
  /**
   * Width over height of the picture, when it is fitted whole (contain) and
   * may be letterboxed inside a taller box. The line then sits on the lower
   * part of the picture itself instead of somewhere in the box.
   */
  videoAspect?: number | null;
  /** The video's player — the dub follows its clock and keeps its audio quiet. */
  player?: VideoPlayer | null;
  /** Unused since the dub reads play state off the player; kept for callers. */
  isPlaying?: boolean;
  /** Draw no button of its own: a host menu drives it through onControls. */
  hideButton?: boolean;
  /** Hands the host the subtitle switch and the language sheet. */
  onControls?: (controls: CaptionControls | null) => void;
  onDubAvailableChange?: (available: boolean) => void;
}

export type CaptionControls = {
  enabled: boolean;
  loading: boolean;
  toggle: () => void;
  openLanguages: () => void;
};

const CaptionOverlay: React.FC<Props> = ({
  tokenId,
  positionMs,
  controlsVisible = true,
  bottomOffset = 64,
  videoAspect = null,
  player = null,
  hideButton = false,
  onControls,
  onDubAvailableChange,
}) => {
  const { t: _copy } = _useCopy();
  const { t, i18n } = useTranslation();
  // Before the `!ref` early return below, so the hook order never changes.
  const insets = useSafeAreaInsets();
  const ref = useMemo(() => {
    const n = typeof tokenId === 'string' ? parseInt(tokenId, 10) : tokenId ?? 0;
    return Number.isFinite(n) && n > 0 ? String(n) : null;
  }, [tokenId]);

  const [enabled, setEnabled] = useState<boolean>(getSubtitlesEnabled);
  const [lang, setLang] = useState<string>(getSubtitleLang);
  const [size] = useState<SubtitleSize>(getSubtitleSize);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const [fixOpen, setFixOpen] = useState(false);
  // It listens to the keyboard and keeps a draft: not on a player nobody fixes a line on.
  const [fixSeen, setFixSeen] = useState(false);
  if (fixOpen && !fixSeen) setFixSeen(true);
  const { on: dubOn, lang: dubPref } = useDubSettings();

  const [audible, setAudible] = useState(false);
  const masterVolume = useMediaVolume();
  useEffect(() => {
    if (!player) { setAudible(false); return; }
    const update = () => setAudible(player.playing && !player.muted && masterVolume > 0);
    update();
    const playSub = player.addListener('playingChange', update);
    const muteSub = player.addListener('mutedChange', update);
    const volumeSub = player.addListener('volumeChange', update);
    return () => { playSub.remove(); muteSub.remove(); volumeSub.remove(); };
  }, [player, masterVolume]);

  // Listening prepares a dub without playing it. Opening captions also reads
  // the transcript; automatic preparation never starts a missing transcript.
  const { transcript, status, inFlight, canRetry, start } = useTranscript(
    'video',
    ref,
    !!ref && (enabled || pickerOpen || audible),
  );

  const isReady = status === 'ready';

  // Treat "same as the spoken language" as original — translating en→en
  // produces garbled duplicates and costs a call.
  const sourceLang = (transcript?.source_lang ?? '').toLowerCase().split('-')[0];
  const targetLang = useMemo(() => {
    const l = (lang || '').toLowerCase();
    if (!l || l === 'original') return 'original';
    const base = l.split('-')[0];
    if (sourceLang && base === sourceLang) return 'original';
    if (!sourceLang && base === 'en') return 'original';
    return l;
  }, [lang, sourceLang]);

  const { translation } = useTranscriptTranslation(
    transcript?.id ?? null,
    targetLang,
    !!ref && enabled && isReady && targetLang !== 'original',
  );

  // The dub is spoken on the device from the translated transcript, in the
  // language it was switched on in — the caption language from this sheet,
  // the app language from the post menu. Speaking the video's own language
  // over itself would be noise, so that case is simply off.
  const dubLang = useMemo(() => {
    const l = dubPref || (targetLang !== 'original' ? targetLang : i18n.resolvedLanguage || i18n.language);
    return sourceLang && l && baseLang(l) !== sourceLang ? l : null;
  }, [dubPref, targetLang, i18n.resolvedLanguage, i18n.language, sourceLang]);
  const [voiceSupported, setVoiceSupported] = useState<boolean | null>(null);
  const [dubFailed, setDubFailed] = useState(false);
  const [audioFailed, setAudioFailed] = useState(false);
  useEffect(() => {
    setVoiceSupported(null);
    setDubFailed(false);
    setAudioFailed(false);
    if (!speechAvailable) { setVoiceSupported(false); return; }
    if (!audible || !dubLang) return;
    let cancelled = false;
    void findVoice(dubLang).then((voice) => {
      if (!cancelled) setVoiceSupported(voice !== null);
    });
    return () => { cancelled = true; };
  }, [audible, dubLang, transcript?.id]);
  const wantDub = dubOn && isReady && !!dubLang && !!player && (hasCachedDubLanguage(dubLang) || voiceSupported === true);
  const prepareDub = audible && isReady && !!dubLang && !!player && (hasCachedDubLanguage(dubLang) || voiceSupported === true);
  // Let viewers set both levels while a selected dub is loading or muted.
  const dubControlsAvailable = !!ref && dubOn && !!player && (!sourceLang || !!dubLang);
  useEffect(() => { onDubAvailableChange?.(dubControlsAvailable); }, [dubControlsAvailable, onDubAvailableChange]);
  useEffect(() => () => onDubAvailableChange?.(false), [onDubAvailableChange]);
  // Same query as the captions when both are in one language, so the second
  // one is a cache read.
  const { translation: dubTranslation } = useTranscriptTranslation(
    transcript?.id ?? null,
    dubLang ?? 'original',
    !!ref && prepareDub,
  );
  // A finished dub is looked up ahead of the switch, so it starts at once
  // when switched on. A new one is only made for a viewer who has switched
  // the dub on: a render takes the server minutes per video.
  const cachedDub = useCachedVideoDub(transcript?.id ?? null, dubLang, prepareDub && dubTranslation?.status === 'ready', dubOn);
  const cachedUrl = wantDub && !audioFailed ? cachedDub?.audioUrl ?? null : null;
  useVoiceDub({
    player,
    segments: dubTranslation?.status === 'ready' ? dubTranslation.segments : null,
    lang: dubLang,
    enabled: wantDub && audible && !cachedUrl && !dubFailed,
    onFailed: () => setDubFailed(true),
  });
  useCachedDubAudio(player, cachedUrl, () => setAudioFailed(true));
  const preferredLanguage = i18n.resolvedLanguage || i18n.language;
  useDubDiscovery(player, ref, sourceLang, preferredLanguage,
    isReady && (hasCachedDubLanguage(preferredLanguage) || (dubLang === preferredLanguage && voiceSupported === true)),
    dubOn, () => setPickerOpen(true));
  const remoteUnavailable = audioFailed || !hasCachedDubLanguage(dubLang) || cachedDub?.status === 'failed' || cachedDub?.status === 'unavailable';
  // The device voice reads the lines until the creator-voice track lands.
  const deviceVoicePlaying = dubTranslation?.status === 'ready' && voiceSupported && !dubFailed;
  const creatorVoiceComing = !cachedUrl && !audioFailed && (cachedDub?.status === 'pending' || cachedDub?.status === 'processing');
  const dubHint = !dubOn || !audible || !dubLang
    ? null
    : ((dubFailed || voiceSupported === false) && remoteUnavailable) || dubTranslation?.status === 'failed'
    ? t('dub.unavailable')
    : cachedUrl ? null
    : deviceVoicePlaying ? (creatorVoiceComing ? t('dub.creatorVoiceSoon') : null)
    : t('dub.preparing');

  // Captions on a language pick that; captions on Original borrow the app's
  // language. Either way it has to differ from what was spoken — an English
  // viewer on an English video has nowhere to go, and the pill says so by
  // dimming rather than switching on and doing nothing.
  const nextDubLang = useMemo(() => {
    const l = baseLang(targetLang !== 'original' ? targetLang : i18n.language);
    return l && l !== sourceLang ? l : null;
  }, [targetLang, i18n.language, sourceLang]);

  const dubPossible = !!player && (dubOn || !!nextDubLang);

  const toggleDub = (next: boolean) => {
    if (!next) {
      setDubSettings({ on: false });
      return;
    }
    if (!nextDubLang) return;
    setDubSettings({ on: true, lang: nextDubLang });
    // On anyway — the transcript may arrive later, but a missing voice will
    // not, and silence with no reason given reads as broken.
    void findVoice(nextDubLang).then((voice) => {
      if (voice === null && !hasCachedDubLanguage(nextDubLang)) toastInfo(t('dub.noVoice'));
    });
  };

  // Picking a language is picking what you hear too: a language the video was
  // not spoken in switches the dubbed audio on in that language, and Original
  // (or the spoken language) goes back to the original audio.
  const pickDubForLanguage = (code: string) => {
    const l = baseLang(code);
    const spoken = sourceLang || 'en';
    if (code === 'original' || !l || l === spoken) {
      if (dubOn || dubPref) setDubSettings({ on: false, lang: null });
      return;
    }
    if (!player) return;
    setDubSettings({ on: true, lang: l });
    void findVoice(l).then((voice) => {
      if (voice === null && !hasCachedDubLanguage(l)) toastInfo(t('dub.noVoice'));
    });
  };

  // Fixes other viewers have had accepted. Applied to the transcript's own
  // segments before the overlay re-wraps them: corrections are keyed on the
  // segment index, and a wrapped display line has no stable identity.
  const { accepted } = useTranscriptCorrections(
    transcript?.id ?? null,
    !!ref && enabled && isReady,
  );

  const lines: TranscriptSegment[] = useMemo(() => {
    if (!isReady) return [];
    const original = applyCorrections(transcript?.segments ?? [], accepted);
    const base =
      targetLang === 'original' || translation?.status !== 'ready'
        ? original
        : // A fix is written against a line in the source language; there is
          // no honest way to graft it onto a machine translation of that line.
          translation.segments;
    return splitIntoLines(base, 42);
  }, [isReady, targetLang, translation, transcript, accepted]);

  /**
   * Which of the transcript's own segments is playing — the index a correction
   * is filed against. Null before the first line and in any gap between them.
   */
  const activeSegment = useMemo(() => {
    const segments = transcript?.segments ?? [];
    if (!segments.length) return null;
    const t = positionMs / 1000;
    const index = segments.findIndex((s) => t >= s.start && t < s.end);
    if (index < 0) return null;
    return { index, text: accepted.get(index)?.text ?? segments[index].text };
  }, [transcript, positionMs, accepted]);

  // Walk the cursor rather than scanning the array every tick — a long video
  // is thousands of lines and this runs four times a second.
  const cursor = useRef(0);
  const [text, setText] = useState('');

  // A new line set (another video, or a language change) invalidates the
  // cursor; the scan below only ever nudges it one step at a time.
  useEffect(() => {
    cursor.current = 0;
  }, [lines]);

  useEffect(() => {
    if (!enabled || !lines.length) {
      if (text) setText('');
      return;
    }
    const t = positionMs / 1000;
    let i = cursor.current;
    while (i < lines.length - 1 && lines[i].end <= t) i++;
    while (i > 0 && lines[i].start > t) i--;
    cursor.current = i;
    const seg = lines[i];
    const next = seg && t >= seg.start && t < seg.end ? seg.text : '';
    if (next !== text) setText(next);
  }, [positionMs, lines, enabled, text]);

  // For a host drawing the switch itself. The toggle is read through a ref so
  // the handed-over function never goes stale.
  const toggleRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!onControls) return;
    onControls(ref ? {
      enabled,
      loading: inFlight,
      toggle: () => toggleRef.current(),
      openLanguages: () => setPickerOpen(true),
    } : null);
  }, [onControls, ref, enabled, inFlight]);
  useEffect(() => {
    if (!onControls) return;
    return () => onControls(null);
  }, [onControls]);

  if (!ref) return null;

  const onToggle = () => {
    if (!isReady && !inFlight) {
      // The sweeper usually got here first. If it has not, ask once — and stop
      // asking when the run has spent its attempts, rather than spinning.
      if (canRetry) void start();
      setEnabled(true);
      setSubtitlesEnabled(true);
      return;
    }
    const next = !enabled;
    setEnabled(next);
    setSubtitlesEnabled(next);
  };

  toggleRef.current = onToggle;

  const fontSize = SUBTITLE_SIZES[size];
  // A little above the controls, not tight against them.
  const captionBottom = captionBottomFor(bottomOffset, box, videoAspect) + CAPTION_LIFT;

  return (
    <>
      {/* Measures the box the line is placed in, for a letterboxed picture. */}
      {!!videoAspect && (
        <View
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            setBox((prev) => (prev && prev.width === width && prev.height === height ? prev : { width, height }));
          }}
        />
      )}
      {enabled && !!text && (
        <View
          pointerEvents="none"
          style={[styles.captionRow, { bottom: captionBottom }]}
        >
          {/* Two lines at most: a long translated line grows upward from the
              bottom and would otherwise climb into the middle of the picture. */}
          <Text numberOfLines={2} style={[styles.caption, { fontSize, lineHeight: fontSize * 1.35 }]}>
            {text}
          </Text>
        </View>
      )}

      {!hideButton && <Pressable
        // A tap or hold opens on release, so the opening finger never lands
        // on the new modal's backdrop and immediately dismisses it.
        onPress={() => setPickerOpen(true)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={enabled ? _copy("copy.ea577b10b85f", { defaultValue: "Subtitles on" }) : _copy("copy.6a5216300cb9", { defaultValue: "Subtitles off" })}
        accessibilityState={{ selected: enabled, busy: inFlight }}
        style={[
          styles.ccButton,
          { opacity: controlsVisible ? 0.9 : 0 },
        ]}
        pointerEvents={controlsVisible ? 'auto' : 'none'}
      >
        <MediaControlIcon name="Captions" />
      </Pressable>}

      <SheetModal
        visible={pickerOpen}
        onRequestClose={() => setPickerOpen(false)}
      >
        {/* Built while it is open only (the drawer keeps what it showed last on
            its way out): opening a post draws its player nine times, and with
            subtitles on every tick draws this again, thirty rows and all. */}
        {pickerOpen && <>
        <Pressable style={styles.backdrop} onPress={() => setPickerOpen(false)} />
        {/* Edge-to-edge Modal: the last language row has to clear the nav bar. */}
        <View style={[styles.sheet, { paddingBottom: Math.max(24, insets.bottom + 12) }]}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{t('subtitles.title')}</Text>
            {/* The switch, then the close button with room between them, so
                neither is pressed by mistake. */}
            <View style={styles.sheetHeaderActions}>
              <Pressable
                onPress={onToggle}
                accessibilityRole="switch"
                accessibilityState={{ checked: enabled }}
                style={[styles.pill, styles.headerPill, enabled && styles.pillOn]}
              >
                <Text style={styles.pillText}>{enabled ? t('subtitles.on') : t('subtitles.off')}</Text>
              </Pressable>
              <Pressable
                onPress={() => setPickerOpen(false)}
                accessibilityRole="button"
                accessibilityLabel={t('common.close')}
                hitSlop={8}
                style={styles.sheetClose}
              >
                <Icon name="X" size={22} color="rgba(255,255,255,0.7)" />
              </Pressable>
            </View>
          </View>

          <QualityRows player={player} />
          {/* Audio: the original track, or the same lines spoken by the
              device's voice in the caption language. */}
          <View style={styles.audioRow}>
            <Text style={styles.audioLabel}>{t('dub.audio')}</Text>
            <View style={styles.audioPills}>
              <Pressable onPress={() => toggleDub(false)} style={[styles.pill, !dubOn && styles.pillOn]}>
                <Text style={styles.pillText}>{t('dub.original')}</Text>
              </Pressable>
              <Pressable
                onPress={() => toggleDub(true)}
                disabled={!dubPossible}
                style={[styles.pill, dubOn && styles.pillOn, !dubPossible && styles.pillOff]}
              >
                <Text style={styles.pillText}>{t('dub.dubbed')}</Text>
              </Pressable>
            </View>
          </View>
          {dubOn && !!dubHint && (
            <Text style={styles.sheetHint}>{dubHint}</Text>
          )}

          {!isReady && (
            <Text style={styles.sheetHint}>
              {inFlight
                ? t('subtitles.writing')
                : status === 'empty'
                ? t('subtitles.noSpeech')
                : status === 'failed'
                ? t('subtitles.failed')
                : t('subtitles.preparing')}
            </Text>
          )}

          {/* Auto-captions get names, accents and jargon wrong, and the person
              who can hear the difference is the one watching. Offered only for
              the original language: a fix is written against the source line,
              and grafting it onto a machine translation would be a guess. */}
          {isReady && targetLang === 'original' && (
            <Pressable
              onPress={() => {
                setPickerOpen(false);
                setFixOpen(true);
              }}
              style={styles.langRow}
            >
              <Text style={styles.langText}>{t('subtitles.fixLine')}</Text>
              <Icon name="SquarePen" size={16} color="rgba(255,255,255,0.6)" />
            </Pressable>
          )}

          <ScrollView style={styles.langList}>
            {SUBTITLE_LANGUAGES.map((l) => (
              <Pressable
                key={l.code}
                onPress={() => {
                  setLang(l.code);
                  setSubtitleLang(l.code);
                  pickDubForLanguage(l.code);
                  if (!enabled) {
                    setEnabled(true);
                    setSubtitlesEnabled(true);
                  }
                  setPickerOpen(false);
                }}
                style={styles.langRow}
              >
                <Text style={[styles.langText, lang === l.code && styles.langTextOn]}>
                  {l.name}
                </Text>
                {lang === l.code && (
                  <Icon name="Check" size={16} color="#FFFFFF" />
                )}
              </Pressable>
            ))}
          </ScrollView>
        </View>
        </>}
      </SheetModal>

      {fixSeen && <CaptionFixSheet
        visible={fixOpen}
        onClose={() => setFixOpen(false)}
        transcriptId={transcript?.id ?? null}
        segmentIndex={activeSegment?.index ?? null}
        originalText={activeSegment?.text ?? ''}
      />}
    </>
  );
};

/**
 * Where the caption line's foot goes, measured up from the bottom of the box.
 * Never lower than the controls (`bottomOffset`); with a letterboxed picture it
 * rises to just inside the picture's own lower edge, so it reads on the video
 * rather than in the bars, and it never sits higher than the lower part of it.
 */
function captionBottomFor(
  bottomOffset: number,
  box: { width: number; height: number } | null,
  videoAspect: number | null,
): number {
  if (!box || !videoAspect || !(videoAspect > 0) || box.width <= 0 || box.height <= 0) return bottomOffset;
  const pictureHeight = Math.min(box.height, box.width / videoAspect);
  const bar = Math.max(0, (box.height - pictureHeight) / 2);
  if (bar < 1) return bottomOffset;
  return Math.max(bottomOffset, Math.round(bar + Math.min(16, pictureHeight * 0.06)));
}

const styles = StyleSheet.create({
  captionRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: 16,
    zIndex: 20,
  },
  // Solid white with a dark edge, on a light shade: readable over bright and
  // dark pictures alike, in every script.
  caption: {
    color: '#FFFFFF',
    fontWeight: '700',
    textAlign: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
    textShadowColor: 'rgba(0,0,0,0.95)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  ccButton: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    zIndex: 21,
  },
  backdrop: { flex: 1 },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '70%',
    backgroundColor: '#0B0B0C',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingBottom: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
  },
  sheetTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  sheetHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  headerPill: { minWidth: 48, height: 32, paddingVertical: 0, justifyContent: 'center', alignItems: 'center' },
  sheetClose: { width: 32, height: 32, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  sheetHint: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 12,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  pillOn: { backgroundColor: 'rgba(255,255,255,0.15)' },
  pillOff: { opacity: 0.4 },
  pillText: { color: '#FFFFFF', fontSize: 11 },
  audioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  audioLabel: { color: 'rgba(255,255,255,0.6)', fontSize: 12 },
  audioPills: { flexDirection: 'row', gap: 6 },
  langList: { paddingHorizontal: 8 },
  langRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  langText: { color: 'rgba(255,255,255,0.7)', fontSize: 14 },
  langTextOn: { color: '#FFFFFF' },
});

export default CaptionOverlay;
