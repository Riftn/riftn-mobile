import React, { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
import { shareAudioWhenSilent } from '../../libs/videoAudioMixing';
import { supabase } from '../../services/supabase';
import { dehubAuthHeaders } from '../../services/ai.service';
import { AdResponse } from '../Advertising/AdResponse';
import { useSilenceOnRelease } from '../../hooks/useSilenceOnRelease';
import { useTranslation } from 'react-i18next';
import { shouldSendSupportProgress, supportedWatchDelta } from '../../libs/support-watch';
import { translateCopy as _translateCopy } from "../../i18n/copy";

interface SupportAd { supportSessionId: string; mediaUrl: string; headline: string; advertiser: string; creatorShareUsd: number }

async function invoke(name: string, body: object, wallet: string) {
  const headers = await dehubAuthHeaders(wallet);
  if (!headers['x-dehub-token']) throw new Error(_translateCopy("copy.d42931f214e0", { defaultValue: "Sign in to support a creator." }));
  const { data, error } = await supabase.functions.invoke(name, { body, headers });
  if (error || data?.error) throw new Error(data?.error || _translateCopy("copy.dad2b39d6702", { defaultValue: "Creator support is unavailable. Please retry." }));
  return data;
}

function SupportVideo({ ad, wallet, onMessage }: { ad: SupportAd; wallet: string; onMessage: (message: string) => void }) {
  const { t } = useTranslation();
  const [watched, setWatched] = useState(0);
  const [credited, setCredited] = useState(false);
  const box = useRef<View>(null);
  const { height } = useWindowDimensions();
  const progress = useRef({ media: 0, at: Date.now(), played: 0, sent: 0, pending: false });
  const player = useVideoPlayer(ad.mediaUrl, instance => {
    shareAudioWhenSilent(instance);
    instance.muted = true; instance.loop = true; instance.timeUpdateEventInterval = 0.5; instance.play();
  });
  useSilenceOnRelease(player);
  useEffect(() => {
    const background = AppState.addEventListener('change', state => {
      progress.current.at = Date.now();
      if (state !== 'active') { try { player.pause(); } catch {} }
    });
    const listener = player.addListener('timeUpdate', ({ currentTime }) => {
      const p = progress.current;
      const now = Date.now();
      const elapsed = (now - p.at) / 1000;
      const delta = currentTime - p.media;
      p.media = currentTime; p.at = now;
      if (credited || !player.playing || AppState.currentState !== 'active') return;
      box.current?.measureInWindow((_x, y, _width, h) => {
        if (!h || Math.max(0, Math.min(height, y + h) - Math.max(0, y)) < h / 2) {
          try { player.pause(); } catch {} return;
        }
        p.played = Math.min(60, p.played + supportedWatchDelta(delta, elapsed, player.playing, AppState.currentState === 'active'));
        if (!shouldSendSupportProgress(p.played, p.sent, p.pending)) return;
        p.pending = true; p.sent = p.played;
        void invoke('ads-creator-support', { sessionId: ad.supportSessionId, playedSeconds: p.played }, wallet)
          .then(data => {
            setWatched(Number(data.watchedSeconds || 0));
            if (data.credited) {
              player.pause(); setCredited(true);
              onMessage(t('creatorSupport.added', { amount: Number(data.creatorShareUsd).toFixed(4) }));
            }
          })
          .catch(error => { p.sent = Math.max(0, p.sent - 4); try { player.pause(); } catch {} onMessage(error.message); })
          .finally(() => { p.pending = false; });
      });
    });
    return () => { background.remove(); listener.remove(); };
  }, [ad, wallet, player, credited, height, onMessage, t]);
  return <View ref={box} collapsable={false} style={{ gap: 8 }}>
    <Text style={{ color: '#fff', fontSize: 13 }}>{t('creatorSupport.sponsoredBy', { advertiser: ad.advertiser })} · {ad.headline}</Text>
    <VideoView player={player} nativeControls fullscreenOptions={{ enable: false }} contentFit="contain" style={{ height: 180, width: '100%', borderRadius: 10 }} />
    <Text style={{ color: '#A6A9AC', fontSize: 12 }}>{t('creatorSupport.progress', { seconds: Math.floor(watched), amount: ad.creatorShareUsd.toFixed(4) })}</Text>
    <AdResponse key={ad.supportSessionId} serve={ad.supportSessionId} advertiser={ad.advertiser} pause={() => player.pause()} />
  </View>;
}

/** `quiet`: starts as one line under the pay button and opens into the ad when pressed. */
function CreatorSupportAd({ postId, wallet, quiet = false }: { postId: number; wallet: string; quiet?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(!quiet);
  const [ad, setAd] = useState<SupportAd | null>(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const start = async () => {
    setLoading(true); setMessage('');
    try {
      const data = await invoke('ads-serve', { supportPostId: String(postId), count: 1 }, wallet);
      const next = data?.ads?.[0];
      if (!next?.supportSessionId || !next.mediaUrl) {
        setMessage(t('creatorSupport.noAds')); return;
      }
      setAd(next);
    } catch (error) { setMessage(error instanceof Error ? error.message : t('creatorSupport.loadError')); }
    finally { setLoading(false); }
  };
  if (!open) return <Pressable accessibilityRole="button" hitSlop={6} onPress={() => { setOpen(true); void start(); }} style={{ minHeight: 40, justifyContent: 'center' }}>
    <Text style={{ color: '#F9FBFF', fontSize: 13, fontWeight: '600', textAlign: 'center' }}>{t('tip.watchAd', 'Watch an ad instead, free')}</Text>
  </Pressable>;
  return <View style={{ gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', marginTop: quiet ? 8 : 0, marginBottom: quiet ? 0 : 16 }}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('creatorSupport.watch')} disabled={loading || !!ad} onPress={start} style={{ padding: 12, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.08)' }}>
      <Text style={{ color: '#fff', textAlign: 'center', fontWeight: '600' }}>{loading ? t('creatorSupport.loading') : t('creatorSupport.watch')}</Text>
    </Pressable>
    <Text style={{ color: '#A6A9AC', fontSize: 12 }}>{t('creatorSupport.explanation')}</Text>
    {ad ? <>
      <SupportVideo ad={ad} wallet={wallet} onMessage={setMessage} />
      <Pressable accessibilityRole="button" accessibilityLabel={t('creatorSupport.close')} onPress={() => setAd(null)} style={{ padding: 8 }}><Text style={{ color: '#fff', textAlign: 'center' }}>{t('creatorSupport.close')}</Text></Pressable>
    </> : null}
    {message ? <Text accessibilityRole="alert" style={{ color: '#fff', fontSize: 13 }}>{message}</Text> : null}
  </View>;
}

// The tip sheet re-renders on every key typed into the amount or message;
// nothing here depends on that, so the ad (and its video) sits those out.
export default React.memo(CreatorSupportAd);
