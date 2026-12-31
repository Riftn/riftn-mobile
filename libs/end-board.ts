/**
 * The leaderboard at the end of a game: the top players, and your own place
 * when it is further down. The same as riftn.com's src/lib/after-run.ts.
 */
import type { TFunction } from 'i18next';
import { afterRun, arcadeBoards } from '../services/games.service';
import { getAccountSummaries, type AccountSummary } from '../services/user.service';
import { formatCount } from './format-count';

const TOP = 5;
const HEADINGS = { time: 'arcade.mostTime', wins: 'arcade.mostWins', metres: 'arcade.bestScore', points: 'arcade.bestScore' } as const;

export interface EndRow {
  rank: number;
  player: AccountSummary;
  value: string;
  you: boolean;
  /** Not next to the row above it. */
  apart: boolean;
}

/** Null when nobody is on the board yet. */
export async function endBoard(t: TFunction, game: string, wallet: string | null, scores?: number[]) {
  const board = wallet ? await afterRun(game, scores) : { ...(await arcadeBoards())[game], you: null };
  const top = board.rows.slice(0, TOP);
  const shown = board.you && board.you.rank > TOP ? [...top, board.you] : top;
  if (!shown.length) return null;
  const people = new Map((await getAccountSummaries(shown.map(row => row.player.address)).catch(() => []))
    .map(one => [one.address.toLowerCase(), one] as const));
  const value = (total: number) => {
    if (board.unit !== 'time') {
      const count = total > 999_999 ? formatCount(total) : String(total).replace(/\B(?=(\d{3})+$)/g, ',');
      return board.unit === 'metres' ? t('arcade.metres', { shown: count }) : count;
    }
    const minutes = Math.max(1, Math.floor(total / 60_000)), h = Math.floor(minutes / 60), m = minutes % 60;
    return h ? t('leaderboard.liveHours', { h: formatCount(h), m }) : t('leaderboard.liveMinutes', { m });
  };
  return {
    title: t(HEADINGS[board.unit]),
    rows: shown.map(({ rank, player, total }): EndRow => ({
      rank, player: { ...player, ...people.get(player.address.toLowerCase()) }, value: value(total),
      you: player.address.toLowerCase() === wallet, apart: rank > TOP + 1,
    })),
  };
}
