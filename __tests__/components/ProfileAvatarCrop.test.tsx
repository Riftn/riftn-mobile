import React from "react";
import { act, render } from "@testing-library/react-native";
import { Alert } from "react-native";
import ImageCropPicker from "react-native-image-crop-picker";
import * as FileSystem from "expo-file-system/legacy";
import ProfileImageMenu from "../../components/Profile/ProfileImageMenu";
import { getCutIcon } from "../../components/ui/cut-icons";
import { useAvatarOwner } from "../../components/Profile/useAvatarOwner";
import { avatarFormat } from "../../components/Profile/avatar-format";
import { Buffer } from "buffer";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ Alert: { alert: jest.fn() }, StyleSheet: { flatten: (x: unknown) => x } }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("react-native-svg", () => ({}));
jest.mock("expo-crypto", () => ({ randomUUID: () => "unique" }));
jest.mock("expo-clipboard", () => ({}));
jest.mock("expo-file-system/legacy", () => ({
  downloadAsync: jest.fn(async () => ({ status: 200 })), copyAsync: jest.fn(async () => {}),
  cacheDirectory: "file:///cache/", EncodingType: { Base64: "base64" },
  readAsStringAsync: jest.fn(async () => "/9j/"), deleteAsync: jest.fn(async () => {}),
}));
jest.mock("react-native-image-crop-picker", () => ({ openCropper: jest.fn() }));
jest.mock("../../libs/assets.util", () => ({ AVATAR_UPLOAD_SIDE: 1080 }));
jest.mock("../../libs/assistantMedia", () => ({}));
jest.mock("../../libs/toast", () => ({ toastInfo: jest.fn(), toastError: jest.fn() }));
let mockTiles: { key: string; icon: string; onPress: () => void }[];
jest.mock("../../components/ui/HoldSheet", () => ({ tiles }) => { mockTiles = tiles; return null; });

const apply = jest.fn();
const url = "https://example.invalid/avatar.jpg";
const menu = (owner = "owner", src = url, canEdit = true) => (
  <ProfileImageMenu target={{ kind: "avatar", layout: null }} owner={owner} canEdit={canEdit}
    onClose={jest.fn()} imageUrl={() => src} hasImage={() => !!src} onPasted={apply} />
);
const action = () => mockTiles.find(tile => tile.key === "reposition");
const buttons = () => jest.mocked(Alert.alert).mock.calls[0][2]!;
beforeEach(() => {
  jest.clearAllMocks();
  (ImageCropPicker.openCropper as jest.Mock).mockResolvedValue({ path: "file:///cache/crop.jpg" });
});

it("only offers the crop on an owner's current non-GIF avatar", () => {
  const view = render(menu("owner", url, false));
  expect(action()).toBeUndefined();
  view.rerender(menu("owner", ""));
  expect(action()).toBeUndefined();
  view.rerender(menu("owner", url + ".GIF?v=1"));
  expect(action()).toBeUndefined();
  expect(FileSystem.downloadAsync).not.toHaveBeenCalled();
});

it("opens the full current photo, removes its temporary copy and waits for Save", async () => {
  render(menu());
  await act(async () => { action()!.onPress(); });
  expect(getCutIcon(action()!.icon)).toBeDefined();
  expect(FileSystem.downloadAsync).toHaveBeenCalledWith(url, "file:///cache/avatar-edit-unique.jpg");
  expect(ImageCropPicker.openCropper).toHaveBeenCalledWith(expect.objectContaining({
    path: "file:///cache/avatar-edit-unique.jpg", width: 1080, height: 1080,
  }));
  expect(FileSystem.deleteAsync).toHaveBeenCalledWith("file:///cache/avatar-edit-unique.jpg", { idempotent: true });
  expect(apply).not.toHaveBeenCalled();
  buttons()[1].onPress?.();
  expect(apply).toHaveBeenCalledWith("avatar", "file:///cache/crop.jpg");
});

it("discards a cancelled edit and rejects Save after changing accounts", async () => {
  const view = render(menu());
  await act(async () => { action()!.onPress(); });
  buttons()[0].onPress?.();
  expect(FileSystem.deleteAsync).not.toHaveBeenCalledWith("file:///cache/crop.jpg", { idempotent: true });
  jest.clearAllMocks();
  await act(async () => { action()!.onPress(); });
  view.rerender(menu("another"));
  buttons()[1].onPress?.();
  expect(apply).not.toHaveBeenCalled();
});

it("leaves a disguised GIF untouched", async () => {
  jest.mocked(FileSystem.readAsStringAsync).mockResolvedValueOnce("R0lGODlh");
  render(menu());
  await act(async () => { action()!.onPress(); });
  expect(ImageCropPicker.openCropper).not.toHaveBeenCalled();
  expect(apply).not.toHaveBeenCalled();
});

it("only removes the working copy when the picker returns the cached original", async () => {
  const original = "file:///cache/original.png";
  (ImageCropPicker.openCropper as jest.Mock).mockResolvedValueOnce({ path: original });
  render(menu("owner", original));
  await act(async () => { action()!.onPress(); });
  expect(FileSystem.copyAsync).toHaveBeenCalledWith({ from: original, to: "file:///cache/avatar-edit-unique.jpg" });
  expect(jest.mocked(FileSystem.deleteAsync).mock.calls.map(([path]) => path)).toEqual(["file:///cache/avatar-edit-unique.jpg"]);
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(apply).not.toHaveBeenCalled();
});

it("invalidates an in-flight resize even after switching back to the same owner", () => {
  let current!: () => boolean;
  function Owner({ address }: { address: string }) {
    current = useAvatarOwner(address);
    return null;
  }
  const view = render(<Owner address="first" />);
  const pending = current;
  view.rerender(<Owner address="second" />);
  view.rerender(<Owner address="first" />);
  expect(pending()).toBe(false);
  expect(current()).toBe(true);
  view.unmount();
  expect(current()).toBe(false);
});

it("rejects animated and indeterminate files before cropping", () => {
  const webp = Buffer.from("RIFF0000WEBPVP8X0000\x02" + "0".repeat(9), "latin1");
  expect(avatarFormat(webp)).toBeNull();
  webp[20] = 0;
  expect(avatarFormat(webp)).toBe("image/webp");
  const png = Buffer.from("\x89PNG\r\n\x1a\n\0\0\0\rIHDR" + "0".repeat(17), "latin1");
  expect(avatarFormat(png)).toBeNull();
  expect(avatarFormat(Buffer.concat([png, Buffer.from("0000acTL")]))).toBeNull();
  expect(avatarFormat(Buffer.concat([png, Buffer.from("0000IDAT")]))).toBe("image/png");
  expect(avatarFormat(Buffer.from("<svg/>"))).toBeNull();
});
