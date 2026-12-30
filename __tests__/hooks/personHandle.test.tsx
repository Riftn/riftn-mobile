import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { lookupPerson } from "../../libs/person-lookup";
import { usePersonHandle } from "../../hooks/usePersonName";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("../../libs/person-lookup", () => ({ lookupPerson: jest.fn() }));

const ADDRESS = "0x1234567890abcdef1234567890abcdef12345678";
const lookup = lookupPerson as jest.Mock;

function handle(answer: unknown, known?: { username?: string }) {
  lookup.mockReset().mockResolvedValue(answer);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return renderHook(() => usePersonHandle(ADDRESS, known), {
    wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
}

describe("a person's handle for a bare address", () => {
  it("waits blank, then shows the username", async () => {
    const { result } = handle({ username: "ada" });
    expect(result.current).toBe("");
    await waitFor(() => expect(result.current).toBe("@ada"));
  });

  it("shows the name of an account without a username", async () => {
    const { result } = handle({ displayName: "Ada" });
    await waitFor(() => expect(result.current).toBe("Ada"));
  });

  it("never leaves the row blank when nobody is found", async () => {
    const { result } = handle(null);
    await waitFor(() => expect(result.current).toBe("0x1234…5678"));
  });

  it("asks nobody when the handle is already known", async () => {
    const { result } = handle(null, { username: "ada" });
    await act(async () => {});
    expect(result.current).toBe("@ada");
    expect(lookup).not.toHaveBeenCalled();
  });
});
