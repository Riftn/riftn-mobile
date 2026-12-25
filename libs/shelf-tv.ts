/**
 * Live TV as the activity bar sees it: the channel most people are watching,
 * with the number Botflix TV itself shows. Same as web src/lib/shelf-tv.ts.
 */
export interface ShelfTv {
  id: string;
  name: string;
  streamUrl: string;
  /** People watching now, or null when nobody said. */
  watching: number | null;
}

/** On air around the clock, so it stays up when the number can't be read. */
const BOTFLIX_TV: ShelfTv = { id: 'ch-ol0xlx', name: 'Botflix TV', streamUrl: 'https://hls.botflix.tv/tv/index.m3u8', watching: null };
export const TV_FACE = 'https://riftn.com/botflix/face-v1.webp';
export const TV_SCENE = 'https://riftn.com/botflix/scene-v1.webp';
export const tvKey = (id: string) => 'tv:' + id;
export const tvPath = (id: string) => '/tv?c=' + encodeURIComponent(id);

export function shelfTv(answer: Partial<ShelfTv> | null | undefined): ShelfTv {
  if (!answer?.id || !answer.name || !answer.streamUrl) return BOTFLIX_TV;
  const { id, name, streamUrl, watching } = answer;
  return { id, name, streamUrl, watching: watching && watching > 0 ? watching : null };
}
