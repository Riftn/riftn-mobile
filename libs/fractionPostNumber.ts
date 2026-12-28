// Keep the existing title or untitled fallback as the primary label.
export function fractionPostNumber(title: string | null | undefined, tokenId: string | number) {
  const id = String(tokenId);
  if (!title?.trim() || !/^\d+$/.test(id)) return null;
  if (title.trim() === id || new RegExp(`[#＃]\\s*${id}(?!\\d)`).test(title)) return null;
  return `#${id}`;
}
