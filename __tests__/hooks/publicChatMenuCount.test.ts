let mockOn = true;
jest.mock('../../libs/public-chat-alerts', () => ({ usePublicChatAlertsEnabled: () => mockOn }));
jest.mock('../../libs/public-chat-unread-store', () => ({
  createPublicChatUnreadStore: () => ({ subscribe: () => () => {}, hasSynced: () => true, count: () => 7 }),
}));
jest.mock('../../context/AuthContext', () => ({ useAuthState: () => ({ isSignedIn: true }), useUser: () => ({ address: '0xme' }) }));

import { renderHook } from '@testing-library/react-native';
import { usePublicChatMenuCount, usePublicChatUnreadCount } from '../../hooks/usePublicChatUnread';

it('keeps Public Chat out of the menu number while its alerts are off', () => {
  expect(renderHook(() => usePublicChatMenuCount()).result.current).toBe(7);
  mockOn = false;
  expect(renderHook(() => usePublicChatMenuCount()).result.current).toBe(0);
  expect(renderHook(() => usePublicChatUnreadCount()).result.current).toBe(7);
});
