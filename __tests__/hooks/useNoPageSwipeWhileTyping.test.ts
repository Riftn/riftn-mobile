import { renderHook } from '@testing-library/react-native';

const mockHeard = new Map<string, () => void>();
const mockSetOptions = jest.fn();
jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  Keyboard: { addListener: (name: string, fn: () => void) => { mockHeard.set(name, fn); return { remove: () => mockHeard.delete(name) }; } },
}));
jest.mock('@react-navigation/native', () => {
  const navigation = { setOptions: (options: unknown) => mockSetOptions(options) };
  return { useNavigation: () => navigation };
});

import { useNoPageSwipeWhileTyping } from '../../hooks/useNoPageSwipeWhileTyping';

it('a sideways drag cannot leave the page until the keyboard is all the way down', () => {
  const { unmount } = renderHook(() => useNoPageSwipeWhileTyping());
  mockHeard.get('keyboardWillShow')!();
  expect(mockSetOptions).toHaveBeenLastCalledWith({ fullScreenGestureEnabled: false });
  mockHeard.get('keyboardDidHide')!();
  expect(mockSetOptions).toHaveBeenLastCalledWith({ fullScreenGestureEnabled: true });
  unmount();
  expect(mockHeard.size).toBe(0);
});
