import React from 'react';
import { act, render } from '@testing-library/react-native';
import LiveShortSlide from '../../components/Shorts/LiveShortSlide';

jest.mock('../../libs/clockRoom', () => ({ useScrollerBar: () => ({ oneRow: false, rowTop: 0, contentTop: 0 }) }));
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ View: 'View', Text: 'Text', Pressable: 'Pressable', StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s } }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'LinearGradient' }));
const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ theme: 'system', colors: { accent: '#fff' } }) }));
jest.mock('../../context/AuthContext', () => ({ useUser: () => ({ username: 'me' }) }));
jest.mock('../../components/common/LiveDot', () => ({ LiveDot: 'LiveDot' }));
jest.mock('../../components/common/LiveFeedPreview', () => 'LiveFeedPreview');
jest.mock('../../components/common/PostOptionsMenu', () => 'PostOptionsMenu');
jest.mock('../../components/ui/Icon', () => 'Icon');

const slide: any = { id: 'live-s1', __liveSlide: true, streamId: 's1', tokenId: 7, url: 'u', title: 'Night show', username: 'host', displayName: 'Host', viewers: 3 };
beforeEach(() => mockNavigate.mockClear());

it('opens the post options on a hold outside Scroller', () => {
  const view = render(<LiveShortSlide slide={slide} isActive height={800} />);
  act(() => view.getByTestId('live-slide-hold').props.onLongPress());
  const menu = view.UNSAFE_getByType('PostOptionsMenu' as any);
  expect(menu.props).toMatchObject({ visible: true, tokenId: 7, isOwner: false });
  act(() => menu.props.onClose());
  expect(view.UNSAFE_queryByType('PostOptionsMenu' as any)).toBeNull();
});

it('opens the feed drawer on a hold in Scroller, and a tap still enters the live', () => {
  const onFeedMenu = jest.fn();
  const view = render(<LiveShortSlide slide={slide} isActive height={800} onFeedMenu={onFeedMenu} />);
  const hold = view.getByTestId('live-slide-hold');
  act(() => hold.props.onLongPress());
  expect(onFeedMenu).toHaveBeenCalledTimes(1);
  expect(view.UNSAFE_queryByType('PostOptionsMenu' as any)).toBeNull();
  act(() => hold.props.onPress());
  expect(mockNavigate).toHaveBeenCalledTimes(1);
});
