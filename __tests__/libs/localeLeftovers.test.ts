import { readFileSync, readdirSync } from "fs";
import { join } from "path";

const DIR = join(__dirname, "../../i18n/locales");
const FILE = /^(?!core-|.*manifest).*\.json$/;

/**
 * What machine translation left inside words people read: HTML codes ("&#39;"),
 * a stray "@" after a name, its own tags, markdown the English never had, and
 * whole answers from the machine instead of a translation ("I cannot help you
 * delete a community"). About eight thousand of them were taken out in
 * December 2026. A value like that is better missing: English shows instead.
 */
const LEFTOVERS: [string, RegExp][] = [
  ["HTML code", /&(#\d+|amp|quot|nbsp|lt|gt|apos);|& ?# ?\d+ ?;/],
  ["stray @", /\}\}@/],
  ["translation tag", /<\/?(x|g|bx|ex)\b[^>]*id=/],
  ["escaped quote", /\\"/],
  ["markdown", /\*\*|~~|`/],
  ["broken letters", /\ufffd|<0x[0-9A-F]{2}>/],
  ["the coin's ticker where English says tokens", /DHB/],
  ["answer from the machine", /\b(I cannot (help|provide|create|generate|translate)|anything else I can help|here is the translation)\b/i],
];
// One look at each of the two million values, not seven.
const ANY = new RegExp(LEFTOVERS.map(([, pattern]) => pattern.source).join("|"), "i");

type Tree = { [key: string]: string | Tree };
function* words(tree: Tree, path = ""): Generator<[string, string]> {
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === "string") yield [path + key, value];
    else if (value && typeof value === "object") yield* words(value, `${path}${key}.`);
  }
}

const read = (file: string) => new Map(words(JSON.parse(readFileSync(join(DIR, file), "utf8"))));

it("shows people no leftovers of machine translation in any language", () => {
  const english = read("en.json");
  const found: string[] = [];
  for (const file of readdirSync(DIR)) {
    if (!FILE.test(file) || file === "en.json") continue;
    for (const [key, value] of read(file)) {
      if (!ANY.test(value)) continue;
      for (const [what, pattern] of LEFTOVERS) {
        if (pattern.test(value) && !pattern.test(english.get(key) ?? value)) found.push(`${file} ${key}: ${what}`);
      }
    }
  }
  expect(found.slice(0, 40)).toEqual([]);
}, 30_000);
