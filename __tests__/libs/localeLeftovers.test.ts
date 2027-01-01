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
  ["the coin's ticker where English says tokens", /DHB|डीएचबी|ডিএইচবি|ਡੀਐਚਬੀ|ડીએચબી|ڈی ایچ بی|دي إتش بي|ДХБ/],
  ["a list mark", /^- /],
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

/**
 * One English word, the wrong meaning: "Pin post" was a pin for paper, "Shorts"
 * were trousers, "Mint post" a peppermint one and "Feed" food for animals.
 */
const WRONG_SENSE: Record<string, RegExp> = {
  de: /\bBenzin|Konto-Handschuh|Stiftpfosten|Münzpfosten|Brieftasche|Geldbörse|Geldbeutel|Portemonnaie|Kopfgeld|Gewerke|Kipper|Absteck|geprägt|Prägung|Kurzfilm|Signierwalze|\bBount(y|ies|ys)\b/,
  pt: /última ceia|hortelã|calções|crachá|casa da moeda|\bcunh(ar|ad|agem|e\b)|estocagem|alfinet|emblema|insígnia|curta-metragem|\bbount(y|ies)\b/i,
  it: /pantaloncini|fiammiferi|seguaci|gettoni|\bla (tua |mia )?borsa\b|ribaltabil|fiches|distintivo|\bconi(at[oaie]|are)\b|\bbount(y|ies)\b/i,
  ru: /подачи газа|хуй|бассейн|корм(а|ом)?(?![а-я])|гусениц|подтитр|самосвал|наконечник|чекан|дескриптор|булавк|баунти|бейдж|позвоночник|теперь жив/i,
  fr: /jalonn|mintage|publications? frapp|frais de frappe|porte-badge|\bembout|indemnité journalière/i,
  es: /\bmint(ear|ead|eó|éa|eando|eos?)|\bminting\b|monedero|goteo|jugador (cercano|de esquina)/i,
  tr: /darphane|para bas|yemdeki|bulut projeleriniz/i,
  nl: /pepermunt|zwembad|topkipper|zaaigoed|\bgemunt|en kantelen\. Streams/i,
  ar: /بقشيش|نعناع(?!ي)|سك العملة/,
};

it("gives a word the meaning it has here", () => {
  const found: string[] = [];
  for (const [language, pattern] of Object.entries(WRONG_SENSE)) {
    for (const [key, value] of read(`${language}.json`)) {
      if (pattern.test(value)) found.push(`${language} ${key}: ${value.slice(0, 60)}`);
    }
  }
  expect(found.slice(0, 40)).toEqual([]);
});

/**
 * Riftn Tokens are توكنز in Arabic. رمز also means a code, so "4 رمز" read as
 * four codes (asked for by an Arabic reader on the Requests board, 3dcbbdb5).
 * A login code, a Token ID and an API token keep رمز.
 */
it("calls Tokens توكنز in Arabic, never codes", () => {
  const english = read("en.json");
  const found: string[] = [];
  for (const [key, value] of read("ar.json")) {
    const source = english.get(key) ?? english.get(key.replace(/_(zero|two|few|many|one)$/, "_other")) ?? "";
    if (!/\btokens?\b/i.test(source) || /token id|api token|\bcode|native token|NFT|bot token|access token/i.test(source)) continue;
    if (/رمز|رموز/.test(value)) found.push(`${key}: ${value.slice(0, 60)}`);
  }
  expect(found).toEqual([]);
});

/** One line said "Sie", the next one "du". German speaks to people as "du", everywhere. */
it("speaks German to people as du", () => {
  const formal = /\b(Ihnen|Ihrem|Ihren|Ihrer|Ihres)\b|(?<!^|[.!?:…] ?)\bIhre?\b/;
  const found = [...read("de.json")]
    .filter(([, value]) => formal.test(value))
    .map(([key, value]) => `${key}: ${value.slice(0, 60)}`);
  expect(found.slice(0, 40)).toEqual([]);
});

/** French and Dutch jumped between two ways of talking to people. French says "vous", Dutch "je". */
it("speaks French as vous and Dutch as je", () => {
  // An invite one friend sends to another stays between friends.
  const friends = /-moi\b|^Viens |^Bats-toi /;
  const french = /(?<!\p{L})(tu|toi|tes|ta)(?!\p{L})/iu;
  const dutch = /(?<![\d}/] ?)\b([Uu]|[Uu]w|[Uu]we|[Uu]zelf)\b/;
  const found: string[] = [];
  for (const [key, value] of read("fr.json")) if (french.test(value) && !friends.test(value)) found.push(`fr ${key}: ${value.slice(0, 60)}`);
  for (const [key, value] of read("nl.json")) if (value !== "u" && dutch.test(value)) found.push(`nl ${key}: ${value.slice(0, 60)}`);
  expect(found.slice(0, 40)).toEqual([]);
});

