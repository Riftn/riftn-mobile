import env from '../config/env';
import { IS_SAMSUNG_BUILD } from '../lib/storefront';

export interface TvGame {
  slug: string;
  title: string;
  line: string;
  art: string;
  /** Opens only on riftn.com itself, which the store packages are not. */
  siteOnly?: boolean;
}

/** The list lives with the games, so a new one needs no app update. */
export async function getGames(): Promise<TvGame[]> {
  const res = await fetch(`${env.APP_ORIGIN}/tv-play/games.json`);
  if (!res.ok) throw new Error(`Games ${res.status}`);
  const { games } = (await res.json()) as { games: TvGame[] };
  return games
    .filter((game) => !game.siteOnly || !IS_SAMSUNG_BUILD)
    .map((game) => ({ ...game, art: game.art.startsWith('/') ? `${env.APP_ORIGIN}${game.art}` : game.art }));
}

export const gameUrl = (slug: string) => `${env.APP_ORIGIN}/tv-play/?app=1&game=${encodeURIComponent(slug)}`;

/** What the page says to the app: `ready` once it runs, `exit` to close it. */
export function gameMessage(data: unknown): 'ready' | 'exit' | null {
  let message = data;
  if (typeof data === 'string') {
    try {
      message = JSON.parse(data);
    } catch {
      return null;
    }
  }
  const type = (message as { riftnTv?: unknown } | null)?.riftnTv;
  return type === 'ready' || type === 'exit' ? type : null;
}
