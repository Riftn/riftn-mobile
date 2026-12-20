jest.mock("expo-image-manipulator", () => ({
  manipulateAsync: jest.fn(),
  SaveFormat: { JPEG: "jpeg", PNG: "png", WEBP: "webp" },
}));
jest.mock("react-native-image-crop-picker", () => ({}));

import { manipulateAsync } from "expo-image-manipulator";
import { postImageFile, prepareImageForUpload } from "../../libs/assets.util";

const photo = { uri: "file:///cache/id", mimeType: "image/heic", fileName: "IMG_1.HEIC", width: 3024, height: 4032 };

it("keeps the original HEIC type when conversion fails", async () => {
  (manipulateAsync as jest.Mock).mockRejectedValueOnce(new Error("Cannot decode"));
  expect(postImageFile(await prepareImageForUpload(photo))).toEqual({
    uri: photo.uri, name: "id.heic", mimeType: "image/heic",
  });
});

it("uses the converted JPEG after a successful resize", async () => {
  (manipulateAsync as jest.Mock).mockResolvedValueOnce({ uri: "file:///out.jpg" });
  expect(postImageFile(await prepareImageForUpload(photo))).toEqual({
    uri: "file:///out.jpg", name: "out.jpg", mimeType: "image/jpeg",
  });
});

it.each([
  ["content://media/42", "image/png", null, "42.png", "image/png"],
  ["file:///cache/id.jpg", "image/webp", null, "id.webp", "image/webp"],
  ["file:///a.GIF?rev=1", null, null, "a.GIF", "image/gif"],
  ["file:///cache/id", null, "IMG.HEIF", "id.heif", "image/heif"],
  ["file:///IMG.HEIC", null, null, "IMG.HEIC", "image/heic"],
  ["file:///photo.jpeg", null, null, "photo.jpeg", "image/jpeg"],
  ["file:///unknown", null, null, "unknown.jpg", "image/jpeg"],
])("describes the upload for %s", (uri, mimeType, fileName, name, expected) => {
  expect(postImageFile({ uri: uri!, mimeType, fileName })).toEqual({ uri, name, mimeType: expected });
});
