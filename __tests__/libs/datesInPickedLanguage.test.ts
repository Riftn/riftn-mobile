import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const walk = (dir: string): string[] => readdirSync(join(ROOT, dir)).flatMap((name) => {
  const path = `${dir}/${name}`;
  return statSync(join(ROOT, path)).isDirectory() ? walk(path) : /\.tsx?$/.test(name) ? [path] : [];
});

/** Only after the picked language was refused by the phone. */
const FALLBACK = new Set([
  "libs/reminder-times.ts",
  "libs/last-seen.ts",
  "components/Badge/StreamerShowcase.tsx",
  "components/Live/StreamerLevelCard.tsx",
]);
const files = ["components", "screens", "libs", "hooks", "services"].flatMap(walk).filter((name) => !FALLBACK.has(name));

/** `[]` and `undefined` mean the language of the phone, not the one picked in Riftn. */
const DAY = /toLocale(?:Date|Time)String\(\s*(?:\[\]|undefined)?\s*[,)]/;
const BOTH = /toLocaleString\(\s*(?:\[\]|undefined)\s*,\s*\{[^}]*\b(?:month|weekday|hour|dateStyle|timeStyle)\b/;

describe("dates on screen", () => {
  it("are written in the language picked in Riftn", () => {
    const wrong = files.filter((name) => {
      const source = readFileSync(join(ROOT, name), "utf8").replace(/^\s*(?:\*|\/\/).*$/gm, "");
      return DAY.test(source) || BOTH.test(source);
    });
    expect(wrong).toEqual([]);
  });
});
