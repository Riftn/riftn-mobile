import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text } from "react-native";
import { tokenSheet } from "../../components/common/StorefrontGate";

jest.mock("dehub-jsx/jsx-runtime", () => require("react/jsx-runtime"));
jest.mock("react-native", () => ({
  Text: "Text", View: "View", Pressable: "Pressable",
  StyleSheet: { create: (styles: unknown) => styles },
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../components/ui/GlassModal", () => "Modal");
jest.mock("../../components/ScreenHeader", () => "Header");
jest.mock("../../components/common/WebPurchaseLink", () => "Link");
jest.mock("../../config/storefront", () => ({
  DIGITAL_PURCHASES_ENABLED: false, TOKEN_SPENDING_ENABLED: true,
  useWebPurchaseLinkAllowed: () => false,
}));
const mockConfig = jest.fn();
jest.mock("../../hooks/useAppTokens", () => ({ useAppTokensConfig: () => mockConfig() }));

const Tip = tokenSheet(
  (_props: { visible: boolean }) => <Text>Send tip</Text>,
  ({ visible }) => ({ visible, onClose: jest.fn(), path: "/app" }),
);

it("waits for Token configuration, retries a failed lookup and respects a disabled storefront", () => {
  let tree!: ReactTestRenderer;
  mockConfig.mockReturnValue({ isFetching: true });
  act(() => { tree = create(<Tip visible />); });
  expect(tree.toJSON()).toBeNull();

  const refetch = jest.fn();
  mockConfig.mockReturnValue({ isFetching: false, isError: true, refetch });
  act(() => tree.update(<Tip visible />));
  act(() => { tree.root.findByProps({ accessibilityRole: "button" }).props.onPress(); });
  expect(refetch).toHaveBeenCalledTimes(1);

  mockConfig.mockReturnValue({ data: { enabled: true } });
  act(() => tree.update(<Tip visible />));
  expect(tree.root.findByType(Text).props.children).toBe("Send tip");

  mockConfig.mockReturnValue({ data: { enabled: false } });
  act(() => tree.update(<Tip visible />));
  expect(tree.root.findByType(Text).props.children).toBe("storefront.unavailable");
  act(() => tree.unmount());
});
