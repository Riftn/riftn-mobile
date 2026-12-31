import FeedbackLink from '../components/FeedbackLink';
import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
/**
 * ConverterScreen
 * ===============
 * Native port of the web converter (dehub.io/converter). Paste a link to a
 * video you own on another platform, confirm the rights, and it publishes to
 * your profile as a Riftn post.
 *
 * The queue is the point. Imports are minutes long and a source can rate-limit
 * us for a stretch, so the backend keeps a rate-limited job and re-runs it
 * itself rather than failing it — which means this screen is a paste box over
 * a list of tiles, not a form that locks while one runs. Queue as many as you
 * like, close the app, come back to them.
 *
 * Polling, not sockets: five seconds while anything can still change, nothing
 * at all once the list is static. There is no server-side record beyond Bull,
 * so the list IS the state.
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  View,
  Text,
  TextInput,
  FlatList,
  Pressable,
  ActivityIndicator,
  StyleSheet,
  Linking,
} from 'react-native';
import { TERMS_OF_SERVICE_LINK } from '../config/links';
import SmartImage from "../components/common/SmartImage";
import * as Clipboard from 'expo-clipboard';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../components/ScreenHeader';
import { PageSection, ScenePane } from '../components/page/PageKit';
import { BringTabs, type BringPart } from '../components/Converter/BringTabs';
import Icon from '../components/ui/Icon';
import { SignInPrompt } from '../components/auth/SignInGate';
import { useAuthState, useUser } from '../context/AuthContext';
import { toastError, toastInfo, toastSuccess } from '../libs';
import { ScreenNames } from '../navigation/ScreenNames';
import {
  CONVERTER_SOURCES,
  converterSourceList,
  defaultMediaKind,
  detectConverterSource,
  isYouTubeMusicLink,
  type MediaKind,
} from '../libs/converter-sources';
import {
  cancelConverterImport,
  listConverterImports,
  MUSIC_CATEGORY,
  previewConverterImport,
  queueConverterImport,
  type ConverterImport,
} from '../services/converter.service';
import { SettingsToggleRow } from '../components/Settings/SettingsPrimitives';
import GlassModal from '../components/ui/GlassModal';
import SheetTitle from '../components/ui/SheetTitle';
import MintChainSheet from '../components/common/MintChainSheet';
import EditionOptions from '../components/Collect/EditionOptions';
import type { EditionChoice } from '../services/nft.service';
import { canMint, markForMint, useConverterMint, wantsMint } from '../hooks/useConverterMint';
import { getDefaultChainId } from '../libs/defaultChain';
import PodcastImportSection from '../components/Converter/PodcastImportSection';
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";
import StatusNote from '../components/ui/StatusNote';
import { DIGITAL_PURCHASES_ENABLED } from "../config/storefront";

/** Tiles a creator has waved off, per install. Finished and failed imports
 * stay on the server for a day and a week respectively — long enough to be
 * useful next time the app opens, long enough to be clutter once read.
 * Dismissing is local because it is a preference about a view, not a fact
 * about the job. */
const DISMISSED_KEY = 'dehub:converter:dismissed';

/** Live means "still going to change on its own", which is what decides
 * whether the screen keeps polling. `delayed` is in here on purpose: that is
 * a rate-limited job waiting out its backoff, not a finished one. */
function isLive(job: ConverterImport): boolean {
  return job.state === 'active' || job.state === 'waiting' || job.state === 'delayed';
}

/**
 * What a tile shows as its art.
 *
 * `thumbnailUrl` is whatever the source published and only exists once the
 * metadata fetch has landed. The YouTube fallback needs no fetch at all, which
 * is why a YouTube tile has art the instant the link is pasted and the other
 * twenty fill in a moment later.
 */
function thumbnailFor(job: ConverterImport): string | null {
  if (job.thumbnailUrl) return job.thumbnailUrl;
  if (job.youtubeVideoId) return `https://i.ytimg.com/vi/${job.youtubeVideoId}/mqdefault.jpg`;
  return null;
}

/** Where a job came from. The server sends the name; the id lookup covers
 * jobs queued before it did. */
function sourceLabelFor(job: ConverterImport): string | null {
  if (job.sourceLabel) return job.sourceLabel;
  const known = CONVERTER_SOURCES.find(source => source.id === job.sourceId);
  if (known) return known.label;
  return job.url ? detectConverterSource(job.url)?.label ?? null : null;
}

