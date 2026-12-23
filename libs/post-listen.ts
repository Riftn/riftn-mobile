import { useEffect, useState } from 'react';

type Reading = { text: string };
let open: ((reading: Reading) => void) | undefined;

export function listenToPost(text: string) {
  open?.({ text });
}

// One player owns speech even when the feed recycles the card that opened it.
export function usePostReading(account?: string | null) {
  const [reading, setReading] = useState<Reading | null>(null);
  useEffect(() => {
    open = setReading;
    setReading(null);
    return () => { open = undefined; };
  }, [account]);
  return { reading, setReading };
}

// Keep translation requests within the service limit, breaking at words.
export function readingChunks(text: string, limit = 4000): string[] {
  const chunks: string[] = [];
  let rest = text.trim();
  while (rest.length > limit) {
    const space = rest.lastIndexOf(' ', limit);
    const cut = space > limit / 2 ? space : limit;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  if (rest) chunks.push(rest);
  return chunks;
}
