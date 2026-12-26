import React from "react";
import { act, render } from "@testing-library/react-native";
import { Alert } from "react-native";
import ImageCropPicker from "react-native-image-crop-picker";
import * as FileSystem from "expo-file-system/legacy";
import ProfileImageMenu from "../../components/Profile/ProfileImageMenu";
import { materialise } from "../../libs/assistantMedia";

jest.mock("dehub-jsx/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-native", () => ({ Alert: { alert: jest.fn() }, StyleSheet: { flatten: (x: unknown) => x } }));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("expo-clipboard", () => ({}));
jest.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///cache/", EncodingType: { Base64: "base64" },
  readAsStringAsync: jest.fn(async () => "/9j/"), deleteAsync: jest.fn(async () => {}),
}));
jest.mock("react-native-image-crop-picker", () => ({ openCropper: jest.fn() }));
jest.mock("../../libs/assets.util", () => ({ AVATAR_UPLOAD_SIDE: 1080 }));
jest.mock("../../libs/assistantMedia", () => ({ materialise: jest.fn(async () => "file:///cache/source.jpg") }));
jest.mock("../../libs/toast", () => ({ toastInfo: jest.fn(), toastError: jest.fn() }));
let mockTiles: { key: string; onPress: () => void }[];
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
  expect(materialise).not.toHaveBeenCalled();
});

it("opens the full current photo, removes its temporary copy and waits for Save", async () => {
  render(menu());
  await act(async () => { action()!.onPress(); });
  expect(materialise).toHaveBeenCalledWith(url, "image");
  expect(ImageCropPicker.openCropper).toHaveBeenCalledWith(expect.objectContaining({
    path: "file:///cache/source.jpg", width: 1080, height: 1080,
  }));
  expect(FileSystem.deleteAsync).toHaveBeenCalledWith("file:///cache/source.jpg", { idempotent: true });
  expect(apply).not.toHaveBeenCalled();
  buttons()[1].onPress?.();
  expect(apply).toHaveBeenCalledWith("avatar", "file:///cache/crop.jpg");
});

it("discards a cancelled edit and rejects Save after changing accounts", async () => {
  const view = render(menu());
  await act(async () => { action()!.onPress(); });
  buttons()[0].onPress?.();
  expect(FileSystem.deleteAsync).toHaveBeenCalledWith("file:///cache/crop.jpg", { idempotent: true });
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
