import React from "react";
import { act, create } from "react-test-renderer";
import { Freeze } from "react-freeze";

const mockWallet = { current: "0xaaa" };
const mockReads: string[] = [];
let mockServer: Record<string, unknown> = {};

jest.mock("nativewind/jsx-runtime", () => require("react/jsx-runtime"));
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"));
jest.mock("../../context/AuthContext", () => ({ useUser: () => ({ walletAddress: mockWallet.current }) }));
jest.mock("../../libs/supabase-wallet-client", () => ({
  withWalletHeader: (_query: unknown, wallet: string) => {
    mockReads.push(wallet);
    return Promise.resolve({ data: { preferences: mockServer }, error: null });
  },
}));
jest.mock("../../services/supabase", () => {
  const chain: Record<string, unknown> = {};
  chain.select = () => chain; chain.eq = () => chain; chain.maybeSingle = () => null;
  return { supabase: { from: () => chain } };
});
jest.mock("../../libs/feed-interests", () => ({ saveAccountPrefs: jest.fn(async () => {}) }));

const { useNavOrderServerSync } = require("../../hooks/useNavOrderServerSync");
const { getAppPrefs, setAppPref, useAppPrefs } = require("../../hooks/useAppPrefs");
const { getMenuFavorites } = require("../../libs/menuFavorites");
const { getNavOrder } = require("../../libs/navOrder");

function Home() { useNavOrderServerSync(); return null; }
const seen: string[] = [];
function Reader() { seen.push(useAppPrefs().menuLayout); return null; }
const page = (frozen: boolean) => <><Reader /><Freeze freeze={frozen}><Home /></Freeze></>;
const settle = () => act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); });

test("coming back to Home neither reads the menu again nor redraws the app", async () => {
  mockServer = { menuLayout: "folders", menuFavorites: ["nav.profile"], barOrder: ["nav.home"] };
  let tree: ReturnType<typeof create>;
  await act(async () => { tree = create(page(false)); });
  await settle();
  expect(getAppPrefs().menuLayout).toBe("folders");
  const drawn = seen.length;
  const favorites = getMenuFavorites();
  for (let i = 0; i < 3; i++) {
    await act(async () => tree.update(page(true)));
    await act(async () => tree.update(page(false)));
    await settle();
  }
  expect(mockReads).toEqual(["0xaaa"]);
  expect(getMenuFavorites()).toBe(favorites);
  // One redraw per update of the test's own tree, none from the settings.
  expect(seen.length - drawn).toBe(6);

  // Another profile still starts from its own menu, never from this one.
  mockServer = {};
  mockWallet.current = "0xbbb";
  await act(async () => tree.update(page(false)));
  await settle();
  expect(mockReads).toEqual(["0xaaa", "0xbbb"]);
  expect(getAppPrefs().menuLayout).not.toBe("folders");
  expect(getMenuFavorites()).toEqual([]);
  expect(getNavOrder("bar")).toEqual([]);
});

test("a Home built again keeps the menu that is on", async () => {
  mockServer = { menuLayout: "folders" };
  mockWallet.current = "0xccc";
  let tree: ReturnType<typeof create>;
  await act(async () => { tree = create(page(false)); });
  await settle();
  expect(getAppPrefs().menuLayout).toBe("folders");
  seen.length = 0;
  await act(async () => tree.unmount());
  await act(async () => { create(page(false)); });
  await settle();
  expect(new Set(seen)).toEqual(new Set(["folders"]));
});

test("picking the choice that is already on tells nobody", async () => {
  await act(async () => { create(<Reader />); });
  const drawn = seen.length;
  act(() => setAppPref("menuLayout", getAppPrefs().menuLayout));
  expect(seen.length).toBe(drawn);
});
