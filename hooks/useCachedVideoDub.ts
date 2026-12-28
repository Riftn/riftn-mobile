import type { StageDubRequest } from '../libs/stage-recording-language';
import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { hasAiConsent } from '../libs/ai-consent';
import { supabase } from '../services/supabase';
import { getAuthToken } from '../libs/auth.utils';
import { dubLanguage, hasCachedDubLanguage } from '../libs/cached-dub-languages';

type StageLookup = { stage: true; request?: StageDubRequest };
const shared = (row?: CachedDub | null) => ['ready', 'pending', 'processing', 'queued'].includes(row?.status ?? '');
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
 * A lookup alone cannot create a track. Video controls pass their on/off
 * state. Stage controls supply a single-use request after translation.
 */
export function useCachedVideoDub(transcriptId: string | null, language: string | null, enabled: boolean, intent: boolean | StageLookup = false): CachedDub | undefined {
  const ask = intent === true;
  const stage = typeof intent === 'object';
  const request = stage ? intent.request : undefined;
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
    const { data, error } = await supabase.from('video_dubs').select('status, audio_url, provider, last_attempt_at')
      .eq('transcript_id', transcriptId!).eq('language', lang).maybeSingle();
    if (error) throw error;
    if (stage && data && ['pending', 'processing', 'queued'].includes(data.status)) {
      // The queue only drains pending rows with an attempt timestamp.
      // A preview stays read-only. An explicit choice can recover a stranded row.
      return data.status === 'pending' && !data.last_attempt_at ? null : { status: data.status };
    }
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
      // A Stage cache read (including background refetch) never creates audio.
      if (stage) return settle(cached ?? { status: NOT_ASKED });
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
        const row = event.new as { language?: string; provider?: string; status: string; audio_url?: string; last_attempt_at?: string | null };
        if (!alive || row.language !== lang || row.provider !== PROVIDER) return;
        if (stage && row.status === 'pending' && !row.last_attempt_at) return;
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
  }, [active, transcriptId, lang, client, stage]);
  const settled = query.isFetched && !query.isFetching;
  useEffect(() => {
    if (!active || !request || !settled || query.isError) return;
    if (shared(query.data)) {
      request.claim(lang);
      return;
    }
    let alive = true;
    let submitted = false;
    const submit = async () => {
      // A previous preview may have cached a miss before another viewer asked.
      const row = await read();
      if (!alive) return;
      if (row && shared(row)) {
        request.claim(lang);
        client.setQueryData<CachedDub>(key, old => old?.status === 'ready' ? old : row);
        return;
      }
      const headers = hasAiConsent() ? await dubHeaders() : null;
      if (!headers || !hasAiConsent()) {
        if (alive) client.setQueryData<CachedDub>(key, old => shared(old) ? old : { status: 'unavailable' });
        return;
      }
      if (!alive || !request.claim(lang) || shared(client.getQueryData<CachedDub>(key))) return;
      submitted = true;
      // Reserve this key before yielding, including across rapid reselection.
      client.setQueryData<CachedDub>(key, { status: 'pending' });
      const { data, error } = await supabase.functions.invoke('auto-dub', {
        headers, body: { action: 'request', transcriptId, lang, stageDubRequested: true },
      });
      // Realtime may have delivered the finished track during the request.
      client.setQueryData<CachedDub>(key, old => {
        if (old?.status === 'ready' || (old?.status === 'processing' && data?.status !== 'ready')) return old;
        return error ? { status: 'unavailable' } : {
          status: data?.status ?? 'unavailable',
          audioUrl: data?.status === 'ready' ? data.audioUrl : undefined,
        };
      });
    };
    void submit().catch(() => {
      if (submitted) client.setQueryData<CachedDub>(key, old =>
        old?.status === 'pending' ? { status: 'unavailable' } : old);
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, request, settled, query.isError, query.data?.status, transcriptId, lang, client]);
  // Video playback retains its existing opt-in and retry behavior.
  const ready = query.data?.status === 'ready';
  useEffect(() => {
    if (!active || !ask || !settled || ready || askedFor.current === keyText) return;
    askedFor.current = keyText;
    void client.refetchQueries({ queryKey: key, exact: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, ask, settled, ready, keyText, client]);
  return query.isError ? { status: 'unavailable' } : query.data;
}
