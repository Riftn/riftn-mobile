import { act, renderHook, waitFor } from "@testing-library/react-native";

let mockUser: any;
const mockListeners = new Set<() => void>();
const mockPatch = jest.fn(async (update: any) => {
  mockUser = { ...mockUser, ...(typeof update === "function" ? update(mockUser) : update) };
  mockListeners.forEach((l) => l());
  return mockUser;
});
const mockSave = jest.fn();
const mockToast = jest.fn();

jest.mock("react-native", () => ({ Keyboard: { dismiss: jest.fn() } }));
jest.mock("../../context/AuthContext", () => ({
  useUser: () => {
    const [, tick] = require("react").useReducer((n: number) => n + 1, 0);
    require("react").useEffect(() => { mockListeners.add(tick); return () => { mockListeners.delete(tick); }; }, []);
    return mockUser;
  },
  useAuthActions: () => ({ patchUser: (u: any) => mockPatch(u) }),
}));
jest.mock("../../services/dm/dm.api", () => ({ updateDmUserStatus: (...a: any[]) => mockSave(...a) }));
jest.mock("../../libs/toast", () => ({ toastError: (...a: any[]) => mockToast(...a), toastInfo: jest.fn() }));
jest.mock("react-i18next", () => { const t = (k: string) => k; return { useTranslation: () => ({ t }) }; });
jest.mock("../../hooks/useSurfaceDraft", () => ({
  useSurfaceDraft: (_: string, initial: string) => {
    const React = require("react");
    const [value, set] = React.useState(initial);
    const setter = React.useMemo(() => Object.assign((v: string) => set(v), { initialize: (v: string) => set(v) }), []);
    return [value, setter];
  },
}));

import { readDmRules, useDmPreferences } from "../../hooks/useDmPreferences";

beforeEach(() => {
  mockUser = { walletAddress: "0xAB", dmSettings: { disables: [], perMessageFee: 5 } };
  mockSave.mockReset();
  mockPatch.mockClear();
  mockToast.mockClear();
});

it("reads an account without a rule as everything on", () => {
  expect(readDmRules({})).toEqual({ dmsEnabled: true, allowNew: true, fee: 0 });
  expect(readDmRules({ dmSettings: { disables: ["NEW_DM"] } })).toEqual({ dmsEnabled: true, allowNew: false, fee: 0 });
  expect(readDmRules({ dmSettings: { disables: ["ALL"] } })).toEqual({ dmsEnabled: false, allowNew: false, fee: 0 });
});

it("moves with the tap and sends a tap made while saving after it", async () => {
  const done: Array<() => void> = [];
  mockSave.mockImplementation(() => new Promise<void>((resolve) => done.push(resolve)));
  const { result } = renderHook(() => useDmPreferences("t"));
  act(() => result.current.setDmsEnabled(false));
  expect(result.current.dmsEnabled).toBe(false);
  act(() => result.current.setDmsEnabled(true));
  expect(result.current.dmsEnabled).toBe(true);
  expect(mockSave).toHaveBeenCalledTimes(1);
  await act(async () => done[0]());
  await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(2));
  expect(result.current.dmsEnabled).toBe(true);
  await act(async () => done[1]());
  expect(mockSave.mock.calls[1]).toEqual(["0xab", "ACTIVE_ALL", "enable", 5]);
  expect(result.current.dmsEnabled).toBe(true);
});

it("goes back to what the account holds when a save fails", async () => {
  mockSave.mockRejectedValue(new Error("no"));
  const { result } = renderHook(() => useDmPreferences("t"));
  await act(async () => result.current.setAllowNew(false));
  expect(result.current.allowNew).toBe(true);
  expect(mockToast).toHaveBeenCalled();
});

it("saves a price once, and never sends an unsaved one along with a switch", async () => {
  mockSave.mockResolvedValue({});
  const { result } = renderHook(() => useDmPreferences("t"));
  expect(result.current.canSaveFee).toBe(false);
  act(() => result.current.onChangeFee("7x"));
  expect(result.current.fee).toBe("7");
  await act(async () => result.current.setAllowNew(false));
  expect(mockSave).toHaveBeenLastCalledWith("0xab", "NEW_DM", "disable", 5);
  await act(async () => { void result.current.saveFee(); void result.current.saveFee(); });
  expect(mockSave).toHaveBeenLastCalledWith("0xab", "NEW_DM", "disable", 7);
  expect(mockSave).toHaveBeenCalledTimes(2);
  expect(result.current.canSaveFee).toBe(false);
});
