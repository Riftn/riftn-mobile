import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { hasAiConsent } from '../libs/ai-consent';
import { supabase } from '../services/supabase';
import { getAuthToken } from '../libs/auth.utils';
import { dubLanguage, hasCachedDubLanguage } from '../libs/cached-dub-languages';

type CachedDub = { status: string; audioUrl?: string };
const PROVIDER = 'chatterbox-multilingual-v3';
/** No dub exists and this viewer has not asked for one. */
export const NOT_ASKED = 'not-asked';

/** A new dub render is only started for a signed-in viewer; a made one plays for everyone. */
async function dubHeaders(): Promise<Record<string, string>> {
  const token = await getAuthToken().catch(() => null);
  return token ? { 'x-dehub-token': token } : {};
}

/**
 * One shared render per video/language. Realtime supplies completion, with no polling.
 *
 * Looking for a finished dub is free, so it happens whenever `enabled`. Making
 * one costs the server about fifteen minutes of a core, so a render is only
 * asked for when `ask` is true: the viewer turned the dub on. Before this,
 * every video played by someone whose language differed from the video's
 * queued a render nobody had asked to hear.
 */
export function useCachedVideoDub(transcriptId: string | null, language: string | null, enabled: boolean, ask: boolean = true): CachedDub | undefined {
  const lang = dubLanguage(language);
  const active = enabled && !!transcriptId && hasCachedDubLanguage(lang);
  const client = useQueryClient();
  const key = ['cached-video-dub', transcriptId, lang] as const;
  const keyText = `${transcriptId}:${lang}`;
  const askRef = useRef(ask);
  askRef.current = ask;
  /** The video/language a render was last asked for from this player. */
  const askedFor = useRef<string | null>(null);
  const read = async (): Promise<CachedDub | null> => {
    const { data, error } = await supabase.from('video_dubs').select('status, audio_url, provider')
      .eq('transcript_id', transcriptId!).eq('language', lang).maybeSingle();
    if (error) throw error;
    return data?.provider === PROVIDER ? { status: data.status, audioUrl: data.status === 'ready' ? data.audio_url ?? undefined : undefined } : null;
  };
  const query = useQuery<CachedDub>({
    queryKey: key, enabled: active, staleTime: 5 * 60 * 1000, retry: false,
    refetchOnWindowFocus: false, refetchOnReconnect: false,
    queryFn: async () => {
      const before = client.getQueryData<CachedDub>(key);
      // Realtime is authoritative when it advances while this request waits.
      const settle = (value: CachedDub): CachedDub => {
        const latest = client.getQueryData<CachedDub>(key);
        return latest && latest !== before ? latest : value;
      };
      const cached = await read();
      if (cached?.status === 'ready') return settle(cached);
      if (!hasAiConsent()) return settle({ status: 'unavailable' });
      if (!askRef.current) return settle(cached ?? { status: NOT_ASKED });
      askedFor.current = keyText;
      const { data, error } = await supabase.functions.invoke('auto-dub', { headers: await dubHeaders(), body: { action: 'request', transcriptId, lang } });
      if (error) return settle({ status: 'unavailable' });
      return settle({ status: data?.status ?? 'unavailable', audioUrl: data?.status === 'ready' ? data.audioUrl : undefined });
    },
  });
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const channel = supabase.channel(`cached-dub:${transcriptId}:${lang}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'video_dubs', filter: `transcript_id=eq.${transcriptId}` }, (event) => {
        const row = event.new as { language?: string; provider?: string; status: string; audio_url?: string };
        if (!alive || row.language !== lang || row.provider !== PROVIDER) return;
        client.setQueryData(key, { status: row.status, audioUrl: row.status === 'ready' ? row.audio_url : undefined });
      }).subscribe((status) => {
        // Recover a completion missed while this player was paused/off screen.
        if (status === 'SUBSCRIBED') {
          const before = client.getQueryData(key);
          void read().then((row) => {
            if (alive && row?.status === 'ready' && client.getQueryData(key) === before) client.setQueryData(key, row);
          }).catch(() => {});
        }
      });
    return () => { alive = false; void supabase.removeChannel(channel); };
    // The identity is the transcript and normalized language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, transcriptId, lang, client]);
  // The viewer turned the dub on after the look above: ask now, once.
  const settled = query.isFetched && !query.isFetching;
  const ready = query.data?.status === 'ready';
  useEffect(() => {
    if (!active || !ask || !settled || ready || askedFor.current === keyText) return;
    askedFor.current = keyText;
    void client.refetchQueries({ queryKey: key, exact: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, ask, settled, ready, keyText, client]);
  return query.isError ? { status: 'unavailable' } : query.data;
}
