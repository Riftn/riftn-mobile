const nothing = (part: string) => /\d/.test(part) && !/[1-9]/.test(part);

/**
 * "Sent: 3 · Skipped: 0 · Failed: 0" reads "Sent: 3": a line of counts names only what happened.
 * Works on the finished line, so every language keeps its own words. When all of it is zero the line stays whole.
 */
export function dropZeroCounts(line: string): string {
  const open = line.replace(/\s*[(\uFF08]([^()\uFF08\uFF09]*)[)\uFF09]/g, (all, inner: string) => (nothing(inner) && /[^\d\s]/.test(inner) ? '' : all));
  const parts = open.split(/\s*·\s*/);
  const kept = parts.filter((part) => !nothing(part));
  return kept.length === 0 || kept.length === parts.length ? open : kept.join(' · ');
}
