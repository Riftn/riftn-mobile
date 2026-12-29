import { MENU_GROUPS, MENU_UNGROUPED, groupMenuItems, menuGroupsFor } from "../../libs/menuGroups";
import { isMenuLayout } from "../../libs/menuLayout";
import fs from "fs";
import path from "path";

// The drawer's resting rows, read from its NAV_ITEMS table.
const drawer = fs.readFileSync(path.join(__dirname, "../../components/Home/AppDrawer.tsx"), "utf8");
const table = drawer.slice(drawer.indexOf("const NAV_ITEMS: DrawerItem[] = ["), drawer.indexOf("];", drawer.indexOf("const NAV_ITEMS: DrawerItem[] = [")));
const restingKeys = table
  .split("\n")
  .filter((line) => line.includes("labelKey:") && !line.includes("searchOnly: true"))
  .map((line) => /labelKey: "([^"]+)"/.exec(line)?.[1])
  .filter((key): key is string => !!key);

describe("menu groups", () => {
  it("reads the drawer table", () => {
    expect(restingKeys.length).toBeGreaterThan(30);
  });

  it("gives every resting menu row a group", () => {
    const named = new Set(MENU_GROUPS.flatMap((group) => group.keys));
    expect(restingKeys.filter((key) => !named.has(key) && !MENU_UNGROUPED.has(key))).toEqual([]);
  });

  it("never names a row twice", () => {
    const keys = MENU_GROUPS.flatMap((group) => group.keys);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("keeps the nine Main shortcuts and drops empty groups", () => {
    const groups = groupMenuItems(restingKeys.map((labelKey) => ({ labelKey })));
    expect(groups[0].id).toBe("main");
    expect(groups[0].items.map(item => item.labelKey)).toEqual([
      "nav.profile", "nav.explore", "nav.notifications", "nav.messages",
      "nav.communities", "nav.bookmarks", "nav.assistant", "nav.wallet", "nav.settings",
    ]);
    expect(groupMenuItems([{ labelKey: "nav.settings" }]).map((g) => g.id)).toEqual(["main"]);
  });

  it("puts a row no group names at the end of the last group", () => {
    const groups = groupMenuItems([{ labelKey: "nav.profile" }, { labelKey: "brand.new" }]);
    expect(groups[groups.length - 1].items.at(-1)?.labelKey).toBe("brand.new");
  });

  it("opens Discover with what people watch, hear and read, not Create", () => {
    const keys = (id: string) => MENU_GROUPS.find((group) => group.id === id)!.keys;
    const moved = ["nav.tv", "nav.music", "nav.stages", "books.navTile"];
    expect(keys("discover").slice(0, 4)).toEqual(moved);
    expect(keys("create").filter((key) => moved.includes(key))).toEqual([]);
  });

  it("knows the three layouts", () => {
    expect(isMenuLayout("tabs")).toBe(true);
    expect(isMenuLayout("folders")).toBe(true);
    expect(isMenuLayout("grid")).toBe(false);
  });

  it("moves a row to the group it was dropped on, and only there", () => {
    const rows = MENU_GROUPS.flatMap((g) => g.keys).map((labelKey) => ({ labelKey }));
    const groups = groupMenuItems(rows, { "nav.wallet": "create" });
    expect(groups.find((g) => g.id === "main")!.items.map((i) => i.labelKey)).not.toContain("nav.wallet");
    expect(groups.find((g) => g.id === "create")!.items.map((i) => i.labelKey)).toContain("nav.wallet");
    expect(groups.flatMap((g) => g.items).filter((i) => i.labelKey === "nav.wallet")).toHaveLength(1);
  });

  it("puts Earnings first in Money, and Play coins + Emoji packs there on iPhone only", () => {
    const ios = menuGroupsFor(true);
    const android = menuGroupsFor(false);
    const money = (groups: typeof ios) => groups.find((g) => g.id === "money")!.keys;
    expect(money(android)[0]).toBe("nav.earnings");
    expect(money(ios)).toEqual(expect.arrayContaining(["nav.earnings", "nav.playcoins", "creatorPacks.title"]));
    expect(money(android)).not.toContain("nav.playcoins");
    const iosKeys = ios.flatMap((g) => g.keys);
    expect(new Set(iosKeys).size).toBe(iosKeys.length);
    expect(iosKeys.length).toBe(android.flatMap((g) => g.keys).length);
  });
  it("shows NFTs & Fractions, Usernames and Accounts by default, one after another", () => {
    const rows = restingKeys.map((labelKey) => ({ labelKey }));
    const groups = groupMenuItems(rows);
    const money = groups.find((g) => g.id === "money")!.items.map((i) => i.labelKey);
    const at = money.indexOf("nav.nfts");
    expect(at).toBeGreaterThanOrEqual(0);
    expect(money.slice(at, at + 3)).toEqual(["nav.nfts", "screens.usernames", "screens.accounts"]);
    expect(groups.find((g) => g.id === "money")?.extras).toBeUndefined();
    expect(restingKeys).not.toContain("nav.market");
    const moved = groupMenuItems(rows, { "nav.nfts": "main" });
    expect(moved.find((g) => g.id === "main")?.items.map((i) => i.labelKey)).toContain("nav.nfts");
  });
});
