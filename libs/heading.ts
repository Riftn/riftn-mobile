/**
 * The line of an empty page is a heading, and a heading has no full stop.
 * Two sentences keep theirs, and so do "…", "?" and "!".
 */
export function asHeading(text: string): string {
  const line = text.trimEnd();
  if (!/[^.。।۔][.。।۔]$/.test(line)) return text;
  const rest = line.slice(0, -1);
  return /[.!?]\s+\S|[。।۔]\s*\S/.test(rest) ? text : rest;
}
