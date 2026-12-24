jest.mock("../../libs", () => ({ apiClient: { post: jest.fn(() => Promise.resolve({})) } }));
jest.mock("../../services/anonView.service", () => ({ getAnonViewerId: jest.fn(() => Promise.resolve("dev-1")) }));

import {
  __resetViewSource,
  currentViewSource,
  markNextOpenFrom,
  noteScreen,
  surfaceForScreen,
} from "../../services/viewSource.service";
import { sourceRows } from "../../libs/reach-sources";

describe("view source", () => {
  beforeEach(() => __resetViewSource());

  it("names the place a screen is", () => {
    expect(surfaceForScreen("Home")).toBe("feed");
    expect(surfaceForScreen("Profile")).toBe("profile");
    expect(surfaceForScreen("Search")).toBe("search");
    expect(surfaceForScreen("Notifications")).toBe("notification");
    expect(surfaceForScreen("DM")).toBe("chat");
    expect(surfaceForScreen("CommunityDetail")).toBe("community");
    expect(surfaceForScreen("FeedDetail")).toBe("post");
    expect(surfaceForScreen("Settings")).toBe("other");
  });

  it("gives a post screen the place it was opened from", () => {
    noteScreen("Search");
    noteScreen("FeedDetail");
    expect(currentViewSource()).toBe("search");
    noteScreen("VideoPlayer");
    expect(currentViewSource()).toBe("search");
    noteScreen("Home");
    expect(currentViewSource()).toBe("feed");
  });

  it("a push tap wins even when Home shows first", () => {
    markNextOpenFrom("notification");
    noteScreen("Home");
    noteScreen("FeedDetail");
    expect(currentViewSource()).toBe("notification");
  });
});

describe("source rows", () => {
  it("top 4 then Other, adding to 100", () => {
    const rows = sourceRows({ feed: 48, link: 21, profile: 14, search: 9, chat: 5, notification: 2, other: 1 });
    expect(rows.map(r => r.key)).toEqual(["feed", "link", "profile", "search", "other"]);
    expect(rows.reduce((s, r) => s + r.pct, 0)).toBe(100);
  });
});
