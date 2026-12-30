import { act, renderHook } from "@testing-library/react-native";
import { useReachedRows } from "../../hooks/useReachedRows";

const rows = Array.from({ length: 200 }, (_, i) => i);

describe("useReachedRows", () => {
  it("starts with a screenful and adds more near the end", () => {
    const { result } = renderHook(() => useReachedRows(rows));
    expect(result.current.shown).toHaveLength(24);
    act(() => { result.current.onNearEnd!(); result.current.onNearEnd!(); });
    expect(result.current.shown).toHaveLength(84);
    act(() => result.current.onNearEnd!());
    act(() => result.current.onNearEnd!());
    expect(result.current.shown).toBe(rows);
    expect(result.current.onNearEnd).toBeUndefined();
  });

  it("keeps the picked one, however far down it is", () => {
    const { result } = renderHook(() => useReachedRows(rows, { atLeast: 150 }));
    expect(result.current.shown).toHaveLength(150);
  });

  it("leaves a short row alone", () => {
    const few = rows.slice(0, 5);
    const { result } = renderHook(() => useReachedRows(few));
    expect(result.current.shown).toBe(few);
    expect(result.current.onNearEnd).toBeUndefined();
  });
});
