import React from "react";
import renderer, { act } from "react-test-renderer";

let mockOnline: (() => void) | undefined;
const mockOff = jest.fn();
jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ View: "View", Text: "Text" }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../components/ui/Icon", () => "Icon");
jest.mock("../../components/page/PageKit", () => ({ KitButton: "KitButton", PageEmpty: "PageEmpty" }));
jest.mock("../../libs/network-online", () => ({
  onBackOnline: (cb: () => void) => { mockOnline = cb; return mockOff; },
}));

import LoadErrorState from "../../components/ui/LoadErrorState";

describe("LoadErrorState", () => {
  beforeEach(() => { jest.useFakeTimers(); mockOff.mockClear(); });
  afterEach(() => jest.useRealTimers());

  it("asks again by itself once the phone is back online", () => {
    const retry = jest.fn();
    act(() => { renderer.create(<LoadErrorState compact onRetry={retry} />); });
    mockOnline?.();
    expect(retry).not.toHaveBeenCalled();
    jest.advanceTimersByTime(500);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("stays quiet when the list came back first", () => {
    const retry = jest.fn();
    let tree!: renderer.ReactTestRenderer;
    act(() => { tree = renderer.create(<LoadErrorState compact onRetry={retry} />); });
    mockOnline?.();
    act(() => tree.unmount());
    jest.advanceTimersByTime(500);
    expect(retry).not.toHaveBeenCalled();
    expect(mockOff).toHaveBeenCalled();
  });
});
