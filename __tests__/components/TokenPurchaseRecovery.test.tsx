import React from "react";
import { render, waitFor } from "@testing-library/react-native";
import { TokenPurchaseRecovery, TOKEN_PACKS_QUERY } from "../../components/Wallet/TokenPurchaseRecovery";

jest.mock("react-native-css-interop", () => ({ createInteropElement: require("react").createElement }));
let mockSignedIn = false;
const mockOff = jest.fn();
const mockFetch = jest.fn().mockResolvedValue([]);
const mockInvalidate = jest.fn();
const mockSettle = jest.fn().mockResolvedValue(1);
const mockStoreLoaded = jest.fn();
const mockClient = { fetchQuery: mockFetch, invalidateQueries: mockInvalidate };

jest.mock("../../context/AuthContext", () => ({ useAuthState: () => ({ isSignedIn: mockSignedIn }) }));
jest.mock("@tanstack/react-query", () => ({ useQueryClient: () => mockClient }));
jest.mock("../../hooks/useAppTokens", () => ({ APP_TOKENS_QUERY_KEY: "app-tokens-me" }));
jest.mock("../../libs/token-store", () => {
  mockStoreLoaded();
  return {
    TOKEN_STORE_AVAILABLE: true, getTokenPacks: jest.fn(), onStoreTokenPurchase: () => mockOff,
    settleUnfinishedTokenPurchases: mockSettle,
  };
});

it("keeps the store off guest startup and recovers purchases after login", async () => {
  const screen = render(React.createElement(TokenPurchaseRecovery));
  expect(mockStoreLoaded).not.toHaveBeenCalled();
  expect(mockFetch).not.toHaveBeenCalled();
  mockSignedIn = true;
  screen.rerender(React.createElement(TokenPurchaseRecovery));
  await waitFor(() => expect(mockInvalidate).toHaveBeenCalledWith({ queryKey: ["app-tokens-me"] }));
  expect(mockFetch).toHaveBeenCalledWith(expect.objectContaining({ queryKey: [TOKEN_PACKS_QUERY] }));
  expect(mockSettle).toHaveBeenCalledWith([]);
  screen.unmount();
  expect(mockOff).toHaveBeenCalledTimes(1);
});
