import { apiClient } from "../../libs/api.client";
import { badgeHoverArt } from "../../libs/badgeHoverArt";
import { badgeImage } from "../../libs/misc";
import { outroBadgeArt, outroBadgeUrl } from "../../libs/editor/outroBadge";

jest.mock("../../libs/api.client", () => ({ apiClient: { get: jest.fn() } }));
jest.mock("expo-asset", () => ({ Asset: { fromModule: () => ({ localUri: "file:///badge.png", downloadAsync: async () => undefined }) } }));
jest.mock("expo-file-system/legacy", () => ({ EncodingType: { Base64: "base64" }, readAsStringAsync: async () => "QUJD" }));

const get = apiClient.get as jest.Mock;

it("uses the same art the app draws beside the name", () => {
  expect(outroBadgeArt({ username: "sampo", badgeBalance: 50_000_000 })).toBe(badgeHoverArt("Megalodon")!.poster);
  expect(outroBadgeArt({ username: "sampo", badgeBalance: 10_000_000 })).toBe(badgeImage("Killer Whale"));
  expect(outroBadgeArt({ username: "sampo", badgeBalance: 0 })).toBeUndefined();
  expect(outroBadgeArt({ username: "sampo", badgeBalance: 50_000_000, hideBadgeAndBalance: true })).toBeUndefined();
});

it("hands the canvas a data URL and never blocks on a failed lookup", async () => {
  get.mockResolvedValueOnce({ result: { username: "sampo", badgeBalance: 50_000_000 } });
  expect(await outroBadgeUrl("@sampo")).toBe("data:image/png;base64,QUJD");
  expect(get).toHaveBeenCalledWith("/account_info/sampo", { isAuthRequired: false });
  get.mockRejectedValueOnce(new Error("offline"));
  expect(await outroBadgeUrl("sampo")).toBeUndefined();
  expect(await outroBadgeUrl("")).toBeUndefined();
});
