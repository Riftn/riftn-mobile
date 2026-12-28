import { getStageRecordingLanguage, requestStageRecordingDub, setStageRecordingLanguage } from '../../libs/stage-recording-language';
import React from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react-native';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useCachedVideoDub } from '../../hooks/useCachedVideoDub';
import { supabase } from '../../services/supabase';
jest.mock('../../services/supabase', () => ({ supabase: {
  from: jest.fn(), channel: jest.fn(), removeChannel: jest.fn(), functions: { invoke: jest.fn() },
} }));
jest.mock('../../libs/auth.utils', () => ({ getAuthToken: jest.fn(async () => 'token') }));
jest.mock('react-native-css-interop', () => ({ createInteropElement: jest.requireActual('react').createElement }));
afterEach(cleanup);
it.each(['video', 'stage'])('keeps realtime completion ahead of a late %s request and isolates languages', async (kind) => {
  const { client, wrapper } = setup(null);
  let receive!: (event: { new: { language: string; provider: string; status: string; audio_url?: string } }) => void;
  let finish!: (value: { data: { status: string } }) => void;
  jest.mocked(supabase.functions.invoke).mockImplementation(() => new Promise(resolve => {
    finish = value => resolve(value as never);
  }));
  jest.mocked(supabase.channel).mockImplementation(() => {
    const channel = {
      on: (_type: string, _filter: unknown, callback: typeof receive) => { receive = callback; return channel; },
      subscribe: () => channel,
    };
    return channel as never;
  });
  const useTrack = () => useCachedVideoDub('t1', 'es', true, kind === 'video' ? true : {
    stage: true, request: getStageRecordingLanguage('race').request,
  });
  if (kind === 'stage') requestStageRecordingDub('race', 'es');
  let hook = renderHook(useTrack, { wrapper });
  await waitFor(() => expect(finish).toBeDefined());
  if (kind === 'stage') {
    // Switching away and back creates another gesture while the first call is in flight.
    requestStageRecordingDub('race', 'original');
    requestStageRecordingDub('race', 'es');
    const second = renderHook(useTrack, { wrapper });
    await waitFor(() => expect(second.result.current?.status).toBe('pending'));
    expect(supabase.functions.invoke).toHaveBeenCalledTimes(1);
    hook.unmount();
    hook = second;
  }
  act(() => receive({ new: { language: 'es', provider: 'chatterbox-multilingual-v3', status: 'ready', audio_url: 'voice.m4a' } }));
  await act(async () => finish({ data: { status: 'processing' } }));
  await waitFor(() => expect(hook.result.current?.status).toBe('ready'));
  expect(hook.result.current?.audioUrl).toBe('voice.m4a');
  act(() => receive({ new: { language: 'fr', provider: 'chatterbox-multilingual-v3', status: 'failed' } }));
  expect(client.getQueryData(['cached-video-dub', 't1', 'es'])).toMatchObject({ status: 'ready' });
  hook.unmount(); client.clear();
});

