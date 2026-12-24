import React from "react";
import { act, create } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRequestTips } from "../../hooks/useRequestTips";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
const mockRead = jest.fn();
let mockTokensOn = true;
jest.mock("../../services/app-tokens.service", () => ({ getRequestTips: (...args: unknown[]) => mockRead(...args) }));
jest.mock("../../hooks/useAppTokens", () => ({ useAppTokensEnabled: () => mockTokensOn }));
jest.mock("../../hooks/useRiftTipCredits", () => ({ RIFT_TIP_PURCHASES_AVAILABLE: false }));
jest.mock("../../context/AuthContext", () => ({
  useAuthState: () => ({ isSignedIn: true }),
  useUser: () => ({ walletAddress: "0xABC" }),
}));

const seen: Record<string, ReturnType<typeof useRequestTips>> = {};
function Row({ id }: { id: string }) {
  seen[id] = useRequestTips(id);
  return null;
}
async function show(ids: string[]) {
  const client = new QueryClient();
  let tree: ReturnType<typeof create>;
  await act(async () => {
    tree = create(<QueryClientProvider client={client}>{ids.map((id) => <Row key={id} id={id} />)}</QueryClientProvider>);
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
  return () => { act(() => tree.unmount()); client.clear(); };
}

describe("tips on Build requests", () => {
  beforeEach(() => {
    mockTokensOn = true;
    mockRead.mockReset();
    mockRead.mockResolvedValue({ needed: 50, requests: { a: { open: true, total: 100, mine: false }, b: { open: false, total: 0, mine: false, shipped: 41 } } });
  });

  it("reads a page of requests in one go and moves the figure on a tip", async () => {
    const done = await show(["a", "b", "c"]);
    expect(mockRead).toHaveBeenCalledTimes(1);
    expect(mockRead).toHaveBeenCalledWith(["a", "b", "c"], true);
    expect(seen.a.tips).toMatchObject({ open: true, total: 100 });
    expect(seen.b.tips).toMatchObject({ open: false, shipped: 41, needed: 50 });
    expect(seen.c.tips).toBeNull();
    await act(async () => { seen.a.addTip(25); await new Promise((r) => setTimeout(r, 20)); });
    expect(seen.a.tips).toMatchObject({ total: 125, mine: true });
    done();
  });

  it("shows no tips while Tokens are off", async () => {
    mockTokensOn = false;
    const done = await show(["a"]);
    expect(mockRead).not.toHaveBeenCalled();
    expect(seen.a.tips).toBeNull();
    done();
  });
});
