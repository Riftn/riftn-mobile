import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import ItemMenuHost from "../../components/common/ItemMenuHost";
import { holdPage, holdPerson } from "../../libs/item-menu";

const mockNavigate = jest.fn();
const mockCopy = jest.fn();
const mockFollow = jest.fn(async (_me: string, _address: string) => ({ status: "following" }));
const mockUnfollow = jest.fn(async (_me: string, _address: string) => ({ status: "none" }));
let mockStatus: { isFollowing: boolean } | undefined;
const mockBlock = jest.fn(async (_address: string) => ({}));
let mockUser: { address: string } | null = { address: "0xme" };
const mockRequireAuth = jest.fn((action: () => void) => { if (mockUser) action(); });

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
// The menu is mounted beside the navigator, where the hook throws.
jest.mock("@react-navigation/native", () => ({ useNavigation: () => { throw new Error("Couldn't find a navigation object"); } }));
jest.mock("../../App", () => ({ navigationRef: { isReady: () => true, navigate: (...args: unknown[]) => mockNavigate(...args) } }));
jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: mockStatus }),
  useQueryClient: () => ({ invalidateQueries: jest.fn(), setQueryData: jest.fn(), fetchQuery: async () => ({ isFollowing: true }) }),
}));
jest.mock("expo-clipboard", () => ({ setStringAsync: (text: string) => mockCopy(text) }));
jest.mock("../../components/ui/HoldSheet", () => "HoldSheet");
jest.mock("../../components/common/ConfirmBlockModal", () => "ConfirmBlockModal");
jest.mock("../../context/AuthContext", () => ({ useUser: () => mockUser, useAuthActions: () => ({ requireAuth: mockRequireAuth }) }));
jest.mock("../../hooks/useSearchFollowState", () => ({ followStatusOptions: () => ({ queryKey: [] }) }));
jest.mock("../../services/user.service", () => ({
  followUser: (me: string, a: string) => mockFollow(me, a), unfollowUser: (me: string, a: string) => mockUnfollow(me, a),
}));
jest.mock("../../hooks/useWorkProfiles", () => ({
  useWorkProfile: (address?: string) => (address ? { username: "found", displayName: "Found" } : undefined),
}));
jest.mock("../../libs/misc", () => ({ getAvatarUrl: () => "default-avatar" }));
jest.mock("../../libs/shareRef", () => ({ withShareRef: (url: string) => url, shareWithRef: jest.fn(async () => ({})) }));
jest.mock("../../libs/error-feedback", () => ({ reportActionError: jest.fn() }));
jest.mock("../../libs/toast", () => ({ toastSuccess: jest.fn(), toastWithAction: jest.fn() }));
jest.mock("../../libs/haptics", () => ({ haptic: { press: jest.fn(), success: jest.fn() } }));
jest.mock("../../navigation/linking.config", () => ({ ShareLinks: { profile: (name: string) => `https://riftn.com/@${name}` } }));
jest.mock("../../components/Hide/HidePersonSheet", () => "HidePersonSheet");
jest.mock("../../services/block.service", () => ({ blockUser: (a: string) => mockBlock(a) }));

const ella = { address: "0xe11a", username: "ella", displayName: "Ella" };
let tree: ReactTestRenderer;
const render = (node: React.ReactElement) => act(() => { tree = create(node); });
const sheet = () => tree.root.findAll((n) => (n.type as unknown) === "HoldSheet")[0];
const keys = () => sheet().props.tiles.map((tile: { key: string }) => tile.key);
const press = async (key: string) => {
  await act(async () => { sheet().props.tiles.find((tile: { key: string }) => tile.key === key).onPress(); });
  // The action waits for the sheet to leave.
  await act(async () => { sheet().props.onDismiss(); });
};

beforeEach(() => { jest.clearAllMocks(); mockUser = { address: "0xme" }; mockStatus = { isFollowing: false }; });
afterEach(() => act(() => tree.unmount()));

