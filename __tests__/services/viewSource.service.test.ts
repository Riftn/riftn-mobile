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
  it("every place, Other last, adding to 100", () => {
    const rows = sourceRows({ feed: 48, link: 21, profile: 14, search: 9, chat: 5, notification: 2, other: 1 });
    expect(rows.map(r => r.key)).toEqual(["feed", "link", "profile", "search", "chat", "notification", "other"]);
    expect(rows.reduce((s, r) => s + r.pct, 0)).toBe(100);
  });

  it("shows the same rows in the same order in every range, with 0 when unused", () => {
    const all = { feed: 71, notification: 5, chat: 4, link: 1, other: 3 };
    const list = (range: Record<string, number>) => sourceRows(range, all).map(r => `${r.key} ${r.n}`);
    expect(list({ feed: 2, chat: 2, other: 2 })).toEqual(["feed 2", "notification 0", "chat 2", "link 0", "other 2"]);
    expect(list({})).toEqual(["feed 0", "notification 0", "chat 0", "link 0", "other 0"]);
  });
});
