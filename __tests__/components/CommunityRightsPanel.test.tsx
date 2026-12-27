import React from 'react';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import { useMemberRoster } from '../../libs/use-member-roster';
import { Platform } from 'react-native';
import { MemberRightsPreview } from '../../components/Communities/manage/MemberRightsPreview';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Platform: { OS: 'ios', select: (options: Record<string, unknown>) => options.ios ?? options.default },
  StyleSheet: { create: (styles: unknown) => styles, flatten: (style: unknown) => style },
  View: 'View', Text: 'Text', TouchableOpacity: 'View',
}));
jest.mock('../../components/ui/Icon', () => ({ __esModule: true, default: 'Icon' }));
jest.mock('../../config/storefront', () => ({ IS_APP_STORE_BUILD: false }));
jest.mock('../../i18n/copy', () => ({ translateCopy: (_key: string, opt: { defaultValue: string }) => opt.defaultValue }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { language: 'en' }, t: (_key: string, opt: { defaultValue: string }) => opt.defaultValue }),
}));

const props = {
  community: { id: 'alpha', default_permissions: { send_messages: true, pin_messages: false, add_members: true } } as never,
  member: { community_id: 'alpha', status: 'active', role: 'member', muted_until: '2999-01-01T00:00:00Z' } as never,
  canRestrict: true,
};

it('filters only the current roster and drops expired mutes without refetching', () => {
  jest.useFakeTimers();
  const member = { community_id: 'a', status: 'active', role: 'member', muted_until: new Date(Date.now() + 500).toISOString() };
  const staff = { ...member, role: 'admin', muted_until: null };
  const rows = [member, staff, { ...member, community_id: 'b' }, { ...member, status: 'pending' }];
  const hook = renderHook(() => useMemberRoster('a', rows));
  try {
    expect(hook.result.current.selected).toEqual([member, staff]);
    act(() => { hook.result.current.choose('staff'); });
    expect(hook.result.current.selected).toEqual([staff]);
    act(() => { hook.result.current.choose('members'); });
    expect(hook.result.current.selected).toEqual([member]);
    act(() => { hook.result.current.choose('muted'); });
    expect(hook.result.current.selected).toEqual([member]);
    act(() => { jest.advanceTimersByTime(501); });
    expect(hook.result.current.selected).toEqual([]);
    act(() => { hook.result.current.choose('all'); });
    expect(hook.result.current.selected).toEqual([member, staff]);
  } finally {
    hook.unmount();
    jest.useRealTimers();
  }
});
const admin = { community_id: 'alpha', status: 'active', role: 'admin', permissions: { send_messages: false, pin_messages: true } } as never;
const original = Platform.OS;
afterEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: original });
});

it.each(['android', 'ios'])('explains eight real permissions only for authorized targets on %s', os => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
  const view = render(<MemberRightsPreview {...props} />);
  expect(view.queryByText('Active mute')).toBeNull();
  fireEvent.press(view.getByText('View permissions'));
  expect(view.getAllByText('Active mute')).toHaveLength(3);
  expect(view.getAllByText('Allowed')).toHaveLength(1);
  expect(view.getAllByText('Denied')).toHaveLength(7);
  const channel = { id: 'alpha', kind: 'channel', default_permissions: { send_messages: true } } as never;
  const regular = { community_id: 'alpha', status: 'active', role: 'member' } as never;
  view.rerender(<MemberRightsPreview {...props} community={channel} member={regular} />);
  expect(view.getByText(/Only owners and admins can post/)).toBeTruthy();
  expect(view.getAllByText('Allowed')).toHaveLength(1);
  view.rerender(<MemberRightsPreview {...props} community={channel} member={admin} />);
  expect(view.queryByText(/Only owners and admins can post/)).toBeNull();
  view.rerender(<MemberRightsPreview {...props} member={regular} />);
  expect(view.queryByText(/Only owners and admins can post/)).toBeNull();
  view.rerender(<MemberRightsPreview {...props} member={admin} />);
  expect(view.getAllByText('Admin setting')).toHaveLength(2);
  expect(view.getAllByText('Allowed')).toHaveLength(2);
  expect(view.queryByText('Active mute')).toBeNull();
  fireEvent.press(view.getByText('View permissions'));
  expect(view.queryByText('Admin setting')).toBeNull();
  view.rerender(<MemberRightsPreview {...props} canRestrict={false} />);
  expect(view.queryByText('View permissions')).toBeNull();
  view.rerender(<MemberRightsPreview {...props} community={{ id: 'beta' } as never} />);
  expect(view.queryByText('View permissions')).toBeNull();
});
