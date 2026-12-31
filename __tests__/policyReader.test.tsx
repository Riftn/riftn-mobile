import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Focusable } from '../components/Focusable';
import { ErrorState } from '../components/States';
import { LANGUAGES, setLanguage, t } from '../lib/i18n';
import { PrivacyScreen } from '../screens/PrivacyScreen';
import { ThemesScreen } from '../screens/ThemesScreen';

const { act, create } = require('react-test-renderer');
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('../config/env', () => ({ APP_ORIGIN: 'https://riftn.com' }));
jest.mock('../contexts/ThemeContext', () => ({ useTvTheme: () => ({ theme: { key: 'system' } }) }));
jest.mock('../contexts/LanguageContext', () => ({ useLanguage: () => ({ choice: 'auto' }) }));
jest.mock('../config/themes', () => ({ TV_THEMES: [] }));
jest.mock('../components/Grid', () => ({ Grid: ({ footer }: { footer: React.ReactNode }) => footer }));
jest.mock('../components/ThemeBackdrop', () => ({ ThemeBackdrop: () => null }));
jest.mock('expo-updates', () => ({ isEnabled: false }));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));

const page = '<article><h1>Example</h1><h2>Section</h2><ul><li>A &amp; B</li></ul></article><p>Outside</p>';
const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
const request = jest.fn();
const original = global.fetch;
let tree: any;

beforeEach(() => {
  global.fetch = request.mockReset().mockResolvedValue({ ok: true, text: async () => page });
  mockNavigate.mockClear();
  setLanguage('en');
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  client.clear();
  global.fetch = original;
  setLanguage('en');
});

async function open(guidelines: boolean) {
  const params = guidelines ? { document: 'guidelines' as const } : undefined;
  await act(async () => {
    tree?.unmount();
    tree = create(
      <QueryClientProvider client={client}>
        <PrivacyScreen route={{ name: 'Privacy', key: 'test', params }} />
      </QueryClientProvider>,
    );
  });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
}

it('keeps Privacy first and adds one focusable guidelines row', async () => {
  await act(async () => { tree = create(<ThemesScreen />); });
  const rows = tree.root.findAllByType(Focusable);
  expect(rows).toHaveLength(2);
  expect(JSON.stringify(tree.toJSON())).toContain('Community guidelines');
  for (const row of rows) {
    expect(row.props.disabled).not.toBe(true);
    row.props.onPress();
  }
  expect(mockNavigate.mock.calls).toEqual([['Privacy'], ['Privacy', { document: 'guidelines' }]]);
});

it.each(LANGUAGES)('separates the two articles and preserves section focus in $code', async ({ code }) => {
  setLanguage(code);
  const suffix = code === 'en' ? '' : '?hl=' + code;
  if (code !== 'en') {
    expect(t('Community guidelines')).not.toBe('Community guidelines');
    const fallback = t('Read them at riftn.com/docs/guidelines');
    expect(fallback).not.toBe('Read them at riftn.com/docs/guidelines');
    expect(fallback).toContain('riftn.com/docs/guidelines');
  }
  await open(false);
  await open(true);
  expect(tree.root.findAllByType(Focusable).map((row: any) => row.props.autoFocus)).toEqual([true, false]);
  await open(false);
  expect(request.mock.calls).toEqual([['https://riftn.com/docs/privacy' + suffix], ['https://riftn.com/docs/guidelines' + suffix]]);
  for (const key of ['privacy', 'guidelines']) {
    expect(client.getQueryData([key, code])).toEqual([
      [{ kind: 'title', text: 'Example' }],
      [{ kind: 'heading', text: 'Section' }, { kind: 'item', text: 'A & B' }],
    ]);
  }
  expect(tree.root.findAllByType(Focusable).map((row: any) => row.props.autoFocus)).toEqual([true, false]);
});

it.each(['network', 'http', 'empty'])('offers the right fallback and retries after %s', async failure => {
  if (failure === 'network') request.mockRejectedValueOnce(new Error('offline'));
  else request.mockResolvedValueOnce({ ok: failure !== 'http', text: async () => '<p>Outside</p>' });
  await open(true);
  const error = tree.root.findByType(ErrorState);
  expect(error.props.detail).toBe('Read them at riftn.com/docs/guidelines');
  await act(async () => { error.props.onRetry(); });
  expect(request.mock.calls[1]).toEqual(request.mock.calls[0]);
  expect(client.getQueryData(['guidelines', 'en'])).toBeDefined();
  request.mockResolvedValueOnce({ ok: false });
  await open(false);
  expect(tree.root.findByType(ErrorState).props.detail).toBe('Read it at riftn.com/docs/privacy');
});

it('retains the existing Privacy network error detail', async () => {
  request.mockRejectedValueOnce(new Error('offline'));
  await open(false);
  expect(tree.root.findByType(ErrorState).props.detail).toBe('offline');
});
