import AsyncStorage from "@react-native-async-storage/async-storage";
import { readDmMute, setDmMute } from "../../libs/dmMute";

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async () => "true"),
  setItem: jest.fn(async () => undefined),
}));

it("shares one read of the saved preference and only publishes successful changes", async () => {
  expect(await Promise.all([readDmMute(), readDmMute()])).toEqual([true, true]);
  expect(AsyncStorage.getItem).toHaveBeenCalledTimes(1);
  expect(AsyncStorage.getItem).toHaveBeenCalledWith("dehub_dm_dnd");
  (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error("Storage unavailable"));
  await setDmMute(false);
  expect(await readDmMute()).toBe(true);
  await setDmMute(false);
  expect(AsyncStorage.setItem).toHaveBeenCalledWith("dehub_dm_dnd", "false");
  expect(await readDmMute()).toBe(false);
});
