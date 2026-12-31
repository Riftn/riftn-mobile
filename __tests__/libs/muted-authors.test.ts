import { queryClient } from "../../config/queryClient";
import { apiClient } from "../../libs/api.client";
import { clearMutedAuthors, isAuthorMuted, isPostAuthorMuted, subscribeMutedAuthors } from "../../libs/muted-authors";
import { setPersonView } from "../../services/person-view.service";

jest.mock("../../libs/api.client", () => ({ apiClient: { put: jest.fn(), get: jest.fn() } }));

const LOUD = "0xAbC0000000000000000000000000000000000001";
const FRIEND = "0xdef0000000000000000000000000000000000002";
const page = () => ({ pages: [{ result: [{ tokenId: 1, minter: LOUD }, { tokenId: 2, minter: FRIEND }] }], pageParams: [1] });
const ids = (key: unknown[]) => (queryClient.getQueryData(key) as any).pages[0].result.map((r: any) => r.tokenId);

const muteUser = (address: string) => setPersonView(address, { theirPosts: false });
const unmuteUser = (address: string) => setPersonView(address, { theirPosts: true });

describe("muting an account", () => {
  beforeEach(() => {
    clearMutedAuthors();
    queryClient.clear();
    (apiClient.put as jest.Mock).mockImplementation(async (_path, change) => ({ theirStories: true, theirPosts: true, myStories: true, myPosts: true, ...change }));
  });
  afterAll(() => queryClient.clear());

  it("takes their posts out of Home, Images and Shorts at once, and leaves their profile alone", async () => {
    for (const root of ["home-feed", "home-images", "home-shorts", "infinite-feed"]) queryClient.setQueryData([root, {}], page());
    await muteUser(LOUD);
    expect(ids(["home-feed", {}])).toEqual([2]);
    expect(ids(["home-images", {}])).toEqual([2]);
    expect(ids(["home-shorts", {}])).toEqual([2]);
    expect(ids(["infinite-feed", {}])).toEqual([1, 2]);
    expect(isPostAuthorMuted({ minterUser: { address: LOUD } })).toBe(true);
    expect(isPostAuthorMuted({ minter: FRIEND })).toBe(false);
  });

  it("asks for the feeds again on an unmute", async () => {
    queryClient.setQueryData(["home-feed", {}], page());
    await muteUser(LOUD);
    await unmuteUser(LOUD);
    expect(isAuthorMuted(LOUD)).toBe(false);
    expect(queryClient.getQueryState(["home-feed", {}])?.isInvalidated).toBe(true);
  });

  it("changes nothing when the mute fails", async () => {
    (apiClient.put as jest.Mock).mockRejectedValue(new Error("offline"));
    queryClient.setQueryData(["home-feed", {}], page());
    await expect(muteUser(LOUD)).rejects.toThrow("offline");
    expect(ids(["home-feed", {}])).toEqual([1, 2]);
    expect(isAuthorMuted(LOUD)).toBe(false);
  });

  it("tells open lists once per change", async () => {
    const seen = jest.fn();
    const stop = subscribeMutedAuthors(seen);
    await muteUser(LOUD);
    await muteUser(LOUD);
    expect(seen).toHaveBeenCalledTimes(1);
    stop();
  });
});
