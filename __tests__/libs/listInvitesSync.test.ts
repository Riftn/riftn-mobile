import { createElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react-native";
import { useListInvites } from "../../hooks/useListInvites";
import { getListInvites, listChangesDone } from "../../services/list-invites.service";

jest.mock("react-native-css-interop", () => ({ createInteropElement: jest.requireActual("react").createElement }));
jest.mock("../../services/list-invites.service", () => ({ getListInvites: jest.fn(), listChangesDone: jest.fn(async () => undefined) }));
jest.mock("../../libs/toast", () => ({ toastSuccess: jest.fn() }));

const yes = { id: "1", listId: "a", address: "0x3", joined: true, at: Date.now() };
const lists = [{ id: "a", name: "a", members: ["0x1"] }];

describe("opening your lists", () => {
  const open = (synced: boolean) => {
    const save = jest.fn(async (edit: (groups: typeof lists) => typeof lists) => { saved = edit(lists); });
    let saved: typeof lists | undefined;
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } });
    renderHook(() => useListInvites("0xme", synced, save), {
      wrapper: ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children),
    });
    return { save, saved: () => saved };
  };
  beforeEach(() => {
    jest.clearAllMocks();
    (getListInvites as jest.Mock).mockReset().mockResolvedValueOnce({ links: [], changes: [yes] }).mockResolvedValue({ links: [], changes: [] });
  });

  it("saves who joined, then reports it", async () => {
    const { saved } = open(true);
    await waitFor(() => expect(listChangesDone).toHaveBeenCalledWith([yes]));
    expect(saved()?.[0].members).toEqual(["0x1", "0x3"]);
  });

  it("touches nothing before the account's own lists were read", async () => {
    const { save } = open(false);
    await waitFor(() => expect(getListInvites).toHaveBeenCalled());
    expect(save).not.toHaveBeenCalled();
  });
});
