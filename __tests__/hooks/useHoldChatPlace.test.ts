import { act, renderHook } from "@testing-library/react-native";
import { useHoldChatPlace } from "../../hooks/useHoldChatPlace";

const at = (y: number) => ({ nativeEvent: { contentOffset: { x: 0, y } } }) as any;

describe("useHoldChatPlace", () => {
  it("holds the reader's place only while they are scrolled back", () => {
    const { result } = renderHook(() => useHoldChatPlace());
    expect(result.current.maintainVisibleContentPosition).toBeUndefined();
    act(() => result.current.onScroll(at(300)));
    expect(result.current.maintainVisibleContentPosition).toEqual({ minIndexForVisible: 0 });
    act(() => result.current.onScroll(at(0)));
    expect(result.current.maintainVisibleContentPosition).toBeUndefined();
  });

  it("keeps one scroll handler, so the list is not handed a new one per event", () => {
    const { result } = renderHook(() => useHoldChatPlace());
    const first = result.current.onScroll;
    act(() => result.current.onScroll(at(300)));
    expect(result.current.onScroll).toBe(first);
  });
});
