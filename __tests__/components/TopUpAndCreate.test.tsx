import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { packsFor, TopUpAndCreate } from '../../components/Assistant/TopUpAndCreate';

const mockBuy = jest.fn();
let mockForSale: { tokens: number; productId: string }[] = [];
let mockCredited: () => void = () => {};
let mockBalance = '520';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ View: 'View', Text: 'Text', Pressable: 'Pressable', Image: 'Image', ActivityIndicator: 'ActivityIndicator', I18nManager: { isRTL: false }, StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s } }));
jest.mock('lucide-react-native', () => ({ ChevronRight: 'ChevronRight', X: 'X' }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, values?: { amount?: string; price?: string }) => [key, values?.amount, values?.price].filter(Boolean).join(' ') }) }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ isLight: false }) }));
jest.mock('../../hooks/useAppTokens', () => ({ useAppTokens: () => ({ data: { balance: mockBalance }, refetch: jest.fn() }) }));
jest.mock('../../config/ai-models.constants', () => ({ indicativeDhb: (usd: number) => usd * 1000 }));
jest.mock('../../libs/token-store', () => ({ TOKEN_STORE_AVAILABLE: true }));
jest.mock('../../components/page/PageKit', () => ({ useKitColors: () => ({}) }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/Dpay/PeerEstimate', () => ({ __esModule: true, default: 'PeerEstimate' }));
jest.mock('../../components/Wallet/BuyTokensSheet', () => ({
  useTokenStorePurchase: (_open: boolean, credited: () => void) => {
    mockCredited = credited;
    return { forSale: mockForSale, prices: { data: { five: '£4.99' } }, loading: false, busy: null, message: '', buy: mockBuy };
  },
}));

const models = [
  { id: 'big', name: 'Big', description: '', baseCostUsd: 1.6 },
  { id: 'small', name: 'Small', description: '', baseCostUsd: 0.3 },
  { id: 'middle', name: 'Middle', description: '', baseCostUsd: 0.9 },
];
const props = { cost: 1_600, held: 520, icon: 'Video' as const, model: models[0], models, quantity: 1, busy: false,
  onSelectModel: jest.fn(), onPayGap: jest.fn(), onFunded: jest.fn(), onClose: jest.fn() };

beforeEach(() => {
  jest.clearAllMocks();
  mockForSale = [{ tokens: 5_000, productId: 'five' }];
  mockBalance = '520';
});

describe('running out of Tokens while creating', () => {
  it('offers the three smallest packs that cover it', () => {
    expect(packsFor(1_080)).toEqual([5_000, 10_000, 25_000]);
    expect(packsFor(60_000)).toEqual([100_000]);
    expect(packsFor(200_000)).toEqual([]);
  });

  it('buys the pack at the store price and starts the job once', () => {
    const screen = render(<TopUpAndCreate {...props} />);
    screen.getByText('topUp.short 1,080');
    fireEvent.press(screen.getByText('topUp.add 5,000 £4.99'));
    expect(mockBuy).toHaveBeenCalledWith(mockForSale[0]);
    act(() => { mockCredited(); mockCredited(); });
    expect(props.onFunded).toHaveBeenCalledTimes(1);
  });

  it('opens the ways to pay without a store pack, and starts when the Tokens arrive', () => {
    mockForSale = [];
    const screen = render(<TopUpAndCreate {...props} />);
    fireEvent.press(screen.getByText('topUp.add 5,000 $5'));
    expect(screen.UNSAFE_getByType('PeerEstimate' as never).props).toMatchObject({ atLeast: 5_000 });
    expect(props.onFunded).not.toHaveBeenCalled();
    mockBalance = '5520';
    screen.rerender(<TopUpAndCreate {...props} />);
    expect(props.onFunded).toHaveBeenCalledTimes(1);
  });

  it('lists only the models the balance covers', () => {
    const screen = render(<TopUpAndCreate {...props} />);
    fireEvent.press(screen.getByText('topUp.smaller 520'));
    expect(screen.queryByText('Middle')).toBeNull();
    fireEvent.press(screen.getByText('Small'));
    expect(props.onSelectModel).toHaveBeenCalledWith('small');
  });
});
