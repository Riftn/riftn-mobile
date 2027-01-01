/**
 * How wide a word tag on a face comes out, near enough to catch one that does
 * not fit: Manrope 800 at 10px, plus 5px at each end. Used by the tests.
 * The website has the same file.
 */
/** A face is 52px and the next one starts 6px on. */
export const TAG_MAX = 54;

/** Letters by how wide they are. Accents add nothing. */
const LETTERS: Record<string, string> = {
  2.0: " ",
  2.8: "·",
  3.0: "IijlıΙјіІ",
  3.2: ".",
  3.9: "f",
  4.1: "rł",
  4.2: "-ι",
  4.4: "t",
  4.8: "гґ",
  5.1: "JЈ",
  5.2: "εз",
  5.3: "Fζ",
  5.4: "Lzт",
  5.5: "ksΓκГк",
  5.6: "xŁτχхҐ",
  5.7: "vyγνвуү",
  5.8: "acξςасьэє",
  5.9: "EΕλЕчяһ",
  6.0: "б",
  6.1: "TeəΤТеъ",
  6.2: "bdgpqđβилпрџ",
  6.3: "YoøΣΥαδουноөҮ",
  6.4: "BhnuŋΒηВУђћ",
  6.5: "PVΛΡμρσБРд",
  6.6: "Ьц",
  6.7: "KRSXΚΧЗКХЪЯ",
  6.8: "AZΑΔΖπА",
  6.9: "ЧЂЋ",
  7.0: "θ",
  7.1: "DĐ",
  7.2: "ЭЄ",
  7.3: "HNUΗΝΞΠИЛНПм",
  7.4: "G",
  7.5: "CΦψСФ",
  7.6: "OQØΘΟΩφДОЦфы",
  7.7: "Ψ",
  7.8: "ЏӨ",
  7.9: "жщ",
  8.0: "ш",
  8.1: "wω",
  8.4: "њ",
  8.6: "MΜМљ",
  8.7: "ю",
  9.0: "Ы",
  9.2: "mЖ",
  9.6: "ШЮ",
  9.8: "Щ",
  9.9: "W",
  11.0: "Љ",
  11.2: "Њ",
};
const widths = new Map(Object.entries(LETTERS).flatMap(([width, letters]) => [...letters].map(letter => [letter, Number(width)] as const)));
/** Other alphabets come from the phone's own fonts: a fair width for one letter. */
const SCRIPTS: [RegExp, number][] = [
  [/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー]/u, 10],
  [/[\p{Script=Sinhala}\p{Script=Myanmar}]/u, 8.2],
  [/[\p{Script=Ethiopic}\p{Script=Oriya}]/u, 7.5],
  [/[\p{Script=Armenian}\p{Script=Georgian}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}]/u, 7.2],
  [/[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gujarati}\p{Script=Gurmukhi}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}]/u, 6],
];

export function tagWidth(word: string) {
  const text = [...word.normalize('NFC').replace(/[\p{Mn}\p{Cf}]/gu, '')];
  return 10 + text.reduce((sum, letter) => sum + (widths.get(letter.normalize('NFD')[0]) ?? SCRIPTS.find(([script]) => script.test(letter))?.[1] ?? 6.5), 0);
}
