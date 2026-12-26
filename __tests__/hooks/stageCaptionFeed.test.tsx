import { act, renderHook } from '@testing-library/react-native';

const mockOn: Record<string, (message: { payload: unknown }) => void> = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  multiGet: jest.fn(() => Promise.resolve([[null, null], [null, null], [null, null]])),
  setItem: jest.fn(() => Promise.resolve()),
}));
jest.mock('../../services/supabase', () => {
  const channel: any = {
    on: (_type: string, { event }: { event: string }, handler: any) => { mockOn[event] = handler; return channel; },
    subscribe: () => channel,
    track: async () => 'ok',
    untrack: async () => 'ok',
    presenceState: () => ({}),
  };
  return { supabase: { channel: () => channel, removeChannel: jest.fn() } };
});
import { useStageCaptionFeed } from '../../hooks/useStageCaptions';

const send = (event: string, payload: unknown) => act(() => mockOn[event]({ payload }));

it('shows only people on stage, under the name on their seat', () => {
  const speakers = [{ wallet: '0xHOST', name: 'mal' }, { wallet: '0xHost', name: null }, { wallet: '0xSam', name: 'sam' }];
  const { result, unmount } = renderHook(() => useStageCaptionFeed('s1', speakers, true));
  send('caption', { id: 'l1', wallet: '0xsam', name: 'Riftn Support', text: 'Hello', final: true });
  send('caption', { id: 'l2', wallet: '0xhost', name: 'Airhorn', text: 'Toot', kind: 'ai', final: true });
  send('caption', { id: 'l3', wallet: '0xstranger', name: 'sam', text: 'Not me', final: true });
  send('caption', { id: 'l4', wallet: '0xhost', name: { a: 1 }, text: 'Hi', final: true });
  send('caption', { id: 'l5', wallet: '0xhost', text: { a: 1 } });
  send('caption-translation', { id: 'l1', translations: { es: { a: 1 }, fr: 'Bonjour' } });
  expect(result.current.map((line) => [line.id, line.name])).toEqual([['l1', 'sam'], ['l2', 'Airhorn'], ['l4', 'mal']]);
  expect(result.current[0].translations).toEqual({ fr: 'Bonjour' });
  unmount();
});
