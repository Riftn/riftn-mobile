import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NOTES_QUERY_KEY, StatusRow } from '../../components/DM/NotesSheet';
import { getNotes, type NoteEntry } from '../../services/notes.service';

jest.mock("../../components/ui/KeyboardSpace", () => ({ __esModule: true, default: () => null, useKeyboardSpace: () => ({ value: 0 }), useKeyedHeight: () => null }));
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  StyleSheet: { flatten: (style: unknown) => style },
  Animated: {
    createAnimatedComponent: (component: unknown) => component,
    Value: class { interpolate() { return 0; } },
    timing: () => ({ start: () => undefined }),
  },
  View: 'View',
  Text: 'Text',
  ScrollView: 'ScrollView',
  Pressable: (props: Record<string, unknown>) =>
    require('react').createElement('View', { accessible: true, ...props }),
}));
jest.mock('../../services/notes.service', () => ({ getNotes: jest.fn() }));
jest.mock('../../services/supabase', () => ({}));
jest.mock('../../libs/supabase-wallet-client', () => ({}));
jest.mock('../../libs/misc', () => ({ getAvatarUrl: () => '' }));
jest.mock('../../libs/toast', () => ({}));
jest.mock('../../context/AuthContext', () => ({}));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ isLight: true, pageColors: { foreground: '#111', background: '#fff' } }) }));
jest.mock('../../components/common/Avatar', () => () => null);
jest.mock('../../components/DM/ChatCard', () => ({ ChatRowPane: ({ children }: { children: unknown }) => children, useChatsOnPane: () => false }));
jest.mock('../../components/common/LateArrival', () => ({ children }: { children: unknown }) => children);
jest.mock('../../components/common/SmartImage', () => ({ source }: { source: { uri: string } }) =>
  require('react').createElement('View', { testID: 'status-image', source }));
jest.mock('../../components/Stories/ActivityShelfMenu', () => ({ ActivityShelfMenu: () => null }));
jest.mock('../../components/DM/GifPicker', () => () => null);
jest.mock('../../components/Post/SoundPickerSheet', () => () => null);
jest.mock('../../components/DM/note-translate', () => ({ useNoteWords: (text?: string) => ({ shown: text }) }));
jest.mock('expo-audio', () => ({}));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: () => null, Rect: () => null }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, options?: { defaultValue: string }) => options?.defaultValue ?? key }) }));

it('opens a followed account’s status without a matching conversation', async () => {
  const author = { address: '0xabc', username: 'araf', displayName: 'Araf', avatarImageUrl: null };
  const entry: NoteEntry = {
    author,
    note: {
      id: 'status', text: 'hello', gifUrl: null, song: null, location: null,
      postedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    },
  };
  const gifUrl = 'https://media.giphy.com/media/example/giphy.gif';
  const gifEntry = { author: { ...author, username: 'gif-user' }, note: { ...entry.note, id: 'gif-status', text: 'GIF caption', gifUrl } };
  const song = { ...entry.note, id: 'song', text: '', song: { title: 'Golden hour' } } as unknown as NoteEntry['note'];
  jest.mocked(getNotes).mockResolvedValue({ mine: null, notes: [entry, gifEntry, { author: { ...author, displayName: 'Kai' }, note: song }] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const onOpen = jest.fn();
  render(
    <QueryClientProvider client={client}>
      <StatusRow me={{ ...author, address: '0xdef', username: 'viewer', displayName: 'Viewer' }} onOpen={onOpen} />
    </QueryClientProvider>,
  );

  fireEvent.press(await screen.findByRole('button', { name: 'Araf: hello' }));
  expect(onOpen).toHaveBeenCalledWith(entry);
  expect(screen.queryByRole('button', { name: /Your status/ })).toBeNull();
  fireEvent.press(screen.getByRole('button', { name: 'gif-user' }));
  expect(onOpen).toHaveBeenLastCalledWith(gifEntry);
  expect(screen.getByTestId('status-image').props.source).toEqual({ uri: gifUrl });
  expect(screen.queryByText('GIF caption')).toBeNull();
  // A song is named in words beside its icon, never with an emoji.
  expect(screen.getByRole('button', { name: 'Kai: Golden hour' })).toBeTruthy();
});

it('leaves the inbox empty above the chats when nobody has a status', () => {
  jest.mocked(getNotes).mockResolvedValue({ mine: null, notes: [] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  client.setQueryData(NOTES_QUERY_KEY, { mine: null, notes: [] });
  const { toJSON } = render(
    <QueryClientProvider client={client}>
      <StatusRow me={{ address: '0xdef', username: 'viewer', displayName: 'Viewer', avatarImageUrl: null }} onOpen={jest.fn()} />
    </QueryClientProvider>,
  );
  expect(toJSON()).toBeNull();
});
