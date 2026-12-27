import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import ProfileContentToolbar from "../../components/Profile/ProfileContentToolbar";
import { useProfileContentFilters } from "../../components/Profile/useProfileContentFilters";
import ImagesRoute from "../../components/Profile/ImagesRoute";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  View: "View", ActivityIndicator: "Spinner", Pressable: "Pressable", Text: "Text", TextInput: "TextInput",
  Platform: { OS: "ios" }, StyleSheet: { create: (s: unknown) => s },
}));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../hooks/useDraftState", () => ({
  useDraftState: (_key: string, value: string) => require("react").useState(value),
}));
jest.mock("../../services/nft.service", () => ({ getCategoriesCached: async () => [] }));
jest.mock("../../components/Profile/ProfileTabNote", () => ({ ProfileTabError: "TabError" }));
jest.mock("../../components/Profile/ProfileImageGrid", () => ({ ListHeaderComponent, images }: any) => (
  <>{ListHeaderComponent}{images.map((row: any) => row.description)}</>
));
jest.mock("../../components/Profile/ProfileEmptyState", () => "Empty");
jest.mock("../../components/ui/Icon", () => "Icon");
jest.mock("../../components/ui/GlassModal", () => () => null);
jest.mock("../../components/page/tileGlass", () => ({ SceneGlass: () => null, useTilePane: () => undefined }));
jest.mock("../../components/ui/glow", () => ({ glowLine: () => ({}) }));
jest.mock("../../theme/inputs", () => ({}));
jest.mock("../../theme/minimal", () => ({}));
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({}) }));
jest.mock("../../context/AuthContext", () => ({ useUser: () => ({ walletAddress: "reader" }) }));
jest.mock("../../libs/profileViewMode", () => ({ useProfileViewMode: () => "grid", useSetProfileViewMode: () => jest.fn() }));
jest.mock("../../libs/deleted-posts-store", () => ({ isPostDeletedSync: () => false, useDeletedPostsVersion: () => 0 }));
jest.mock("../../config/storefront", () => ({ DIGITAL_PURCHASES_ENABLED: true }));
jest.mock("@react-navigation/native", () => ({ NavigationContext: require("react").createContext(undefined), useNavigation: () => ({}) }));
const mockGet = jest.fn();
jest.mock("../../libs", () => ({ apiClient: { get: (url: string) => mockGet(url) } }));
jest.mock("../../hooks/useAppPrefs", () => ({ getAppPrefs: () => ({}) }));

function Profile() {
  const { toolbar, contentQuery } = useProfileContentFilters("images", "creator");
  return <ImagesRoute address="creator" {...contentQuery} listHeader={<ProfileContentToolbar {...toolbar} showViewToggle />} />;
}

it("opens scoped search and keeps only the creator's Christmas original", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  mockGet.mockImplementation(async (url: string) => ({
    result: url.includes("search=Christmas") ? [
      { tokenId: 1, minter: "CREATOR", description: "Christmas original", isReposted: true },
      { tokenId: 2, minter: "other", description: "Christmas other" },
      { tokenId: 3, minter: "creator", isRepost: true, description: "Christmas repost" },
    ] : [],
    pagination: { hasMore: false },
  }));
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<QueryClientProvider client={client}><Profile /></QueryClientProvider>); });
  const button = tree.root.findByProps({ accessibilityLabel: "profile.searchThisChannel" });
  act(() => button.props.onPress());
  const field = tree.root.findByProps({ placeholder: "profile.searchThisChannel" });
  act(() => field.props.onChangeText("Christmas"));
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 400)); });
  for (let i = 0; i < 50 && !JSON.stringify(tree.toJSON()).includes("Christmas original"); i++) {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
  }
  const url = new URL(mockGet.mock.calls.at(-1)[0], "https://example.test");
  expect(url.pathname).toBe("/feed");
  expect(url.searchParams.get("minter")).toBe("creator");
  expect(url.searchParams.get("search")).toBe("Christmas");
  const rendered = JSON.stringify(tree.toJSON());
  expect(rendered).toContain("Christmas original");
  expect(rendered).not.toContain("Christmas other");
  expect(rendered).not.toContain("Christmas repost");
  act(() => tree.unmount());
  client.clear();
});
