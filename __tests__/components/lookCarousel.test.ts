jest.mock("react-native", () => ({ ScrollView: "ScrollView", View: "View", useWindowDimensions: () => ({ width: 360, height: 780 }) }));
jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({ skin: null }) }));
jest.mock("../../hooks/useFeedScrollLifecycle", () => ({ usePanelScrollEvents: () => ({}) }));

import { cardsInView, startOffset } from "../../components/Settings/LookCarousel";

// 360 wide phone: cards 197 wide, 12 apart, 16 at each end.
const CARD = 197;
const STEP = CARD + 12;

describe("the row of look cards", () => {
  it("opens on the picked card", () => {
    expect(startOffset(0, 5, STEP, CARD, 360)).toBe(0);
    expect(startOffset(2, 5, STEP, CARD, 360)).toBe(STEP * 2);
  });

  it("never opens past the end of the row", () => {
    const end = 4 * STEP + CARD + 32 - 360;
    expect(startOffset(4, 5, STEP, CARD, 360)).toBe(end);
  });

  it("does not scroll a row that fits", () => {
    expect(startOffset(1, 2, STEP, CARD, 800)).toBe(0);
  });

  it("draws the cards that show from the first frame", () => {
    expect(cardsInView(0, 360, CARD, STEP, 5)).toEqual([0, 1]);
    expect(cardsInView(STEP * 2, 360, CARD, STEP, 5)).toEqual([2, 3]);
  });
});
