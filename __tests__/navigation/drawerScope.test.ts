import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const readSource = (path: string) =>
  readFileSync(resolve(__dirname, "../..", path), "utf8");

describe("app drawer scope", () => {
  it("owns the drawer above the root stack so Profile can open it", () => {
    const appNavigator = readSource("navigation/AppNavigator.tsx");
    const bottomTabs = readSource("navigation/BottomTabNavigator.tsx");

    expect(appNavigator).toContain("<DrawerProvider>");
    expect(appNavigator).toContain(
      "<AppDrawer key={account} visible={drawerOpen} onClose={closeDrawer} />",
    );
    expect(bottomTabs).not.toContain("<DrawerProvider>");
    expect(bottomTabs).not.toContain("<AppDrawer");
  });

  it("keeps the menu settings gear opposite Log out in the signed-in drawer footer", () => {
    const drawer = readSource("components/Home/AppDrawer.tsx");

    expect(drawer).toContain("onPress={() => setMenuSettingsOpen(true)}");
    expect(drawer).toContain('justifyContent: "space-between"');
  });

  it("opens the shared sign-in sheet for Log in", () => {
    const drawer = readSource("components/Home/AppDrawer.tsx");

    expect(drawer).toContain("const handleSignIn = useCallback");
    expect(drawer).toContain("requireAuth(() => {})");
    expect(drawer).not.toContain("navigate(ScreenNames.SignIn)");
    expect(drawer).not.toContain('from "../../App"');
    expect(drawer).toContain("onPress={handleSignIn}");
  });
});
