import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "../..");
const patches = readdirSync(resolve(root, "patches")).filter((file) => /^expo-.*\.patch$/.test(file));
const built: string[] = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")).expo.autolinking.android.buildFromSource;

// Expo ships its Android code compiled. A patched library is only patched in
// the app when it is built from its source.
it("builds every library with patched Android code from source", () => {
  const patched = patches
    .filter((file) => /^\+\+\+ b\/.*\/android\/src\//m.test(readFileSync(resolve(root, "patches", file), "utf8")))
    .map((file) => file.slice(0, file.indexOf("+")));
  expect(patched).toEqual(expect.arrayContaining(["expo-audio", "expo-blur", "expo-image", "expo-video"]));
  expect(built).toEqual(expect.arrayContaining(patched));
});

it("keeps a closing post's content inside its blur target", () => {
  const patch = readFileSync(resolve(root, "patches/expo-blur+55.0.18.patch"), "utf8");
  expect(patch).toContain("blurTargetView.startViewTransition(view)");
  expect(patch).toContain("blurTargetView.endViewTransition(view)");
});
