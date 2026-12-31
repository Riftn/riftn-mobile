import React from "react";
import CommunityCard from "../../components/Communities/CommunityCard";
import type { Community } from "../../types/community";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("../../components/page/tileGlass", () => ({ SceneGlass: () => null, useTileGlass: () => ({ frost: null }), useTilePane: () => undefined }));
jest.mock("../../components/Premium/PremiumMark", () => ({ PremiumMark: () => null }));
jest.mock("../../components/covers/EntityCover", () => ({ __esModule: true, default: "EntityCover" }));
jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({
  TouchableOpacity: "TouchableOpacity", useWindowDimensions: () => ({ width: 390 }),
  View: "View", Text: "Text", Image: "Image",
  Pressable: ({ children }: any) => typeof children === "function" ? children({ pressed: false }) : children,
  Platform: { OS: "ios", select: (options: any) => options.ios },
  StyleSheet: { create: (s: unknown) => s, absoluteFill: {} },
}));
jest.mock("expo-image", () => ({ Image: "Image" }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../libs/cdnImage", () => ({ storageImageSource: (url: string) => url }));
jest.mock("../../libs/numbers.util", () => ({ formatCompactNumber: String }));
jest.mock("../../components/Communities/CommunityDescription", () => "Description");
jest.mock("../../context/ThemeContext", () => ({ useAppTheme: () => ({ theme: "immersive", isLight: true }) }));
jest.mock("../../components/common/Avatar", () => "Avatar");
jest.mock("../../components/common/NewMemberChip", () => "NewMemberChip");
jest.mock("../../components/common/BadgeArtwork", () => "BadgeArtwork");
jest.mock("../../components/ui/ChromeSurface", () => "ChromeSurface");
jest.mock("../../components/ui/Icon", () => "Icon");
jest.mock("../../libs/misc", () => ({}));
jest.mock("../../libs/badgeShowcase", () => ({}));
jest.mock("../../navigation/linking.config", () => ({ ShareLinks: {} }));

it("keeps a community banner and lock inside a dark media surface, drawn or uploaded", () => {
  const card = (banner_url?: string) => <CommunityCard onPress={() => {}} community={{
    name: "Group", member_count: 7, is_private: true, banner_url, created_at: "2025-01-01",
  } as Community} />;
  let tree!: ReactTestRenderer;
  act(() => { tree = create(card("/cover.jpg")); });
  const button = () => tree.root.findByType("TouchableOpacity" as any);
  expect(button().props.className).toBe("dark-surface");
  const icons = tree.root.findAllByType("Icon" as any).map(node => node.props);
  expect(icons).toEqual(expect.arrayContaining(["Lock"].map(name => expect.objectContaining({ name, color: "#fff" }))));
  expect(tree.root.findAllByType("View" as any).some(node =>
    Array.isArray(node.props.style) && node.props.style[1]?.backgroundColor === "rgba(0,0,0,0.65)"
  )).toBe(true);
  act(() => tree.update(card()));
  expect(button().props.className).toBe("dark-surface");
  expect(tree.root.findAllByType("EntityCover" as any)).toHaveLength(1);
  act(() => tree.unmount());
});
