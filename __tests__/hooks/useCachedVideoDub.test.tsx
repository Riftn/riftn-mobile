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
it('keeps newer realtime completion when a request finishes late, and isolates languages', async () => {
  let receive!: (event: any) => void;
  let finish!: (value: any) => void;
  const db: any = { select: () => db, eq: () => db, maybeSingle: async () => ({ data: null }) };
  (supabase.from as any).mockReturnValue(db);
  (supabase.functions.invoke as any).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  (supabase.channel as any).mockImplementation(() => {
    const channel: any = { on: (_type: any, _filter: any, callback: any) => { receive = callback; return channel; }, subscribe: () => channel };
    return channel;
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => React.createElement(QueryClientProvider, { client, children });
  const hook = renderHook(() => useCachedVideoDub('t1', 'es', true), { wrapper });
  await waitFor(() => expect(finish).toBeDefined());
  act(() => receive({ new: { language: 'es', provider: 'chatterbox-multilingual-v3', status: 'ready', audio_url: 'voice.m4a' } }));
  await act(async () => finish({ data: { status: 'processing' } }));
  await waitFor(() => expect(hook.result.current?.status).toBe('ready'));
  expect(hook.result.current?.audioUrl).toBe('voice.m4a');
  act(() => receive({ new: { language: 'fr', provider: 'chatterbox-multilingual-v3', status: 'failed' } }));
  expect(client.getQueryData(['cached-video-dub', 't1', 'es'])).toMatchObject({ status: 'ready' });
  hook.unmount(); client.clear();
});

type Row = { status: string; audio_url: string | null; provider: string } | null;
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
