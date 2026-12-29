import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { RecentActionsTab } from '../../components/Communities/manage/RecentActionsTab';

let mockAllowed = true;
const mockIdentityBatch = jest.fn();
jest.mock('../../components/ui/SheetEmpty', () => ({ __esModule: true, default: 'SheetEmpty' }));
jest.mock('../../components/ui/LoadErrorState', () => ({ __esModule: true, default: 'LoadErrorState' }));
jest.mock('../../components/common/PageContentSkeleton', () => ({ __esModule: true, default: 'PageContentSkeleton' }));
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Platform: { OS: 'ios', select: (options: Record<string, unknown>) => options.ios ?? options.default },
  StyleSheet: { create: (styles: unknown) => styles, flatten: (style: unknown) => style, hairlineWidth: 1 },
  View: 'View', Text: 'Text', ScrollView: 'ScrollView', TouchableOpacity: 'View', TextInput: 'TextInput',
}));
jest.mock('../../i18n/copy', () => ({ translateCopy: (_key: string, opt: { defaultValue: string }) => opt.defaultValue }));
jest.mock('../../components/ui/Icon', () => () => null);
jest.mock('../../hooks/useCommunityAdmin', () => ({
  useCommunityAdminLogQuery: () => ({ data: mockRows, isLoading: false }),
  memberLabel: (wallet: string) => wallet,
  useMemberIdentities: (addresses: string[]) => {
    mockIdentityBatch(addresses);
    return { byAddress: new Map() };
  },
}));
jest.mock('../../libs/community-permissions', () => ({
  ADMIN_LOG_VERBS: { kick_member: 'removed', delete_message: 'deleted', create_invite: 'invited' },
  getCommunityAbilities: () => ({ can: () => mockAllowed }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { language: 'en' }, t: (_key: string, opt: { defaultValue: string }) => opt.defaultValue }),
}));

const mockRows = [
  { id: '1', actor_wallet_address: 'Anna', target_wallet_address: 'Ben', action: 'kick_member', detail: {}, created_at: new Date().toISOString() },
  { id: '2', actor_wallet_address: 'Ben', target_wallet_address: 'Dee', action: 'delete_message', detail: { content: 'reserved' }, created_at: '2021-08-03T10:00:00Z' },
  { id: '3', actor_wallet_address: 'Cara', target_wallet_address: null, action: 'create_invite', detail: {}, created_at: new Date().toISOString() },
];

const panel = (id: string) => <RecentActionsTab community={{ id } as never} membership={null} />;

const original = Platform.OS;
afterEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: original });
  mockAllowed = true;
});

describe.each(['android', 'ios'])('Recent Actions on %s', os => {
  it('combines participant, date, category and text filters and resets on community changes', () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
    const view = render(panel('north'));
    fireEvent.press(view.getAllByText('Ben')[0]);
    expect(view.queryByText(/Cara/)).toBeNull();
    expect(view.getByText(/Dee/)).toBeTruthy();
    fireEvent.press(view.getByText('Today'));
    expect(view.queryByText(/Dee/)).toBeNull();
    expect(view.getByText(/Anna/)).toBeTruthy();
    fireEvent.press(view.getByText('Clear filters'));
    fireEvent.press(view.getByText('Messages'));
    expect(view.queryByText(/Anna/)).toBeNull();
    fireEvent.changeText(view.getByPlaceholderText(/wallet/), 'deleted');
    expect(view.getByText(/Dee/)).toBeTruthy();
    fireEvent.changeText(view.getByPlaceholderText(/wallet/), 'reserved');
    expect(view.queryByText(/Dee/)).toBeNull();
    expect(mockIdentityBatch).toHaveBeenLastCalledWith(['Ben', 'Dee']);
    view.rerender(panel('south'));
    expect(view.getByText(/Cara/)).toBeTruthy();
    expect(view.getByText(/Dee/)).toBeTruthy();
  });

  it('keeps cached records and filters hidden without permission', () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
    mockAllowed = false;
    const view = render(panel('north'));
    expect(view.queryByPlaceholderText(/wallet/)).toBeNull();
    expect(view.queryByText(/Anna/)).toBeNull();
    expect(mockIdentityBatch).toHaveBeenLastCalledWith([]);
  });
});
