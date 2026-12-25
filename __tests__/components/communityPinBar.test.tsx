import React from 'react';
import fs from 'fs';
import path from 'path';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { CommunityPinBar, type PinBarMessage } from '../../components/Communities/CommunityPinBar';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ View: 'View', Text: 'Text', Pressable: 'Pressable', StyleSheet: { create: (s: unknown) => s, hairlineWidth: 0.5 } }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (_k: string, o?: { defaultValue?: string }) => o?.defaultValue ?? _k }) }));

const glass = { card: '#16112A', cardForeground: '#fff', border: '#2C2345', accent: '#A78BFA', mutedForeground: '#aaa' };
const light = { card: '#FFFFFF', cardForeground: '#0B0B0D', border: 'rgba(11,11,13,0.09)', accent: '#0B0B0D', mutedForeground: '#71717A' };
const pin = (id: string, at: string): PinBarMessage => ({ id, pinned_at: at, sender: `user ${id}`, preview: `text ${id}` });
const base = { colors: glass, canUnpin: false, onJump: jest.fn(), onUnpin: jest.fn(), onOpenList: jest.fn() };
const byId = (t: ReactTestRenderer, id: string) => t.root.findAll(n => n.props.testID === id && typeof n.type === 'string');
const flat = (s: unknown): Record<string, unknown> => Object.assign({}, ...([] as unknown[]).concat(s as never).flat(Infinity as 1));

it('renders nothing with no pins', () => {
  let t!: ReactTestRenderer;
  act(() => { t = create(<CommunityPinBar {...base} pins={[]} />); });
  expect(t.toJSON()).toBeNull();
});

it.each([['glass', glass], ['light', light]])('uses the solid %s card surface, full width, non-shrinking', (_n, colors) => {
  let t!: ReactTestRenderer;
  act(() => { t = create(<CommunityPinBar {...base} colors={colors} pins={[pin('a', '2026-01-01')]} />); });
  const style = flat(byId(t, 'community-pin-bar')[0].props.style);
  expect(style.backgroundColor).toBe(colors.card);
  expect(style.borderBottomColor).toBe(colors.border);
  expect(style.width).toBe('100%');
  expect(style.flexShrink).toBe(0);
  expect(style.position).toBeUndefined();
});

it('single pin has no segments or arrows; multiple pins step and jump to older ones', () => {
  const onJump = jest.fn();
  let t!: ReactTestRenderer;
  act(() => { t = create(<CommunityPinBar {...base} onJump={onJump} pins={[pin('a', '2026-01-01')]} />); });
  expect(byId(t, 'pin-segments')).toHaveLength(0);
  expect(byId(t, 'pin-next')).toHaveLength(0);
  act(() => { t.update(<CommunityPinBar {...base} onJump={onJump} pins={[pin('c', '3'), pin('b', '2'), pin('a', '1')]} />); });
  expect(byId(t, 'pin-segments')[0].children).toHaveLength(3);
  act(() => { byId(t, 'pin-prev')[0].props.onPress(); });
  act(() => { byId(t, 'pin-jump')[0].props.onPress(); });
  expect(onJump).toHaveBeenLastCalledWith('a');
});

it('unread dot only for newer pins; unpin only with permission', () => {
  const onUnpin = jest.fn();
  let t!: ReactTestRenderer;
  act(() => { t = create(<CommunityPinBar {...base} seenAt="2026-01-15" pins={[pin('a', '2026-02-01')]} />); });
  expect(byId(t, 'pin-unread')).toHaveLength(1);
  expect(byId(t, 'pin-unpin')).toHaveLength(0);
  act(() => { t.update(<CommunityPinBar {...base} canUnpin onUnpin={onUnpin} seenAt="2026-03-01" pins={[pin('a', '2026-02-01')]} />); });
  expect(byId(t, 'pin-unread')).toHaveLength(0);
  act(() => { byId(t, 'pin-unpin')[0].props.onPress(); });
  expect(onUnpin).toHaveBeenCalledWith('a');
});

it('chat panel renders the pin row before the message list, not inside it', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../components/Communities/CommunityChatPanel.tsx'), 'utf8');
  const bar = src.indexOf('<CommunityPinBar');
  expect(bar).toBeGreaterThan(0);
  expect(bar).toBeLessThan(src.indexOf('ref={listRef}'));
  expect(src).not.toContain('styles.pinnedBar');
});

it('pins list filters by type and search, and is empty when nothing matches', () => {
  const { filterPins } = jest.requireActual('../../libs/community-pins');
  const item = (id: string, preview: string, extra = {}) => ({ id, sender: `user ${id}`, preview, message_type: 'text', image_url: null, pinned_at: '1', pinned_by: null, reactionCount: 0, ...extra });
  const items = [item('a', 'rules here'), item('b', 'see https://riftn.com'), item('c', 'Media', { message_type: 'image', image_url: 'x.webp' })];
  const ids = (l: { id: string }[]) => l.map(p => p.id);
  expect(ids(filterPins(items, '', 'media'))).toEqual(['c']);
  expect(ids(filterPins(items, '', 'links'))).toEqual(['b']);
  expect(ids(filterPins(items, 'RULES', 'text'))).toEqual(['a']);
  expect(filterPins(items, 'nope', 'all')).toEqual([]);
  const src = fs.readFileSync(path.join(__dirname, '../../components/Communities/CommunityChatPanel.tsx'), 'utf8');
  expect(src).toContain('<CommunityPinsSheet');
  expect(src).toContain('pins={pinItems}');
});