/** Spanish and Turkish jumped between "usted" and "tú", "siz" and "sen", often on one page. */
it("speaks Spanish as tú and Turkish as sen", () => {
  const spanish =
    /(?<!\p{L})(ustedes|usted|Ingrese|Introduzca|Elija|Seleccione|Conecte|Inténtelo|Haga|Vuelva|Compruebe|Asegúrese|Abra|Escriba|Confirme|Pruebe|Utilice|Agregue|Añada|Verifique|Pegue|Espere)(?!\p{L})/u;
  const turkish =
    /(?<!\p{L})([Ss]iz|[Ss]izi|[Ss]izin|[Ss]ize|[Ss]izde|[Ss]izden|[Ss]izinle|deneyin|seçin|girin|ekleyin|kullanın|dokunun|tıklayın)(?!\p{L})|(s[ıiuü]n[ıiuü]z|d[ıiuü]n[ıiuü]z)(?!\p{L})/u;
  const words = (value: string) => value.replace(/\{\{.*?\}\}/g, "");
  const found: string[] = [];
  for (const [key, value] of read("es.json")) if (spanish.test(words(value))) found.push(`es ${key}: ${value.slice(0, 60)}`);
  for (const [key, value] of read("tr.json")) if (turkish.test(words(value))) found.push(`tr ${key}: ${value.slice(0, 60)}`);
  expect(found.slice(0, 40)).toEqual([]);
});

/** "2 days left" was "2 days on the left side" in 60 languages. */
it("counts what is left, not what is on the left side", () => {
  const side: Record<string, RegExp> = {
    af: /\blinks\b/, be: /злева/, ca: /esquerra/, de: /\blinks\b/, el: /αριστερ/, es: /izquierd/, fr: /gauche/, id: /\bkiri\b/,
    it: /sinistr/, lt: /kair/, lv: /kreis/, nl: /\blinks\b/, pt: /esquerd/, ru: /слева/, vi: /\btrái\b/,
  };
  const remaining = /\}\}[^.;,]{0,30} left\b(?! side)/;
  const keys = [...read("en.json")].filter(([, value]) => remaining.test(value)).map(([key]) => key);
  expect(keys.length).toBeGreaterThan(5);
  const found: string[] = [];
  for (const [language, word] of Object.entries(side)) {
    const lines = read(`${language}.json`);
    for (const key of keys) if (word.test(lines.get(key) ?? "")) found.push(`${language} ${key}: ${lines.get(key)?.slice(0, 60)}`);
  }
  expect(found).toEqual([]);
});

/**
 * Names and symbols are the same everywhere. "Rift" was a crack in the ground,
 * "Au" (gold) the word "to", "PEPE" pepper and "HUD" skin. Web addresses and
 * paths too: "/editor" was a job title and a web address a sentence.
 */
const NAMES = new Set(
  ("Au Ag Pt Cu HUD NG TSMC ENS EVM ESC DAO DePIN DePin SRT YAML XXL XL XS VHS PEPE kbps DexScreener Solscan Livepeer " +
    "DLive JustWatch BadgeShowcase Chartopia PlayCoins Rift Hive ALT GIF Telegram SSO ETF LinkedIn iPhone OpenCut P/E " +
    "eCPM CTR R&B REC Tx Shorts").split(" "),
);
const ADDRESS = /^(\/(app|editor|docs|api)\b\S*|(?!your)[\w-]+(\.[\w-]+)*\.(com|io|gg))$/;

// Asked for by Turkish readers: PlayCoins has a Turkish name.
const LOCAL_NAMES: Record<string, string> = { "tr.json PlayCoins": "Oyun Jetonları" };

it("keeps names and symbols as they are in every language", () => {
  const english = [...read("en.json")].filter(([, value]) => NAMES.has(value.trim()) || ADDRESS.test(value.trim()));
  const found: string[] = [];
  for (const file of readdirSync(DIR)) {
    if (!FILE.test(file) || file === "en.json") continue;
    const other = read(file);
    for (const [key, value] of english) {
      const here = other.get(key);
      if (here !== undefined && here.trim() !== value.trim() && here !== LOCAL_NAMES[`${file} ${value.trim()}`]) found.push(`${file} ${key}: ${here.slice(0, 40)}`);
    }
  }
  expect(found.slice(0, 40)).toEqual([]);
}, 30_000);
