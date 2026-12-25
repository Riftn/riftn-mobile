/** One piece of a web address in plain letters. One that can't be decoded (a stray %) stays as written. */
export function decodePart(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}
