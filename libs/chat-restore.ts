/**
 * The words of a line that could not be sent go back in the box, unless
 * something new is being typed there. Several lines can be on their way at
 * once, so lines that fail together come back together instead of the last
 * one winning.
 */
export function createChatRestorer() {
  let restored: string | null = null;
  return (current: string, failed: string): string => {
    const empty = !current.trim();
    if (!empty && current !== restored) return current;
    restored = empty ? failed : `${current.trimEnd()} ${failed.trimStart()}`;
    return restored;
  };
}
