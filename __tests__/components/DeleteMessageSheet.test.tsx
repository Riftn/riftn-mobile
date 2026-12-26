import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import DeleteMessageSheet from '../../components/DM/DeleteMessageSheet';
import { setAppPref } from '../../hooks/useAppPrefs';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Modal: 'Modal', View: 'View', Text: 'Text', Pressable: 'Pressable', TouchableOpacity: 'TouchableOpacity',
  Platform: { OS: 'ios' },
  StyleSheet: { create: (styles: unknown) => styles, flatten: (style: unknown) => style },
}));
jest.mock('../../hooks/useAppPrefs', () => ({ getAppPrefs: () => ({}), setAppPref: jest.fn() }), { virtual: true });
jest.mock('../../theme/sheetGlass', () => ({ SHEET_GLASS_FILL: 'transparent' }), { virtual: true });
jest.mock('../../components/ui/Icon', () => () => null);
jest.mock('../../components/ui/SheetGlass', () => ({ SheetGlassFill: () => null }));
jest.mock('../../components/ui/SheetBackdrop', () => ({
  __esModule: true, default: () => null, useSheetBackdrop: () => ({}),
}));
jest.mock('../../components/ui/DraggableSheet', () => require('react-native').View);
jest.mock('react-native-gesture-handler', () => ({ GestureHandlerRootView: require('react-native').View }), { virtual: true });
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }), { virtual: true });
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }), { virtual: true });
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: { View: require('react-native').View },
  Easing: { in: jest.fn(), out: jest.fn() },
  useSharedValue: (value: number) => ({ value }),
  useAnimatedStyle: () => ({}),
  // Keep the exit animation pending.
  withTiming: (value: number) => value,
}), { virtual: true });

it.each(['chat', 'message'] as const)('ignores presses during %s dismissal', (subject) => {
  const request = { subject, count: 1, canDeleteForEveryone: true, onDelete: jest.fn() };
  const onClose = jest.fn();
  const view = render(<DeleteMessageSheet request={request} onClose={onClose} />);
  if (subject === 'message') fireEvent.press(view.getByTestId('delete-remember'));
  fireEvent.press(view.getByTestId('delete-backdrop'));
  expect(onClose).toHaveBeenCalledTimes(1);
  fireEvent.press(view.getByTestId('delete-me'));
  view.rerender(<DeleteMessageSheet request={null} onClose={onClose} />);
  fireEvent.press(view.getByTestId('delete-everyone'));
  expect(request.onDelete).not.toHaveBeenCalled();
  expect(setAppPref).not.toHaveBeenCalled();
});

it.each(['me', 'everyone'])('allows an explicit %s choice', (scope) => {
  const request = { subject: 'chat' as const, count: 1, canDeleteForEveryone: true, onDelete: jest.fn() };
  const view = render(<DeleteMessageSheet request={request} onClose={jest.fn()} />);
  fireEvent.press(view.getByTestId('delete-' + scope));
  expect(request.onDelete).toHaveBeenCalledTimes(1);
  expect(request.onDelete).toHaveBeenCalledWith(scope);
});
