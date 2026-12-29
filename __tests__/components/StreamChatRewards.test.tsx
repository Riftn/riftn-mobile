import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { StreamChatRewards } from '../../components/LiveViewer/StreamChatRewards';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ ScrollView: 'ScrollView', Text: 'Text', View: 'View', StyleSheet: { create: (styles: unknown) => styles } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: { language: 'en' }, t: (key: string) => key }) }));
jest.mock('../../components/LiveViewer/PointsIcon', () => ({ PointsIcon: () => null }));

const mockPoll = jest.fn();
jest.mock('../../hooks/usePollTranslation', () => ({ usePollTranslation: (...args: unknown[]) => mockPoll(...args) }));

it('shows reward names in the reader’s language: ours for starters, translated for typed ones', () => {
  mockPoll.mockReturnValue({ question: '', option: () => 'Benimle shot at' });
  const reward = (id: string, title: string) => ({ id, title, cost: 100, enabled: true, needsText: false });
  let view!: ReactTestRenderer;
  act(() => { view = create(<StreamChatRewards summary={{
    live: true, creator: 'host', rewards: [reward('1', 'Pick the next song'), reward('2', 'Take a Shot with Me')],
    recentRedemptions: [{ id: 'r1', title: 'Take a Shot with Me' }], giving: { enabled: false, dailyCap: 500 },
  }} />); });
  const text = view.root.findAll(n => String(n.type) === 'Text').map(n => n.props.children);
  expect(text.filter(t => t === 'Benimle shot at')).toHaveLength(2);
  expect(text).toContain('livePoints.starter.song');
  // Only the typed name is sent, once.
  expect(mockPoll).toHaveBeenLastCalledWith(0, undefined, [{ index: 0, text: 'Take a Shot with Me' }], true);
  act(() => { view.unmount(); });
  mockPoll.mockReset();
});

it('shows offers, costs and earlier redemptions below chat, and hides the strip in an empty room', () => {
  const summary = {
    live: true, creator: 'host', rewards: [{ id: '1', title: 'Choose a track', cost: 150, enabled: true, needsText: true }],
    recentRedemptions: [{ id: 'r1', title: 'Hydrate' }],
    giving: { enabled: false, dailyCap: 500 },
  };
  let view!: ReactTestRenderer;
  act(() => { view = create(<StreamChatRewards summary={summary} />); });
  const text = view.root.findAll(n => String(n.type) === 'Text').map(n => n.props.children);
  expect(text).toEqual(expect.arrayContaining(['Choose a track', '150', 'Hydrate']));
  act(() => { view.update(<StreamChatRewards summary={{ ...summary, rewards: [], recentRedemptions: [] }} />); });
  expect(view.toJSON()).toBeNull();
  act(() => { view.unmount(); });
});
