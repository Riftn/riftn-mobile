import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { BadgeMuseumPanel } from '../../components/Profile/BadgeMuseum';
import { badgeMuseumIsShown } from '../../hooks/useMilestones';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', ScrollView: 'ScrollView', TouchableOpacity: 'TouchableOpacity',
  useWindowDimensions: () => ({ width: 390, height: 844 }),
  StyleSheet: {
    create: (styles: unknown) => styles,
    flatten: (styles: unknown) => (Array.isArray(styles) ? Object.assign({}, ...styles) : styles),
  },
}));
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: 'Animated.View' },
  Easing: { bezier: () => () => 0, inOut: () => () => 0, quad: () => 0, out: () => () => 0, cubic: () => 0 },
  useSharedValue: (value: number) => ({ value }),
  useAnimatedStyle: (style: () => object) => style(),
  withDelay: (_ms: number, value: number) => value,
  withRepeat: (value: number) => value,
  withTiming: (value: number) => value,
}));
jest.mock('../../components/common/LateArrival', () => ({ __esModule: true, default: ({ children }: { children: unknown }) => children }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../components/Premium/NameBadgePicker', () => ({ NameBadgePicker: () => null }));
jest.mock('../../components/FanBadge/FanBadgeEntry', () => ({ FanBadgeEntry: () => null }));
jest.mock('../../components/FanBadge/FanBadgeSheet', () => ({ __esModule: true, default: () => null, FanBadgeSheet: () => null }));
jest.mock('../../components/FanBadge/FanBadgeArt', () => ({ FanBadgeArt: () => null, FlagArt: () => null }));
jest.mock('../../context/ThemeContext', () => ({
  useAppTheme: () => ({ accent: [140, 76, 222], isLight: false, theme: 'hazy' }),
  useThemeRootStyle: () => null,
}));
jest.mock('@react-navigation/native', () => ({ NavigationContext: jest.requireActual('react').createContext(undefined) }));
jest.mock('../../components/ui/GlassModal', () => 'GlassModal');
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg', Circle: 'Circle', Defs: 'Defs', RadialGradient: 'RadialGradient', LinearGradient: 'LinearGradient', Path: 'Path', Stop: 'Stop',
}));
jest.mock('../../libs/api.client', () => ({ apiClient: { get: jest.fn() } }));

let mockData: any = null;
jest.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: mockData }) }));

const step = (id: string, kind: string, rarity: number, earned: boolean) => ({ id, kind, goal: 1, rarity, value: earned ? 1 : 0, earned });
const museum = (over: Record<string, unknown> = {}) => ({
  address: '0xabc',
  milestones: [
    step('views_1k', 'views', 30, true),
    step('likes_1k', 'likes', 72, true),
    step('followers_1k', 'followers', 80, true),
    step('videos_10', 'videos', 40, true),
    step('videos_200', 'videos', 92, false),
  ],
  top: ['followers_1k', 'likes_1k', 'videos_10'],
  earned: 4,
  total: 5,
  hidden: false,
  updatedAt: '2026-11-23T00:00:00Z',
  ...over,
});

const medalIcons = () =>
  screen.UNSAFE_root.findAll((n: any) => n.type === 'Icon' && n.parent?.parent?.type === 'Animated.View').map((n: any) => n.props.name);

it('is off until the owner switches it on', () => {
  expect(badgeMuseumIsShown(undefined)).toBe(false);
  expect(badgeMuseumIsShown({ badgeMuseumVisibility: 'hidden' })).toBe(false);
  expect(badgeMuseumIsShown({ badgeMuseumVisibility: 'public' })).toBe(true);
});

it('puts the four rarest earned medals in the profile strip when switched on', () => {
  mockData = museum();
  render(<BadgeMuseumPanel address="0xabc" />);
  expect(medalIcons()).toEqual(['Users', 'Heart', 'Clapperboard', 'Eye']);
  expect(screen.getByText(/badgeMuseum\.seeAll/)).toBeTruthy();
});

it('renders nothing until a badge is earned', () => {
  mockData = museum({ milestones: [step('videos_200', 'videos', 92, false)], earned: 0, top: [] });
  render(<BadgeMuseumPanel address="0xabc" />);
  expect(screen.toJSON()).toBeNull();
});

it('shows nothing on the profile while off, the owner included', () => {
  mockData = museum({ hidden: true });
  const panel = render(<BadgeMuseumPanel address="0xabc" />);
  expect(panel.toJSON()).toBeNull();
});
