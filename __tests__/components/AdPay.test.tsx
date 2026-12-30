import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { AdPay } from "../../components/ads/AdPay";
import BuyTokensSheet from "../../components/Wallet/BuyTokensSheet";
import PeerEstimate from "../../components/Dpay/PeerEstimate";
import { KitButton } from "../../components/page/PageKit";

let mockAndroid = true;
const mockRefetch = jest.fn();
const mockSend = jest.fn();
jest.mock("dehub-jsx/jsx-runtime", () => require("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", Text: "Text", TouchableOpacity: "TouchableOpacity" }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
  useMutation: () => ({ mutate: mockSend, isPending: false }),
}));
jest.mock("../../config/storefront", () => ({ get DIGITAL_PURCHASES_ENABLED() { return mockAndroid; } }));
jest.mock("../../hooks/useAppTokens", () => ({
  useAppTokensConfig: () => ({ data: { enabled: true, adsTopup: true } }),
  useAppTokensEnabled: () => true,
  useAppTokens: () => ({ data: { balance: "8000" }, refetch: mockRefetch }),
}));
jest.mock("../../context/AuthContext", () => ({ useUser: () => ({ walletAddress: "Buyer" }) }));
jest.mock("../../context/ThemeContext", () => ({ useThemeRootStyle: () => ({}) }));
jest.mock("../../libs/adsPrefs", () => ({ useAdPayWith: () => ["usd", jest.fn()] }));
jest.mock("../../libs/toast", () => ({ toastSuccess: jest.fn(), toastError: jest.fn() }));
jest.mock("../../services/app-tokens.service", () => ({ newAppTokenKey: () => "ad-store-payment" }));
jest.mock("../../components/ads/AdsParts", () => ({ AdChoice: () => null, adStyles: {} }));
jest.mock("../../components/ads/ChainTopUp", () => ({ ChainTopUp: () => null }));
jest.mock("../../components/common/PageContentSkeleton", () => () => null);
jest.mock("../../components/common/TokenAmount", () => ({ TokenAmount: () => null }));
jest.mock("../../components/page/PageKit", () => ({ KitButton: () => null }));
jest.mock("../../components/ui/GlassModal", () => ({ children }: { children: unknown }) => children);
jest.mock("../../components/Dpay/DpayTopUpForm", () => () => null);
jest.mock("../../components/Dpay/NearIntentBuy", () => () => null);
jest.mock("../../components/TokenLaunch/TokenLaunchNotify", () => () => null);
jest.mock("../../components/Wallet/BuyTokensDial", () => ({ BuyTokensHeader: () => null }));
jest.mock("../../components/Wallet/BuyTokensSheet", () => () => null);
jest.mock("../../components/Dpay/PeerEstimate", () => () => null);

let view: ReactTestRenderer;
function openBuy(android: boolean) {
  mockAndroid = android;
  act(() => { view = create(<AdPay need={25} onPaid={jest.fn()} />); });
  act(() => { view.root.findByType(KitButton).props.onPress(); });
  if (android) {
    expect(view.root.findAllByType(BuyTokensSheet)).toHaveLength(0);
    return view.root.findByType(PeerEstimate).props;
  }
  expect(view.root.findAllByType(PeerEstimate)).toHaveLength(0);
  return view.root.findByType(BuyTokensSheet).props;
}

afterEach(() => {
  act(() => view?.unmount());
  jest.clearAllMocks();
});

it.each([true, false])("uses the wallet's Buy checkout and spends once after delivery (Android %s)", async android => {
  const buy = openBuy(android);
  expect(buy.atLeast).toBe(17000);
  if (android) expect(buy.appTokens).toBe(true);
  else expect(buy.open).toBe(true);
  expect(mockSend).not.toHaveBeenCalled();
  mockRefetch.mockResolvedValue({ isSuccess: true, data: { balance: "33000" } });
  await act(async () => { buy.onCredited(); buy.onCredited(); });
  expect(mockRefetch).toHaveBeenCalledTimes(1);
  expect(mockSend).toHaveBeenCalledTimes(1);
  expect(mockSend).toHaveBeenCalledWith({ wallet: "buyer", usd: 25, key: "ad-store-payment" });
});

it("ignores a store callback after cancelling", async () => {
  const buy = openBuy(false);
  act(() => { buy.onClose(); });
  await act(async () => { buy.onCredited(); });
  expect(mockRefetch).not.toHaveBeenCalled();
  expect(mockSend).not.toHaveBeenCalled();
});

it("does not spend a cached balance after a refresh error", async () => {
  const buy = openBuy(true);
  mockRefetch.mockResolvedValue({ isSuccess: false, data: { balance: "33000" } });
  await act(async () => { buy.onCredited(); });
  expect(mockSend).not.toHaveBeenCalled();
});
