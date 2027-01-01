import AsyncStorage from "@react-native-async-storage/async-storage";
import { getStarredChannelIds, loadStarredChannels, toggleChannelStar } from "../../libs/tvStarred";

it("keeps earlier stars and pending removals on disk when startup finishes", async () => {
  let finish!: (raw: string) => void;
  const read = jest.spyOn(AsyncStorage, "getItem")
    .mockReturnValueOnce(new Promise<string>(resolve => { finish = resolve; }));
  const write = jest.spyOn(AsyncStorage, "setItem").mockResolvedValue(undefined);
  try {
    const loading = loadStarredChannels();
    toggleChannelStar("new");
    toggleChannelStar("removed");
    toggleChannelStar("removed");
    finish('["old","removed","new"]');
    await loading;
    expect(getStarredChannelIds()).toEqual(["new", "old"]);
    expect(write.mock.calls).toEqual([["riftn.tv.starred", '["new","old"]']]);
    toggleChannelStar("old");
    expect(write).toHaveBeenLastCalledWith("riftn.tv.starred", '["new"]');
  } finally {
    read.mockRestore();
    write.mockRestore();
  }
});

it("retries a rejected read without writing a partial shelf", async () => {
  jest.resetModules();
  const storage = jest.requireMock<{ default: typeof AsyncStorage }>("@react-native-async-storage/async-storage").default;
  const tv = jest.requireActual<typeof import("../../libs/tvStarred")>("../../libs/tvStarred");
  const read = jest.spyOn(storage, "getItem").mockRejectedValueOnce(Error("offline")).mockResolvedValueOnce('["old"]');
  const write = jest.spyOn(storage, "setItem").mockResolvedValue(undefined);
  try {
    tv.toggleChannelStar("one");
    await tv.loadStarredChannels();
    expect(write).not.toHaveBeenCalled();
    tv.toggleChannelStar("two");
    await tv.loadStarredChannels();
    expect(write).toHaveBeenLastCalledWith("riftn.tv.starred", '["two","one","old"]');
  } finally {
    read.mockRestore();
    write.mockRestore();
  }
});
