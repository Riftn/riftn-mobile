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