test("a held person gets the full menu, and opening waits for the sheet to close", async () => {
  const open = jest.fn();
  render(<ItemMenuHost />);
  expect(sheet()).toBeUndefined();
  act(() => holdPerson(ella, open));
  expect(keys()).toEqual(["profile", "message", "follow", "copy-link", "copy-username", "share", "mute", "block"]);
  act(() => sheet().props.tiles[0].onPress());
  expect(open).not.toHaveBeenCalled();
  expect(sheet().props.visible).toBe(false);
  await act(async () => sheet().props.onDismiss());
  expect(open).toHaveBeenCalledTimes(1);
});

test("follow, copy, message and mute act on the held person", async () => {
  render(<ItemMenuHost />);
  const again = () => act(() => holdPerson(ella, jest.fn()));
  again(); await press("follow"); expect(mockFollow).toHaveBeenCalledWith("0xme", "0xe11a");
  again(); await press("copy-link"); expect(mockCopy).toHaveBeenLastCalledWith("https://riftn.com/@ella");
  again(); await press("copy-username"); expect(mockCopy).toHaveBeenLastCalledWith("@ella");
  again(); await press("mute"); expect(tree.root.findByType("HidePersonSheet" as any).props.person).toEqual({ address: "0xe11a", name: "Ella" });
  again(); await press("message");
  expect(mockNavigate.mock.calls[0][1].params.targetAddress).toBe("0xe11a");
});

test("a tap before the follow status arrives never unfollows", async () => {
  mockStatus = undefined;
  render(<ItemMenuHost />);
  act(() => holdPerson(ella, jest.fn()));
  await press("follow");
  expect(mockFollow).not.toHaveBeenCalled();
  expect(mockUnfollow).not.toHaveBeenCalled();
});

test("block asks first", async () => {
  render(<ItemMenuHost />);
  act(() => holdPerson(ella, jest.fn()));
  await press("block");
  expect(mockBlock).not.toHaveBeenCalled();
  const confirm = tree.root.findAll((n) => (n.type as unknown) === "ConfirmBlockModal")[0];
  expect(confirm.props.visible).toBe(true);
  await act(async () => confirm.props.onConfirm());
  expect(mockBlock).toHaveBeenCalledWith("0xe11a");
});

test("your own row has nothing to follow, mute or block", () => {
  render(<ItemMenuHost />);
  act(() => holdPerson({ ...ella, address: "0xME" }, jest.fn()));
  expect(keys()).toEqual(["profile", "copy-link", "copy-username", "share"]);
});

test("a row that only knows the wallet copies the readable link", async () => {
  render(<ItemMenuHost />);
  act(() => holdPerson({ address: "0xabc" }, jest.fn()));
  await press("copy-link");
  expect(mockCopy).toHaveBeenLastCalledWith("https://riftn.com/@found");
});

test("signed out, following goes to sign in", async () => {
  mockUser = null;
  render(<ItemMenuHost />);
  act(() => holdPerson(ella, jest.fn()));
  await press("follow");
  expect(mockRequireAuth).toHaveBeenCalledTimes(1);
  expect(mockFollow).not.toHaveBeenCalled();
});

test("an open sheet answers before the app root, and hands back when it closes", () => {
  const both = (open: boolean) => <><ItemMenuHost nested active={open} /><ItemMenuHost /></>;
  render(both(true));
  act(() => holdPerson(ella, jest.fn()));
  // Inside a sheet the chat would open behind it.
  expect(keys()).not.toContain("message");
  act(() => tree.update(both(false)));
  act(() => holdPage({ title: "Film Club", url: "https://riftn.com/app/communities/film-club", open: jest.fn() }));
  const shown = tree.root.findAll((n) => (n.type as unknown) === "HoldSheet" && n.props.visible);
  expect(shown).toHaveLength(1);
  expect(shown[0].props.tiles.map((tile: { key: string }) => tile.key)).toEqual(["open", "copy-link", "share"]);
});
