import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { PremiumPicker } from '../../components/Premium/PremiumPicker';

const mockMutate = jest.fn((act: () => unknown) => act());
const mockSubscribe = jest.fn();
let mockMe: any;
let mockBalance = 0;

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ View: 'View', Text: 'Text', Pressable: 'Pressable', Image: 'Image', ActivityIndicator: 'ActivityIndicator', StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s } }));
jest.mock('react-native-reanimated', () => ({ __esModule: true, default: { View: 'View' }, useSharedValue: (value: number) => ({ value }), useAnimatedStyle: () => ({}), withTiming: (value: number) => value }));
jest.mock('lucide-react-native', () => ({ Check: 'Check', Minus: 'Minus', X: 'X' }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, values?: { plan?: string; amount?: string }) => [key, values?.plan, values?.amount].filter(Boolean).join(' '), i18n: { language: 'en' } }) }));
jest.mock('../../config/storefront', () => ({ TOKEN_SPENDING_ENABLED: true }));
jest.mock('../../context/AuthContext', () => ({ useAuthActions: () => ({ requireAuth: (act: () => void) => act() }) }));
jest.mock('../../hooks/usePremium', () => ({ usePremium: () => ({ me: mockMe, onSale: true, change: { mutate: mockMutate, isPending: false } }) }));
jest.mock('../../hooks/useTokenCheckout', () => ({ useTokenCheckout: (cost: number) => ({ balance: mockBalance, short: mockBalance < cost }) }));
jest.mock('../../services/premium.service', () => ({ subscribePremium: (plan: string) => mockSubscribe(plan) }));
jest.mock('../../components/Wallet/useTokenTopUp', () => ({ useTokenTopUp: jest.fn() }));
jest.mock('../../components/ui/GlassModal', () => ({ __esModule: true, default: ({ children }: any) => children }));
jest.mock('../../components/page/PageKit', () => ({ useKitColors: () => ({}) }));
jest.mock('../../libs/links.utils', () => ({ openInApp: jest.fn() }));
jest.mock('../../libs/toast', () => ({ toastSuccess: jest.fn() }));

const prices = { extra: '4990', family: '11990', xl: '50000' };
const topUp = { open: jest.fn(), showing: false, sheet: null };
const show = () => render(<PremiumPicker topUp={topUp} />);

beforeEach(() => {
  jest.clearAllMocks();
  mockMe = { prices, paid: null };
  mockBalance = 6_000;
});

describe('buying Premium in the app', () => {
  it('starts the plan when the balance covers it', () => {
    const screen = show();
    screen.getByText('premiumPlan.renews 4,990');
    fireEvent.press(screen.getByText('premiumPlan.get Extra 4,990'));
    expect(mockSubscribe).toHaveBeenCalledWith('extra');
    expect(topUp.open).not.toHaveBeenCalled();
  });

  it('offers Tokens instead of charging when the balance is short', () => {
    const screen = show();
    fireEvent.press(screen.getByText('Family'));
    screen.getByText('topUp.short 5,990');
    fireEvent.press(screen.getByText('tokenPacks.title'));
    expect(topUp.open).toHaveBeenCalled();
    expect(mockSubscribe).not.toHaveBeenCalled();
  });

  it('takes nothing today for a smaller plan', () => {
    mockMe = { prices, paid: { plan: 'xl', status: 'active', paidUntil: '2027-01-19T10:00:00Z', cancelAtEnd: false, nextPlan: null } };
    mockBalance = 0;
    const screen = show();
    screen.getByText('premiumPlan.current');
    fireEvent.press(screen.getByText('Extra'));
    screen.getByText('premiumPlan.startsLater');
    fireEvent.press(screen.getByText('premiumPlan.switch'));
    expect(mockSubscribe).toHaveBeenCalledWith('extra');
  });

  it('says what paying adds when a badge already gives the plan', () => {
    mockMe = { prices, paid: null, plan: 'family', source: 'staking' };
    const screen = show();
    screen.getByText('premiumPlan.alreadyFree Riftn Family 3,300 premiumPlan.renews 4,990');
    fireEvent.press(screen.getByText('Extra Large'));
    expect(screen.queryByText(/alreadyFree/)).toBeNull();
  });
});
