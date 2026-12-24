import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { PremiumPlanSheet } from '../../components/Premium/PremiumPlanSheet';

const mockMutate = jest.fn((act: () => unknown) => act());
const mockSubscribe = jest.fn();
const mockTopUp = jest.fn();
let mockMe: any;
let mockBalance = 0;

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ View: 'View', Text: 'Text', Pressable: 'Pressable', StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }) }));
jest.mock('../../hooks/usePremium', () => ({ usePremium: () => ({ me: mockMe, change: { mutate: mockMutate, isPending: false } }) }));
jest.mock('../../hooks/useTokenCheckout', () => ({ useTokenCheckout: (cost: number) => ({ balance: mockBalance, short: mockBalance < cost }) }));
jest.mock('../../services/premium.service', () => ({ subscribePremium: (plan: string) => mockSubscribe(plan) }));
jest.mock('../../components/Wallet/useTokenTopUp', () => ({ useTokenTopUp: () => ({ open: mockTopUp, showing: false, sheet: null }) }));
jest.mock('../../components/ui/GlassModal', () => ({ __esModule: true, default: ({ children }: any) => children }));
jest.mock('../../components/Subscription/TokenPayRows', () => ({ TokenPayRows: ({ cost, note }: any) => require('react').createElement('Text', null, `${cost} ${note}`) }));
jest.mock('../../components/page/PageKit', () => ({
  KitButton: ({ label, onPress }: any) => require('react').createElement('Pressable', { onPress }, require('react').createElement('Text', null, label)),
}));
jest.mock('../../libs/toast', () => ({ toastSuccess: jest.fn() }));

const prices = { extra: '4990', family: '11990', xl: '50000' };

beforeEach(() => {
  jest.clearAllMocks();
  mockMe = { prices, paid: null };
  mockBalance = 6_000;
});

describe('buying Premium in the app', () => {
  it('starts the plan when the balance covers it', () => {
    const screen = render(<PremiumPlanSheet plan="extra" onClose={jest.fn()} />);
    screen.getByText('4990 premiumPlan.renewNote');
    fireEvent.press(screen.getByText('premiumPlan.start'));
    expect(mockSubscribe).toHaveBeenCalledWith('extra');
    expect(mockTopUp).not.toHaveBeenCalled();
  });

  it('offers Tokens instead of charging when the balance is short', () => {
    const screen = render(<PremiumPlanSheet plan="family" onClose={jest.fn()} />);
    fireEvent.press(screen.getByText('badgeShowcase.buyTokens'));
    expect(mockTopUp).toHaveBeenCalled();
    expect(mockSubscribe).not.toHaveBeenCalled();
  });

  it('takes nothing today for a smaller plan', () => {
    mockMe = { prices, paid: { plan: 'xl', status: 'active', paidUntil: '2027-01-19T10:00:00Z', cancelAtEnd: false, nextPlan: null } };
    mockBalance = 0;
    const screen = render(<PremiumPlanSheet plan="extra" onClose={jest.fn()} />);
    screen.getByText('0 premiumPlan.startsLater');
    fireEvent.press(screen.getByText('premiumPlan.switch'));
    expect(mockSubscribe).toHaveBeenCalledWith('extra');
  });

  it('says what paying adds when a badge already gives the plan', () => {
    mockMe = { prices, paid: null, plan: 'family', source: 'staking' };
    const screen = render(<PremiumPlanSheet plan="extra" onClose={jest.fn()} />);
    screen.getByText('4990 premiumPlan.alreadyFree premiumPlan.renewNote');
    screen.rerender(<PremiumPlanSheet plan="xl" onClose={jest.fn()} />);
    expect(screen.queryByText(/alreadyFree/)).toBeNull();
  });
});
