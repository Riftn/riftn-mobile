import { act, renderHook } from "@testing-library/react-native";

const BASE = 8453;
const BNB = 56;
type Wallet = { chainId?: number; providerStatus: string; isSwitchingChain: boolean };
let mockWallet: Wallet;
const mockSwitch = jest.fn();
const mockToast = jest.fn();

jest.mock("react-i18next", () => ({ useTranslation: () => mockTranslation }));
const mockTranslation = { t: (_key: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? _key };
jest.mock("@react-navigation/native", () => ({ useFocusEffect: (effect: () => void) => jest.requireActual("react").useEffect(effect, [effect]) }));
jest.mock("../../context/AuthContext", () => ({
  useAuthActions: () => ({ switchChain: mockSwitch }),
  useProvider: () => mockWallet,
}));
jest.mock("../../config/solana.constants", () => ({ isSolanaChain: (id: number) => id === 101 }));
jest.mock("../../services/solana.service", () => ({ getSolanaAddress: async () => "So1", getSolanaMintStatus: async () => ({ mintingEnabled: true }) }));
jest.mock("../../libs/toast", () => ({ toastError: (...args: unknown[]) => mockToast(...args) }));

import { usePostingChain } from "../../hooks/usePostingChain";

const settle = () => act(async () => { await Promise.resolve(); });

beforeEach(() => {
  mockSwitch.mockReset().mockResolvedValue(undefined);
  mockToast.mockReset();
  mockWallet = { chainId: undefined, providerStatus: "initializing", isSwitchingChain: false };
});

it("waits for a wallet that is still starting instead of switching it", async () => {
  const hook = renderHook(() => usePostingChain(BASE, true));
  await settle();
  expect(mockSwitch).not.toHaveBeenCalled();
  expect(hook.result.current.ready).toBe(false);

  mockWallet = { chainId: BASE, providerStatus: "ready", isSwitchingChain: false };
  hook.rerender({});
  await settle();
  expect(mockSwitch).not.toHaveBeenCalled();
  expect(hook.result.current.ready).toBe(true);
});

it("switches quietly, once, when the wallet is really on another chain", async () => {
  mockWallet = { chainId: BNB, providerStatus: "ready", isSwitchingChain: false };
  let land = () => {};
  mockSwitch.mockReturnValue(new Promise<void>((resolve) => { land = resolve; }));
  const hook = renderHook(() => usePostingChain(BASE, true));
  await settle();
  expect(mockSwitch).toHaveBeenCalledWith(BASE, { quiet: true });

  // On its way a switch looks like a wallet that is starting.
  mockWallet = { chainId: undefined, providerStatus: "initializing", isSwitchingChain: true };
  hook.rerender({});
  await settle();
  expect(hook.result.current.ready).toBe(false);

  mockWallet = { chainId: BASE, providerStatus: "ready", isSwitchingChain: false };
  land();
  hook.rerender({});
  await settle();
  expect(hook.result.current.ready).toBe(true);
  expect(mockSwitch).toHaveBeenCalledTimes(1);
});

it("says so once when the switch fails, and does not try again by itself", async () => {
  mockWallet = { chainId: BNB, providerStatus: "ready", isSwitchingChain: false };
  mockSwitch.mockRejectedValue(new Error("no"));
  const hook = renderHook(() => usePostingChain(BASE, true));
  await settle();
  hook.rerender({});
  await settle();
  expect(mockSwitch).toHaveBeenCalledTimes(1);
  expect(mockToast).toHaveBeenCalledTimes(1);
  expect(hook.result.current.ready).toBe(false);
});

it("leaves the wallet alone for a post that needs none", async () => {
  mockWallet = { chainId: BNB, providerStatus: "ready", isSwitchingChain: false };
  const hook = renderHook(() => usePostingChain(BASE, false));
  await settle();
  expect(mockSwitch).not.toHaveBeenCalled();
  expect(hook.result.current.ready).toBe(true);
});
