import { readFileSync } from "fs";
import { join } from "path";
import { OWN_WINDOW_ROUTES, stackWithoutWindows, standsOverWindow } from "../../navigation/ownWindow";
import { ScreenNames } from "../../navigation/ScreenNames";

const at = (...names: (string | [string, object])[]) => names.map((entry) => {
  const [name, params] = Array.isArray(entry) ? entry : [entry, undefined];
  return { key: `${name}-1`, name, params };
});
const over = (...names: (string | [string, object])[]) => {
  const routes = at(...names);
  return standsOverWindow(routes, routes[routes.length - 1].key);
};

it("knows a page opened while a video, a live, sign-in or a post from the notifications is up", () => {
  expect(over(ScreenNames.Root, ScreenNames.ShortsViewer, ScreenNames.PostInfo)).toBe(true);
  expect(over(ScreenNames.Root, ScreenNames.SignIn, ScreenNames.Stages, ScreenNames.Communities)).toBe(true);
  expect(over(ScreenNames.Root, [ScreenNames.FeedDetail, { overDrawer: true }], ScreenNames.PostInfo)).toBe(true);
  // Ordinary pages, and what brings a window of its own, stay as they are.
  expect(over(ScreenNames.Root, ScreenNames.Stages, ScreenNames.PostInfo)).toBe(false);
  expect(over(ScreenNames.Root, ScreenNames.ShortsViewer, ScreenNames.Upload)).toBe(false);
  expect(over(ScreenNames.Root, ScreenNames.Notifications, [ScreenNames.FeedDetail, { overDrawer: true }])).toBe(false);
});

it("has every route the page stack presents over itself", () => {
  const source = readFileSync(join(__dirname, "../../navigation/AppNavigator.tsx"), "utf8");
  const blocks = source.split("<Stack.Screen").slice(1);
  const presented = blocks
    .filter((block) => /presentation: '|UPLOAD_OPTIONS/.test(block.split("/>")[0]))
    .map((block) => /name=\{ScreenNames\.(\w+)\}/.exec(block)?.[1] ?? "")
    .filter((name) => name !== "FeedDetail" && name !== "PostResolver");
  expect(presented.length).toBeGreaterThan(8);
  expect(presented.filter((name) => !OWN_WINDOW_ROUTES.has((ScreenNames as Record<string, string>)[name]))).toEqual([]);
});

const app = (routes: ReturnType<typeof at>) => ({
  type: "stack", key: "root", index: 0,
  routes: [{ key: "app", name: "App", state: { type: "stack", key: "pages", index: routes.length - 1, routes } }],
});

it("closes the windows under a page, and brings the page back as a new one", () => {
  const without = stackWithoutWindows(app(at(ScreenNames.Root, ScreenNames.SignIn, [ScreenNames.Leaderboard, { tab: "likes" }])))!;
  expect(without.key).toBe("pages");
  expect(without.state.index).toBe(1);
  expect(without.state.routes).toEqual([
    { key: "Root-1", name: ScreenNames.Root, params: undefined },
    { key: `${ScreenNames.Leaderboard}-1-page`, name: ScreenNames.Leaderboard, params: { tab: "likes" } },
  ]);
});

it("turns the post from the notifications into a page like any other", () => {
  const without = stackWithoutWindows(app(at(ScreenNames.Root, ScreenNames.Notifications,
    [ScreenNames.FeedDetail, { tokenId: 5, overDrawer: true }], ScreenNames.PostInfo)))!;
  expect(without.state.routes.map((route) => [route.name, route.params])).toEqual([
    [ScreenNames.Root, undefined], [ScreenNames.FeedDetail, { tokenId: 5 }], [ScreenNames.PostInfo, {}],
  ]);
});

it("leaves work in progress and ordinary pages alone", () => {
  expect(stackWithoutWindows(app(at(ScreenNames.Root, ScreenNames.Upload, ScreenNames.Drafts)))).toBeNull();
  expect(stackWithoutWindows(app(at(ScreenNames.Root, ScreenNames.LiveViewer, ScreenNames.PostInfo)))).toBeNull();
  expect(stackWithoutWindows(app(at(ScreenNames.Root, ScreenNames.Stages)))).toBeNull();
  expect(stackWithoutWindows(undefined)).toBeNull();
});
