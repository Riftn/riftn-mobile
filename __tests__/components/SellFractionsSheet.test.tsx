import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import SellFractionsSheet from "../../components/Fractions/SellFractionsSheet";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  Platform: { OS: "android" },
  View: "View", Text: "Text", Pressable: "Pressable",
  TextInput: Object.assign(() => null, { State: { currentlyFocusedInput: () => "price" } }),
  StyleSheet: { create: (styles: unknown) => styles },
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { count: number }) => {
      if (key === "wholeSale.tab") return "Vender la publicación completa";
      if (key === "wholeSale.days") return options?.count + " días de duración";
      if (key === "fractions.listNFractions") return "Poner a la venta " + options?.count + " fracciones";
      return key;
    },
  }),
}));
jest.mock("../../components/ui/GlassModal", () => "GlassModal");
jest.mock("../../components/ui/DraggableSheet", () => ({ SheetScrollView: "SheetScrollView" }));
jest.mock("../../components/ui/Icon", () => () => null);
jest.mock("../../context/ThemeContext", () => ({ useOptionalIsLight: () => false }));
jest.mock("@react-native-community/slider", () => "Slider");
jest.mock("../../components/common/DhbCoin", () => ({ DhbCoin: () => null }));
jest.mock("../../components/common/PageContentSkeleton", () => () => null);
jest.mock("../../components/common/PersonName", () => ({}));
jest.mock("../../components/Fractions/SendFractionsSheet", () => () => null);
jest.mock("expo-image", () => ({}));
jest.mock("../../libs/cdnImage", () => ({}));
jest.mock("../../libs/toast", () => ({}));
jest.mock("../../hooks/useFractionCheckout", () => ({ useCreateListing: () => ({ isPending: false }) }));
jest.mock("../../hooks/useFractionPortfolio", () => ({ useFractionBalance: () => ({ data: 1000 }) }));
jest.mock("../../hooks/useFractionMarket", () => ({
  TOTAL_FRACTIONS: 1000, useFractionListings: () => ({ data: [] }), useFractionWallet: () => "fixture",
}));
jest.mock("../../hooks/useStores", () => ({ useTokenPrices: () => ({}) }));
jest.mock("../../hooks/useWholeSales", () => ({ useInvalidateWholeSales: () => jest.fn() }));
jest.mock("../../services/whole-sales.service", () => ({}));

const reveal = jest.fn();
let tree: ReactTestRenderer;
beforeEach(() => {
  act(() => {
    tree = create(
      <SellFractionsSheet target={{ tokenId: "7", chainId: 1, post: { title: "Una publicación de prueba" } }} onClose={jest.fn()} />,
      { createNodeMock: () => ({ scrollResponderScrollNativeHandleToKeyboard: reveal }) },
    );
  });
});
afterEach(() => act(() => tree.unmount()));

function parts() {
  const scroll = tree.root.findByProps({ keyboardShouldPersistTaps: "handled" });
  const footer = scroll.parent!.children[1];
  if (!footer || typeof footer === "string") throw new Error("Missing persistent action");
  expect(scroll.props.keyboardDismissMode).toBe("on-drag");
  expect(scroll.props.style).toMatchObject({ flexShrink: 1, minHeight: 0 });
  expect(footer.props.style.flexShrink).toBe(0);
  return { scroll, footer, action: footer.findByProps({ accessibilityRole: "button" }) };
}

it("keeps the quantity action outside the scroll area and clears the measured footer on keyboard resize", () => {
  const { scroll, footer } = parts();
  act(() => scroll.findByProps({ children: "fractions.all" }).parent!.props.onPress());
  expect(parts().action.props.accessibilityLabel).toBe("Poner a la venta 1000 fracciones");
  expect(parts().action.props.disabled).toBe(true);
  const frame = jest.spyOn(global, "requestAnimationFrame").mockImplementation(fn => { fn(0); return 1; });
  try {
    footer.props.onLayout({ nativeEvent: { layout: { height: 96 } } });
    scroll.props.onLayout({ nativeEvent: { layout: { width: 320, height: 130 } } });
    expect(reveal).toHaveBeenCalledWith("price", 108, true);
  } finally {
    frame.mockRestore();
  }
});

it("wraps whole-post and day labels and keeps the fixed-price and auction actions reachable", () => {
  const whole = parts().scroll.findByProps({ children: "Vender la publicación completa" });
  expect(whole.props.numberOfLines).toBeUndefined();
  act(() => whole.parent!.parent!.props.onPress());
  const { scroll, action } = parts();
  expect(action.props.accessibilityLabel).toBe("wholeSale.listWhole");
  const days = scroll.findByProps({ children: "3 días de duración" });
  expect(days.props.numberOfLines).toBeUndefined();
  expect(days.parent!.props.style[0].minHeight).toBeGreaterThanOrEqual(48);
  act(() => days.parent!.parent!.props.onPress());
  expect(days.parent!.parent!.props.accessibilityState.selected).toBe(true);
  act(() => scroll.findByProps({ accessibilityLabel: "wholeSale.startPriceOptional" }).props.onChangeText("2"));
  expect(parts().action.props.accessibilityLabel).toBe("wholeSale.startAuction");
});