/** White on the thumbnail in every theme: light mode turns a plain white around. */
const ON_IMAGE = { color: 'hsla(0, 0%, 100%, 1)' };

type Props = { part?: BringPart; onPart?: (part: BringPart) => void };
const stay = () => undefined;

export default function ConverterScreen({ part = 'link', onPart = stay }: Props) {
  const { isSignedIn } = useAuthState();
  const user = useUser();
  const account = user?.address || user?.walletAddress || user?.id;
  // Keep history and retry relationships local to this signed-in session.
  return <ConverterSession key={isSignedIn ? account ?? 'signed-in' : 'guest'} intake={part} onPart={onPart} />;
}

function ConverterSession({ intake, onPart }: { intake: BringPart; onPart: (part: BringPart) => void }) {
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const submittingRef = useRef(false);
  const [previous, setPrevious] = useState<Set<string>>(new Set());

  const { t } = useTranslation();
  const { isSignedIn, needsUsername } = useAuthState();

  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();

  const [url, setUrl] = useSurfaceDraft("screens/ConverterScreen.tsx:url", '');
  /** What the creator picked, or null while they have not. Null means "follow
   * the link" — a SoundCloud paste should not need a tap to say audio, and a
   * Pinterest one should not need a tap to say pictures. */
  const [pickedKind, setPickedKind] = useState<MediaKind | null>(null);
  /** The link waiting on the review sheet, or null when nothing is. */
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewName, setReviewName] = useSurfaceDraft("screens/ConverterScreen.tsx:reviewName", '');
  const [reviewDescription, setReviewDescription] = useSurfaceDraft("screens/ConverterScreen.tsx:reviewDescription", '');
  const [reviewRotation, setReviewRotation] = useState<0 | 90 | 180 | 270>(0);
  const [reviewMuted, setReviewMuted] = useState(false);
  const [reviewMusic, setReviewMusic] = useState(false);
  /** Off for every import until turned on. */
  const [reviewMint, setReviewMint] = useState(false);
  const [reviewEdition, setReviewEdition] = useState<{ value: EditionChoice; valid: boolean }>({ value: {}, valid: true });
  const [reviewIsLive, setReviewIsLive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [imports, setImports] = useState<ConverterImport[]>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  /** What each job was last announced as, so a five-second poll does not
   * toast the same thing twelve times a minute. */
  const announced = useRef(new Map<string, string>());
  /** Whether the first list has landed. Everything in it is history — someone
   * reopening the app should not be told about an import that hit a rate
   * limit while they were away as though it just happened. */
  const seeded = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void AsyncStorage.getItem(DISMISSED_KEY)
      .then(raw => {
        if (cancelled || !raw) return;
        setDismissed(new Set(JSON.parse(raw) as string[]));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  /** The source of whatever is currently in the box, if it is one we take. */
  const pastedSource = detectConverterSource(url);
  /** What this paste will publish as. The creator's pick wins, but only while
   * the pasted link can actually do it — pasting a SoundCloud link after
   * choosing Pictures must not silently queue something the server refuses. */
  const mediaKind: MediaKind = (() => {
    if (!pastedSource) return pickedKind ?? 'video';
    if (pickedKind && pastedSource.media.includes(pickedKind)) return pickedKind;
    return defaultMediaKind(pastedSource);
  })();

  const statusLabel = useCallback(
    (job: ConverterImport): string => {
      if (job.state === 'cancelled') return t('cards.statusCancelled');
      if (job.state === 'completed') {
        return job.result?.duplicate ? t('converter.statusAlreadyHere') : t('converter.statusImported');
      }
      if (job.state === 'failed') return t('converter.statusFailed');
      if (job.rateLimited && isLive(job)) return t('converter.statusRateLimited');
      if (job.state === 'active') {
        if (job.phase === 'processing') return t('converter.statusProcessing');
        if (job.phase === 'publishing') return t('converter.statusPublishing');
        return job.percent
          ? t('converter.statusDownloadingPercent', { percent: job.percent })
          : t('converter.statusDownloading');
      }
      return t('converter.statusQueued');
    },
    [t],
  );

  /** The line under the title. A queued job says why it is queued — "waiting"
   * with no reason is the state people re-paste a link over. */
  const statusDetail = useCallback(
    (job: ConverterImport): string | null => {
      if (job.state === 'cancelled') return null;
      if (job.state === 'failed') return job.failedReason || t('converter.detailFailed');
      if (job.rateLimited && isLive(job)) {
        return t('converter.detailRateLimited', {
          source: sourceLabelFor(job) ?? t('converter.thatSource'),
        });
      }
      if (job.state === 'completed') {
        return job.result?.duplicate ? t('converter.detailDuplicate') : null;
      }
      if (job.state === 'active') return null;
      return t('converter.detailWaiting');
    },
    [t],
  );

  // A slow list request must never replace a newer snapshot or announce stale failures.
  const nextRequest = useRef(0);
  const appliedRequest = useRef(0);
  const [pending, setPending] = useState<{ id: string; remaining: number }[]>([]);

  const refresh = useCallback(async () => {
    if (!mounted.current) return;
    const request = ++nextRequest.current;
    let seen: Set<string> | undefined;
    try {
      const jobs = await listConverterImports();
      if (!mounted.current || request < appliedRequest.current) return;
      appliedRequest.current = request;
      seen = new Set(jobs.map(job => String(job.jobId)));
      setImports(jobs);

      for (const job of jobs) {
        const id = String(job.jobId);
        // Rate limiting is announced the moment the queue takes the job back,
        // not when it eventually finishes — the point of the message is to
        // reach the creator while they are still looking at the box wondering
        // whether to paste it again.
        const key =
          job.rateLimited && isLive(job)
            ? 'rate-limited'
            : job.state === 'completed'
              ? 'completed'
              : job.state === 'failed'
                ? 'failed'
                : null;
        if (!key || announced.current.get(id) === key) continue;
        announced.current.set(id, key);
        if (!seeded.current) continue;

        const source = sourceLabelFor(job) ?? t('converter.thatSource');
        if (key === 'rate-limited') toastInfo(t('converter.toastSourceBusy', { source }));
        else if (key === 'completed') {
          toastSuccess(
            job.result?.duplicate
              ? t('converter.toastDuplicate')
              : t('converter.toastImported', { source }),
          );
        } else if (key === 'failed') {
          toastError(job.failedReason || t('converter.toastFailed'));
        }
      }
      seeded.current = true;
    } catch {
      // A missed poll changes nothing — the jobs run on the server, and the
      // next tick picks up where this one left off.
    } finally {
      if (mounted.current && request >= appliedRequest.current) {
        setPending(current => {
          if (!current.length) return current;
          return current
            .filter(job => !seen?.has(job.id) && job.remaining > 1)
            .map(job => ({ ...job, remaining: job.remaining - 1 }));
        });
      }
    }
  }, [t]);

  useEffect(() => {
    if (!isSignedIn) return;
    void refresh();
    return () => {
      appliedRequest.current = ++nextRequest.current;
    };
  }, [isSignedIn, refresh]);

  // Polls only while something can still change: a queue of finished tiles is
  // a static list, and an app left open on one should not talk to the API
  // every five seconds forever. Keyed on the boolean rather than on `imports`,
  // since each poll returns a new array and would tear the interval down every
  // time.
  const hasLive = pending.length > 0 || imports.some(isLive);
  useEffect(() => {
    if (!isSignedIn || !hasLive) return;
    const id = setInterval(() => void refresh(), 5000);
    return () => clearInterval(id);
  }, [hasLive, isSignedIn, refresh]);

  const lateMint = useConverterMint(imports, reviewing !== null);

  const cancelling = useRef(new Set<string>());
  const [pendingCancels, setPendingCancels] = useState(new Set<string>());
  const handleCancel = useCallback(async (job: ConverterImport) => {
    const id = String(job.jobId);
    if (!job.canCancel || !isLive(job) || cancelling.current.has(id)) return;
    cancelling.current.add(id);
    setPendingCancels(new Set(cancelling.current));
    try {
      await cancelConverterImport(id);
    } catch (err) {
      if (mounted.current) toastError(err, t('wholeSale.cancelFailed'));
    } finally {
      // Publishing may have won the race. Only the queue decides the outcome.
      await refresh();
      cancelling.current.delete(id);
      setPendingCancels(new Set(cancelling.current));
    }
  }, [refresh, t]);

  const handlePaste = useCallback(async () => {
    try {
      const text = await Clipboard.getStringAsync();
      if (text) setUrl(text.trim());
    } catch {
      toastError(t('converter.errorClipboard'));
    }
  }, [t, setUrl]);

  /** Sends one link. `ownershipConfirmed` is sent as true: there is no rights
   * tick any more, and imports fall under the copyright policy shown below. */
  const queueImport = useCallback(
    async (rawUrl: string, kind?: MediaKind, details?: { name: string; description: string; rotation?: 0 | 90 | 180 | 270; removeAudio?: boolean; isMusic?: boolean; mint?: boolean; edition?: EditionChoice }, retryId?: string) => {
      if (!mounted.current || submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      try {
        // Omitted rather than guessed when re-running a failed tile: the
        // server falls back to the source's own default, which is what that
        // job was queued as in the first place. Same for the title — a retry
        // keeps whatever the original import was reviewed as.
        const { jobId } = await queueConverterImport({
          url: rawUrl,
          ownershipConfirmed: true,
          mediaKind: kind,
          name: details?.name || undefined,
          description: details?.description || undefined,
          rotation: details?.rotation,
          removeAudio: details?.removeAudio,
          category: details?.isMusic ? MUSIC_CATEGORY : undefined,
        });
        if (details?.mint) await markForMint([jobId], details.edition);
        if (!mounted.current) return;
        if (retryId !== undefined && String(jobId) !== retryId) {
          setPrevious(current => new Set(current).add(retryId));
        }
        // Ignore reads started before acceptance. Allow the immediate read and
        // three more polls if the new job is missing or the list request fails.
        appliedRequest.current = ++nextRequest.current;
        setPending(current => [...current, { id: String(jobId), remaining: 4 }]);
        if (retryId === undefined) setUrl.complete(url, '');
        toastInfo(t('converter.toastQueued'));
        await refresh();
      } catch (err) {
        if (mounted.current) toastError(err, t('converter.errorQueueFailed'));
      } finally {
        submittingRef.current = false;
        if (mounted.current) setSubmitting(false);
      }
    },
    [refresh, t, setUrl, url],
  );

  /**
   * Open the review sheet and fill it from the server's preview.
   *
   * The sheet opens immediately and fills in when the metadata lands, rather
   * than waiting on the fetch before appearing — a preview can be slow, and a
   * button that does nothing for two seconds reads as broken. A failed preview
   * leaves the fields empty and Import still works.
   */
  const openReview = useCallback(
    (rawUrl: string) => {
      setReviewing(rawUrl);
      setReviewName.complete(reviewName, '');
      setReviewDescription.complete(reviewDescription, '');
      setReviewRotation(0);
      setReviewMuted(false);
      setReviewMusic(isYouTubeMusicLink(rawUrl));
      setReviewMint(false);
      setReviewEdition({ value: {}, valid: true });
      setReviewIsLive(false);
      setReviewLoading(true);
      previewConverterImport(rawUrl)
        .then(p => {
          setReviewName(p.title || '');
          setReviewDescription(p.description || '');
          setReviewIsLive(Boolean(p.isLive));
        })
        // Deliberately silent: the sheet is already usable and a toast about
        // metadata would be noise on top of it.
        .catch(() => undefined)
        .finally(() => setReviewLoading(false));
    },
    [setReviewDescription, setReviewName, reviewDescription, reviewName],
  );

  const handleSubmit = useCallback(() => {
    // Checked here as well as on the server so a link from a platform we do
    // not take is answered on the spot rather than after a round trip. The
    // server re-detects regardless; this is speed, not enforcement.
    if (!detectConverterSource(url)) {
      toastError(t('converter.errorUnsupported', { sources: converterSourceList() }));
      return;
    }
    // One paste gets reviewed before it posts. "Try again" on a failed tile
    // does not: that link was reviewed once already, and reopening the sheet to
    // retype the same thing is a worse retry than none.
    openReview(url.trim());
  }, [mediaKind, openReview, t, url]);

  const handleDismiss = useCallback(
    (jobId: string) => {
      setDismissed(prev => {
        const next = new Set(prev);
        next.add(jobId);
        // Bounded: the server forgets old jobs, so ids kept past that only grow.
        void AsyncStorage.setItem(DISMISSED_KEY, JSON.stringify([...next].slice(-100))).catch(
          () => undefined,
        );
        return next;
      });
    },
    [],
  );

  const visible = useMemo(
    () => imports.filter(job => !dismissed.has(String(job.jobId))),
    [dismissed, imports],
  );
  const queued = visible.filter(isLive).length;

  const renderTile = useCallback(
    ({ item: job }: { item: ConverterImport }) => {
      const id = String(job.jobId);
      const tokenId = job.result?.createdTokenId;
      const percent = job.state === 'completed' ? 100 : job.percent ?? 0;
      const done = job.state === 'completed' || job.state === 'failed' || job.state === 'cancelled';
      const busy = pendingCancels.has(id);
      const detail = statusDetail(job);
      const thumbnail = thumbnailFor(job);
      const source = sourceLabelFor(job);

      return (
        <View className="rounded-2xl overflow-hidden bg-theme-neutrals-900 mb-3 mx-4">
          <View className="relative w-full aspect-video bg-theme-neutrals-800">
            {thumbnail && (
              <SmartImage
                source={{ uri: thumbnail }}
                recyclingKey={thumbnail}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
              />
            )}

            {/* Per-video state, worn the way a feed card wears its duration:
                a black pill on the thumbnail rather than a line of body text.
                Literal black/white rather than theme tokens — it sits over an
                image and has to stay legible whatever the theme does. */}
            <View
              className="absolute top-2 left-2 flex-row items-center rounded px-2 py-1"
              style={{ backgroundColor: 'rgba(0,0,0,0.7)' }}
            >
              {job.state === 'completed' && (
                <Icon name="CircleCheckBig" size={13} color="hsla(158, 64%, 52%, 1)" />
              )}
              {job.state === 'failed' && <Icon name="CircleX" size={13} color="#f87171" />}
              {!done && job.state !== 'active' && <Icon name="Clock" size={13} color="#d4d4d8" />}
              {!done && job.state === 'active' && (
                <ActivityIndicator size="small" color="#d4d4d8" />
              )}
              <Text className="text-xs font-medium ml-1.5" style={ON_IMAGE}>{statusLabel(job)}</Text>
            </View>

            {/* Which platform this one came from. A queue is mixed now, and
                two tiles mid-download otherwise differ only by title — which
                is exactly what has not arrived yet while they download. */}
            {source && (
              <View
                className="absolute bottom-2 left-2 rounded px-2 py-0.5"
                style={{ backgroundColor: 'rgba(0,0,0,0.7)' }}
              >
                {/* Source alone stopped being enough once one link could
                    become three different posts — the same TikTok URL is a
                    video, a sound or a slideshow depending on what was
                    picked. */}
                <Text className="text-[11px] font-medium" style={ON_IMAGE}>
                  {job.mediaKind && job.mediaKind !== 'video'
                    ? t('converter.tileSourceKind', {
                        source,
                        kind: t(`converter.kind${job.mediaKind[0].toUpperCase()}${job.mediaKind.slice(1)}`),
                      })
                    : source}
                </Text>
              </View>
            )}

            {done && (
              <Pressable
                onPress={() => handleDismiss(id)}
                accessibilityLabel={t('converter.dismiss')}
                hitSlop={8}
                className="absolute top-2 right-2 rounded p-1"
                style={{ backgroundColor: 'rgba(0,0,0,0.7)' }}
              >
                <Icon name="X" size={13} color="#ffffff" />
              </Pressable>
            )}

            {/* The bar rides the bottom edge of the thumbnail, where a video's
                own scrubber would be. Left in place at 100% on a finished
                import rather than removed, so the tile does not change shape
                as it lands. */}
            {job.state !== 'failed' && job.state !== 'cancelled' && (
              <View
                className="absolute left-0 right-0 bottom-0 h-1"
                style={{ backgroundColor: 'rgba(255,255,255,0.15)' }}
              >
                <View
                  className="h-full bg-white"
                  // A zero-width bar says nothing at all, so a job with
                  // nothing to measure yet gets a fixed sliver instead.
                  style={{ width: percent > 0 ? `${percent}%` : 32 }}
                />
              </View>
            )}
          </View>

          <View className="p-3">
            <Text className="text-theme-neutrals-50 text-sm font-medium" numberOfLines={2}>
              {job.title || job.url || t('converter.untitled')}
            </Text>
            {detail && (
              <Text className="text-theme-neutrals-400 text-xs mt-1" numberOfLines={3}>
                {detail}
              </Text>
            )}
            {job.canCancel === true && isLive(job) && (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ busy, disabled: busy }}
                disabled={busy}
                onPress={() => void handleCancel(job)}
                className="self-start flex-row items-center gap-2 min-h-11"
              >
                {busy && <ActivityIndicator color="#A1A1AA" size="small" />}
                <Text className="text-theme-neutrals-50 text-sm underline">{t('common.cancel')}</Text>
              </Pressable>
            )}
            {job.state === 'completed' && tokenId && (
              <View className="mt-1.5 flex-row items-center gap-4">
                <Pressable
                  accessibilityRole="link"
                  onPress={() => navigation.navigate(ScreenNames.FeedDetail, { tokenId: String(tokenId) })}
                  hitSlop={6}
                >
                  <Text className="text-theme-neutrals-50 text-xs underline">{t('converter.viewPost')}</Text>
                </Pressable>
                {/* The iPhone app can't mint (App Store 3.1.1). */}
                {DIGITAL_PURCHASES_ENABLED && canMint(job) && (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => navigation.navigate(ScreenNames.PostInfo, { tokenId: String(tokenId), mint: true })}
                    hitSlop={6}
                  >
                    <Text className="text-theme-neutrals-50 text-xs underline">{t('postInfo.mintPost')}</Text>
                  </Pressable>
                )}
              </View>
            )}
            {job.state === 'failed' && job.url && (previous.has(id) ? (
              <Text accessibilityLiveRegion="polite" className="mt-1.5 text-theme-neutrals-50 text-xs">
                {t('converter.previousAttempt', 'Previous attempt')}
              </Text>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: submitting }}
                disabled={submitting}
                onPress={() => void queueImport(job.url!, job.mediaKind, { name: '', description: '', rotation: job.rotation, removeAudio: job.removeAudio, isMusic: job.isMusic, mint: wantsMint(id) }, id)}
                hitSlop={6}
                className="mt-1.5"
              >
                <Text className="text-theme-neutrals-50 text-xs underline">
                  {t('converter.tryAgain')}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      );
    },
    [handleCancel, handleDismiss, navigation, pendingCancels, previous, queueImport, submitting, statusDetail, statusLabel, t],
  );

  const header = (
    <View className="gap-4 pb-4">
      <BringTabs value={intake} onChange={onPart} />

      {intake === 'podcast' ? (
        <PodcastImportSection onQueued={refresh} />
      ) : (
      <PageSection style={{ gap: 16 }}>
        <View className="flex-row items-center rounded-xl border border-white/10 bg-white/5 px-3">
          <Icon name="Link2" size={16} color="#71717a" />
          <TextInput
            value={url}
            onChangeText={setUrl}
            onSubmitEditing={handleSubmit}
            editable={!submitting}
            placeholder={t('converter.placeholder')}
            placeholderTextColor="#71717a"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            className="flex-1 h-11 px-2 text-theme-neutrals-50 text-sm"
          />
          <Pressable
            onPress={handlePaste}
            disabled={submitting}
            // Fills the 44pt field vertically; the left side stays short so a
            // tap at the end of the typed link still lands in the input.
            hitSlop={{ top: 10, bottom: 10, left: 4, right: 10 }}
            className="flex-row items-center rounded-lg px-2 py-1"
            accessibilityRole="button"
          >
            <Icon name="Clipboard" size={13} color="#d4d4d8" />
            <Text className="text-theme-neutrals-300 text-xs ml-1">{t('converter.paste')}</Text>
          </Pressable>
        </View>

        {/* What this link becomes. Only rendered once the box holds a link we
            recognise: before that there is nothing to choose between, and
            three buttons over an empty field is a question nobody asked yet.

            A source only offers what it can actually do — SoundCloud shows
            Audio alone, Pinterest leads with Pictures — so the control never
            presents an option the server would refuse. */}
        {pastedSource && (
          <View className="flex-row items-center gap-2">
            <Text className="text-theme-neutrals-500 text-xs">{t('converter.publishAs')}</Text>
            <View className="flex-row flex-wrap gap-1.5">
              {pastedSource.media.map(kind => {
                const active = kind === mediaKind;
                return (
                  <Pressable
                    key={kind}
                    onPress={() => setPickedKind(kind)}
                    disabled={submitting}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active, disabled: submitting }}
                    hitSlop={6}
                    className="rounded-lg px-2.5 py-1"
                    style={{
                      backgroundColor: active ? '#ffffff' : 'rgba(255,255,255,0.05)',
                      opacity: submitting ? 0.5 : 1,
                    }}
                  >
                    <Text
                      className="text-xs font-medium"
                      style={{ color: active ? '#000000' : '#d4d4d8' }}
                    >
                      {t(`converter.kind${kind[0].toUpperCase()}${kind.slice(1)}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
        {/* Audio is cut to an MP3 and lands in Music: said here so nobody
            has to import one to find out where it went. */}
        {pastedSource && mediaKind === 'audio' && (
          <Text className="text-theme-neutrals-500 text-xs">{t('converter.audioToMusic')}</Text>
        )}

        {/* The sources by name: "a supported platform" would make a creator guess. */}
        <Text className="text-theme-neutrals-400 text-xs leading-[18px]">
          {CONVERTER_SOURCES.map(source => source.label).join(' · ')}
        </Text>

        {/* No rights tick (owner 2026-12-21): imports are covered by the
            copyright policy and its takedown route instead. */}
        <Text className="text-theme-neutrals-500 text-xs">
          {t('converter.copyrightNote')}{' '}
          <Text className="text-theme-neutrals-300 font-semibold" onPress={() => void Linking.openURL(TERMS_OF_SERVICE_LINK)}>
            {t('converter.copyrightLink')}
          </Text>
        </Text>

        <Pressable
          onPress={handleSubmit}
          disabled={submitting || !url.trim()}
          className="h-11 rounded-[10px] flex-row items-center justify-center"
          style={{
            backgroundColor: '#FFFFFF',
            opacity: submitting || !url.trim() ? 0.5 : 1,
          }}
        >
          {submitting && <ActivityIndicator size="small" color="#000000" style={{ marginRight: 8 }} />}
          <Text className="text-black text-sm font-semibold">
            {queued > 0 ? t('converter.addToQueue') : t('converter.import')}
          </Text>
        </Pressable>
      </PageSection>
      )}

      {visible.length > 0 && (
        <ScenePane edge><View className="flex-row items-baseline justify-between px-4">
          <Text className="text-theme-neutrals-50 text-sm font-semibold">
            {t('converter.queueHeading')}
          </Text>
          {/* `n`, not `count` — i18next reads a `count` variable as a plural
              selector and goes looking for `_one`/`_other` keys that 110
              locale files do not have. */}
          <Text className="text-theme-neutrals-500 text-xs flex-1 text-right ml-3">
            {queued > 0 ? t('converter.queueRunning', { n: queued }) : t('converter.queueIdle')}
          </Text>
        </View></ScenePane>
      )}
    </View>
  );

  // Guests get the header, with its back arrow, and a sign-in prompt instead
  // of being bounced back to Home. Below every hook so hook order never changes.
  if (!(isSignedIn && !needsUsername)) {
    return (
      <View className="flex-1">
        {/* No artwork here: __tests__/screens/guestMigrateConverter pins this exact header line. */}
        <ScreenHeader title={t('bringContent.title', { defaultValue: 'Bring your content' })} />
        <BringTabs value={intake} onChange={onPart} />
        <SignInPrompt />
      </View>
    );
  }

  return (
    <View className="flex-1">
      {/* Review before posting. Mirrors the web dialog rather than inventing a
          second flow: same fields, same fallbacks, same rule that an empty
          title means "keep the source's own". */}
      <GlassModal
        visible={reviewing !== null}
        onClose={() => setReviewing(null)}
        presentation="bottom" dragFromContent scrollable
        maxHeight="85%"
      >
        {/* No flex-1 here: the drawer has only a maxHeight, no height, so a
            flex-1 child measured to zero and the whole review sheet folded
            down to a strip at the bottom of the screen (just the spinner
            showing) the moment Import was pressed. */}
        <View>
          <View className="pt-2 flex-row items-center justify-between pr-5">
            <SheetTitle>{t('converter.reviewTitle')}</SheetTitle>
            {reviewLoading && <ActivityIndicator size="small" color="#F4F4F5" />}
          </View>

          <View className="px-5 pt-3 pb-4 gap-3">
            <View className="gap-1.5">
              <Text className="text-theme-neutrals-400 text-xs">{t('converter.reviewName')}</Text>
              <TextInput
                value={reviewName}
                onChangeText={setReviewName}
                placeholder={reviewLoading ? '' : t('converter.reviewNamePlaceholder')}
                placeholderTextColor="#71717a"
                editable={!reviewLoading}
                className="rounded-[12px] border border-white/10 bg-white/5 px-3 h-11 text-theme-neutrals-50 text-sm"
              />
            </View>

            <View className="gap-1.5">
              <Text className="text-theme-neutrals-400 text-xs">{t('converter.reviewDescription')}</Text>
              <TextInput
                value={reviewDescription}
                onChangeText={setReviewDescription}
                placeholder={reviewLoading ? '' : t('converter.reviewDescriptionPlaceholder')}
                placeholderTextColor="#71717a"
                editable={!reviewLoading}
                multiline
                numberOfLines={5}
                textAlignVertical="top"
                className="rounded-[12px] border border-white/10 bg-white/5 px-3 py-2 min-h-[96px] text-theme-neutrals-50 text-sm"
              />
            </View>

            {mediaKind === 'video' && (
              <View className="flex-row items-center gap-2">
                <Icon name="RotateCw" size={18} color="#a1a1aa" />
                {([0, 90, 180, 270] as const).map(degrees => (
                  <Pressable key={degrees} onPress={() => setReviewRotation(degrees)} accessibilityRole="button" accessibilityLabel={`${degrees}°`} accessibilityState={{ selected: reviewRotation === degrees }} className="flex-1 h-11 rounded-[10px] items-center justify-center" style={{ backgroundColor: reviewRotation === degrees ? '#ffffff' : 'transparent' }}>
                    <Text className="text-sm font-medium" style={{ color: reviewRotation === degrees ? '#000000' : '#d4d4d8' }}>{degrees}°</Text>
                  </Pressable>
                ))}
              </View>
            )}
            {(mediaKind === 'video' || DIGITAL_PURCHASES_ENABLED) && (
              <View className="-mx-4">
                {mediaKind === 'video' && (
                  <>
                    <SettingsToggleRow icon="Volume2" label={t('converter.keepSound')} value={!reviewMuted} onValueChange={(on) => setReviewMuted(!on)} />
                    <SettingsToggleRow icon="Music" label={t('converter.musicVideo')} value={reviewMusic} onValueChange={setReviewMusic} />
                  </>
                )}
                {/* The iPhone app can't mint (App Store 3.1.1). */}
                {DIGITAL_PURCHASES_ENABLED && (
                  <SettingsToggleRow icon="Coins" label={t('postInfo.mintPost')} value={reviewMint} onValueChange={setReviewMint} />
                )}
              </View>
            )}
            {DIGITAL_PURCHASES_ENABLED && reviewMint ? (
              <EditionOptions value={reviewEdition.value} onChange={(value, valid) => setReviewEdition({ value, valid })} />
            ) : null}
            {reviewIsLive && (
              <StatusNote>{t('converter.reviewLiveWarning')}</StatusNote>
            )}

            <View className="flex-row gap-2 pt-1">
              <Pressable
                onPress={() => setReviewing(null)}
                className="flex-1 h-11 rounded-[10px] items-center justify-center"
                style={{ backgroundColor: 'rgba(255,255,255,0.05)' }}
              >
                <Text className="text-theme-neutrals-300 text-sm font-medium">
                  {t('converter.reviewCancel')}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  const target = reviewing;
                  setReviewing(null);
                  if (target) {
                    void queueImport(target, mediaKind, {
                      name: reviewName.trim(),
                      description: reviewDescription.trim(),
                      rotation: mediaKind === 'video' ? reviewRotation : 0,
                      removeAudio: mediaKind === 'video' && reviewMuted,
                      isMusic: mediaKind === 'video' && reviewMusic,
                      mint: DIGITAL_PURCHASES_ENABLED && reviewMint,
                      edition: reviewEdition.value,
                    });
                  }
                }}
                disabled={reviewMint && !reviewEdition.valid}
                className="flex-1 h-11 rounded-[10px] items-center justify-center"
                style={{ backgroundColor: '#FFFFFF', opacity: reviewMint && !reviewEdition.valid ? 0.5 : 1 }}
              >
                <Text className="text-black text-sm font-semibold">
                  {t('converter.reviewConfirm')}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </GlassModal>

      <MintChainSheet
        visible={!!lateMint.ask}
        onClose={lateMint.close}
        defaultChainId={getDefaultChainId()}
        postType={lateMint.ask?.postType}
        initialEdition={lateMint.ask?.edition}
        isMinting={lateMint.isMinting}
        onConfirm={(chainId, edition) => {
          void lateMint.mint(lateMint.ask!.tokenId, chainId, chainId, edition).then(ok => { if (ok) lateMint.close(); });
        }}
      />

      <ScreenHeader title={t('bringContent.title', { defaultValue: 'Bring your content' })} icon="videos" />
      <FlatList
        data={visible}
        keyExtractor={job => String(job.jobId)}
        renderItem={renderTile}
        ListHeaderComponent={header}
        ListFooterComponent={<FeedbackLink source="converter" />}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingTop: 4,
          paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET,
        }}
      />
    </View>
  );
}
