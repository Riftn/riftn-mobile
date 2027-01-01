import { act, renderHook } from '@testing-library/react-native';

const mockSent: any[] = [];
const mockHandlers: Record<string, (raw: any) => void> = {};
let mockLeft = 0;
const mockSocket = {
  on: (event: string, run: any) => { mockHandlers[event] = run; return () => { delete mockHandlers[event]; }; },
  emitAuthed: (event: string, body: any, ack?: any) => {
    mockSent.push([event, body]);
    ack?.({ ok: true, leftSec: mockLeft, price: { tokens: 400, minutes: 30 }, on: !!body.language && mockLeft > 0 });
  },
  isCoreConnected: () => true, coreConnected: true, connectionEpoch: 1,
};
jest.mock('../../context/WebSocketContext', () => ({ useWebSocket: () => mockSocket }));
jest.mock('../../libs/auth.utils', () => ({ getAuthToken: async () => 'fresh' }));
jest.mock('../../libs/token-refresh', () => ({ tokenRefreshManager: { ensureFreshToken: async () => undefined } }));
jest.mock('../../libs/stage-caption-channel', () => ({ SOURCE_LANGUAGE: 'source' }));
jest.mock('../../hooks/useStageCaptions', () => ({ useCaptionLanguage: () => 'tr', useShowLiveCaptions: () => true }));

import { useLiveCaptions } from '../../hooks/useLiveCaptions';
import { readLiveCaption } from '../../libs/live-captions';

const behind = () => 0;

it('shows nothing until paid, starts after paying, and goes off when the time is used up', async () => {
  const over = jest.fn();
  const { result } = renderHook(() => useLiveCaptions('live', true, behind, '0xme', over));
  await act(async () => {});
  expect(mockSent[0][1]).toEqual({ streamId: 'live', pay: true, token: 'fresh', language: 'tr' });
  expect(result.current).toMatchObject({ on: false, wanted: true, offer: { leftSec: 0, price: { tokens: 400, minutes: 30 } } });

  mockLeft = 1800;
  await act(async () => { result.current.ask(); });
  expect(result.current.on).toBe(true);
  act(() => mockHandlers['stream.captions.line']({ streamId: 'live', language: 'tr', id: '1', text: 'Merhaba', final: true }));

  act(() => mockHandlers['stream.captions.over']({ streamId: 'live' }));
  expect(over).toHaveBeenCalled();
  expect(result.current.on).toBe(false);
});

it('keeps caption text in the selected language', () => {
  const greetings = { en: 'Hello', es: 'Hola', fr: 'Bonjour', de: 'Hallo', pt: 'Olá', it: 'Ciao',
    ja: 'こんにちは', ko: '안녕하세요', zh: '你好', ar: 'مرحبًا', hi: 'नमस्ते', ru: 'Привет', tr: 'Merhaba', id: 'Halo' };
  for (const [language, text] of Object.entries(greetings)) {
    const raw = { streamId: 'live', language, text, id: '1', final: true };
    expect(readLiveCaption(raw, 'live', language)?.text).toBe(text);
    expect(readLiveCaption(raw, 'live', 'other')).toBeNull();
  }
});

it('keeps the final words when an older timer fires after catching up', async () => {
  jest.useFakeTimers();
  const previous = mockLeft;
  try {
    mockLeft = 1800;
    let delay = 2;
    const lag = () => delay;
    const over = jest.fn();
    const { result, unmount } = renderHook(() => useLiveCaptions('live', true, lag, '0xme', over));
    await act(async () => {});
    const say = mockHandlers['stream.captions.line'];
    const raw = { streamId: 'live', language: 'tr', id: '1' };
    say({ ...raw, text: 'Mer', final: false });
    delay = 0;
    say({ ...raw, text: 'Merhaba', final: true });
    act(() => { jest.advanceTimersByTime(2000); });
    expect(result.current.line?.text).toBe('Merhaba');
    act(() => { jest.advanceTimersByTime(5000); });
    expect(result.current.line).toBeNull();
    unmount();
  } finally {
    mockLeft = previous;
    jest.useRealTimers();
  }
});
