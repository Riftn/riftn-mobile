import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "@jest/globals";

/**
 * One look for a chosen chip, on pages and in drawers: solid white with black
 * words (`libs/jsx/controls.js` turns it into the theme's own colours). A
 * see-through white chip became a grey button with a rim next to solid ones.
 * The video editor keeps its own look on its black canvas.
 */
const ROOT = join(__dirname, "..");
const GREY_CHIP = /(?:bg-white\/(?:15|20) border-white\/[34]0|border-white\/[34]0 bg-white\/(?:15|20))/;

const files = ["components", "screens"].flatMap((folder) =>
  (readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" }) as string[])
    .filter((name) => name.endsWith(".tsx") && !name.startsWith("editor"))
    .map((name) => `${folder}/${name}`));

describe("chosen chips", () => {
  it("are solid, not a see-through grey", () => {
    const grey = files.filter((file) => readFileSync(join(ROOT, file), "utf8").split("\n")
      .some((line) => line.includes("?") && GREY_CHIP.test(line)));
    expect(files.length).toBeGreaterThan(300);
    expect(grey).toEqual([]);
  });
});
