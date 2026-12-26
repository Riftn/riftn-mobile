/**
 * A tab or button name used in the middle of a sentence: "No posts here yet",
 * not "No Posts here yet". German keeps the capital of its nouns, and short
 * names in capitals (NFT, TV) stay as they are.
 */
export function inSentence(name: string, language = 'en'): string {
  if (language.startsWith('de') || name === name.toUpperCase()) return name;
  return name.toLocaleLowerCase(language);
}
