import { readFileSync, readdirSync } from "fs";
import { join } from "path";

const DIR = join(__dirname, "../../i18n/locales");
const FILE = /^(?!core-|.*manifest).*\.json$/;

/**
 * What machine translation left inside words people read: HTML codes ("&#39;"),
 * a stray "@" after a name, its own tags, markdown the English never had, and
 * whole answers from the machine instead of a translation ("I cannot help you
 * delete a community", "no text to translate"), somebody else's link, an emoji
 * the English never had. About twenty-five thousand of them were taken out in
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
  ["answer from the machine", /\b(I cannot (help|provide|create|generate|translate)|anything else I can help|here is the translation|ready to translate|like me to translate|professional translator|assistant can(not|['’]t))\b/i],
  ["\"no text to translate\"", /لا (يوجد|توجد) (نص|نصوص|شيء) ل+ترجم|مترجم محترف|পেশাদার অনুবাদক|पेशेवर अनुवादक/],
  ["a link", /https?:\/\/|www\./],
  ["the old name in local letters", /dehub|ديهوب|ديهب|دي هاب|دېھۇب|ДеЮб|ДеХаб|ДеХъб|Дехъб|デハブ|デヒューブ|डीहब|डिहब|डेहब|देहुब|ডিহাব|ডিহব|德赫布|德胡比|디허브|ดีฮับ|เดฮับ|דיהאב|דהאב|დეჰაბ|Դեհաբ|டிஹப்|டெஹப்|డిహబ్|ಡಿಹಬ್|ಡೀಹಬ್|ഡിഹബ്|ഡീഹബ്|ડીહબ|ડિહબ|ਡੀਹਬ|ਡਿਹਬ|ଡିହବ/i],
  ["scraps of other programs", /action: ?inmenu|costa_ ?rica|\bFa-facebook|Undo-type|editor-action|\bDNA: ?WhatsApp/i],
  ["an emoji", /[\ud83c-\ud83e]/],
];
// One look at each of the two million values, not ten.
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

/**
 * Lines that are put together with a name or a number keep the space of the
 * English ("3total", "Proposé parzee98" in every language but English).
 */
it("keeps the spaces at the ends of a line", () => {
  const english = read("en.json");
  const found: string[] = [];
  for (const file of readdirSync(DIR)) {
    if (!FILE.test(file) || file === "en.json") continue;
    for (const [key, value] of read(file)) {
      const source = english.get(key);
      if (!source?.trim() || !value.trim()) continue;
      const before = /^\s/.test(source) !== /^\s/.test(value);
      const after = /\s$/.test(source) !== /\s$/.test(value) && !/[：，。；]$/.test(value);
      if (before || after) found.push(`${file} ${key}`);
    }
  }
  expect(found.slice(0, 40)).toEqual([]);
}, 30_000);