type Row = { status: string; audio_url: string | null; provider: string | null; last_attempt_at?: string | null } | null;
function setup(row: Row) {
  const db: any = { select: () => db, eq: () => db, maybeSingle: async () => ({ data: row }) };
  (supabase.from as jest.Mock).mockReturnValue(db);
  (supabase.functions.invoke as jest.Mock).mockReset().mockResolvedValue({ data: { status: 'processing' } });
  (supabase.channel as jest.Mock).mockImplementation(() => {
    const channel: any = { on: () => channel, subscribe: () => channel };
    return channel;
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => React.createElement(QueryClientProvider, { client, children });
  return { client, wrapper };
}

it('only looks for a dub until the viewer turns it on, then asks for one once', async () => {
  const { client, wrapper } = setup(null);
  const hook = renderHook(({ ask }: { ask: boolean }) => useCachedVideoDub('t2', 'es', true, ask), { wrapper, initialProps: { ask: false } });
  await waitFor(() => expect(hook.result.current?.status).toBe('not-asked'));
  expect(supabase.functions.invoke).not.toHaveBeenCalled();

  hook.rerender({ ask: true });
  await waitFor(() => expect(hook.result.current?.status).toBe('processing'));
  expect(supabase.functions.invoke).toHaveBeenCalledTimes(1);
  expect(supabase.functions.invoke).toHaveBeenCalledWith('auto-dub', expect.objectContaining({ body: { action: 'request', transcriptId: 't2', lang: 'es' } }));

  hook.rerender({ ask: true });
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(supabase.functions.invoke).toHaveBeenCalledTimes(1);
  hook.unmount(); client.clear();
});

it('plays a dub that is already made without asking for anything', async () => {
  const { client, wrapper } = setup({ status: 'ready', audio_url: 'made.m4a', provider: 'chatterbox-multilingual-v3' });
  const hook = renderHook(() => useCachedVideoDub('t3', 'es', true, false), { wrapper });
  await waitFor(() => expect(hook.result.current?.audioUrl).toBe('made.m4a'));
  expect(supabase.functions.invoke).not.toHaveBeenCalled();
  hook.unmount(); client.clear();
});

it('asks straight away when the dub is already on, and for a row nobody is rendering', async () => {
  const { client, wrapper } = setup({ status: 'pending', audio_url: null, provider: 'chatterbox-multilingual-v3' });
  const waiting = renderHook(() => useCachedVideoDub('t4', 'es', true, false), { wrapper });
  await waitFor(() => expect(waiting.result.current?.status).toBe('pending'));
  expect(supabase.functions.invoke).not.toHaveBeenCalled();
  waiting.unmount();

  const on = renderHook(() => useCachedVideoDub('t4', 'es', true, true), { wrapper });
  await waitFor(() => expect(supabase.functions.invoke).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(on.result.current?.status).toBe('processing'));
  on.unmount(); client.clear();
});

it('keeps defaults and Stage previews read-only until an audio choice has translated lines', async () => {
  const { client, wrapper } = setup(null);
  const preview = renderHook(() => useCachedVideoDub('preview', 'es', true), { wrapper });
  await waitFor(() => expect(preview.result.current?.status).toBe('not-asked'));
  preview.unmount();
  setStageRecordingLanguage('room', 'es');
  const useTrack = ({ translated }: { translated: boolean }) => useCachedVideoDub('track', 'es', true, {
    stage: true, request: translated ? getStageRecordingLanguage('room').request : undefined,
  });
  const hook = renderHook(useTrack, { wrapper, initialProps: { translated: true } });
  await waitFor(() => expect(hook.result.current?.status).toBe('not-asked'));
  requestStageRecordingDub('room', 'es');
  hook.rerender({ translated: false });
  expect(supabase.functions.invoke).not.toHaveBeenCalled();
  hook.rerender({ translated: true });
  await waitFor(() => expect(hook.result.current?.status).toBe('processing'));
  expect(supabase.functions.invoke).toHaveBeenCalledWith('auto-dub', expect.objectContaining({
    body: { action: 'request', transcriptId: 'track', lang: 'es', stageDubRequested: true },
  }));
  hook.unmount();
  client.clear();
  const again = renderHook(useTrack, { wrapper, initialProps: { translated: true } });
  await waitFor(() => expect(again.result.current?.status).toBe('not-asked'));
  expect(supabase.functions.invoke).toHaveBeenCalledTimes(1);
  again.unmount();
  client.clear();
});

it.each(['pending', 'processing', 'ready'])('shares a %s Stage track without starting another', async (status) => {
  const { client, wrapper } = setup({ status, last_attempt_at: '2026-01-01T00:00:00Z', audio_url: 'shared.m4a', provider: 'chatterbox-multilingual-v3' });
  requestStageRecordingDub(status, 'fr');
  const { request } = getStageRecordingLanguage(status);
  const hook = renderHook(() => useCachedVideoDub(status, 'fr', true, { stage: true, request }), { wrapper });
  await waitFor(() => expect(hook.result.current?.status).toBe(status));
  expect(hook.result.current?.audioUrl).toBe(status === 'ready' ? 'shared.m4a' : undefined);
  expect(supabase.functions.invoke).not.toHaveBeenCalled();
  hook.unmount();
  client.clear();
});

it('rejects a stale choice and keeps the request on its own replay and language', () => {
  requestStageRecordingDub('a', 'es');
  const { request } = getStageRecordingLanguage('a');
  expect(getStageRecordingLanguage('b').request).toBeUndefined();
  expect(request?.claim('fr')).toBe(false);
  requestStageRecordingDub('a', 'fr');
  expect(request?.claim('es')).toBe(false);
  const next = getStageRecordingLanguage('a').request;
  expect(next?.claim('fr')).toBe(true);
  expect(next?.claim('fr')).toBe(false);
});

it('recovers unattempted Stage rows only after a deliberate choice', async () => {
  const { client, wrapper } = setup({ status: 'pending', last_attempt_at: null, audio_url: null, provider: null });
  const useTrack = () => useCachedVideoDub('stranded', 'es', true, {
    stage: true, request: getStageRecordingLanguage('stranded').request,
  });
  const preview = renderHook(useTrack, { wrapper });
  await waitFor(() => expect(preview.result.current?.status).toBe('not-asked'));
  expect(supabase.functions.invoke).not.toHaveBeenCalled();
  preview.unmount();
  requestStageRecordingDub('stranded', 'es');
  const player = renderHook(useTrack, { wrapper });
  await waitFor(() => expect(player.result.current?.status).toBe('processing'));
  expect(supabase.functions.invoke).toHaveBeenCalledWith('auto-dub', expect.objectContaining({
    body: { action: 'request', transcriptId: 'stranded', lang: 'es', stageDubRequested: true },
  }));
  player.unmount();
  const again = renderHook(useTrack, { wrapper });
  await waitFor(() => expect(again.result.current?.status).toBe('processing'));
  expect(supabase.functions.invoke).toHaveBeenCalledTimes(1);
  again.unmount();
  client.clear();
});
