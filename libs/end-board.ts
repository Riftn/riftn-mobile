/**
 * The leaderboard at the end of a game: the top players, and your own place
 * when it is further down. The same as riftn.com's src/lib/after-run.ts.
 */
import type { TFunction } from 'i18next';
import { afterRun, arcadeBoards } from '../services/games.service';
import { getAccountSummaries, type AccountSummary } from '../services/user.service';
import { formatCount } from './format-count';
import { fetchArenaBoard, type ArenaBoardRow } from './arena-session';
import { fetchChessLadder } from './chess-ladder';

const TOP = 5;
const HEADINGS = { time: 'arcade.mostTime', wins: 'arcade.mostWins', metres: 'arcade.bestScore', points: 'arcade.bestScore', rating: 'arcade.topOnline', kills: 'arcade.topOnline' } as const;
/** Ranked by their matches against other people. A game against the computer doesn't count there. */
export const ONLINE_GAMES: readonly string[] = ['kings-gambit', 'claude-of-duty'];

export interface EndRow {
  rank: number;
  player: AccountSummary;
  value: string;
  you: boolean;
  /** Not next to the row above it. */
  apart: boolean;
}

async function onlineBoard(game: string, wallet: string | null) {
  if (game === 'kings-gambit') {
    const rows = (await fetchChessLadder(100)).map((row, i) => ({ rank: i + 1, total: row.rating, player: { address: row.wallet } as AccountSummary }));
    return { unit: 'rating' as const, rows, you: rows.find(row => row.player.address.toLowerCase() === wallet) ?? null };
  }
  const { top, me } = await fetchArenaBoard();
  const line = (row: ArenaBoardRow, rank: number) => ({
    rank, total: row.kills, player: { address: row.address ?? '', username: row.username, displayName: row.name, avatarImageUrl: row.avatarImageUrl } as AccountSummary,
  });
  return { unit: 'kills' as const, rows: top.map((row, i) => line(row, row.rank ?? i + 1)), you: me?.rank ? line(me, me.rank) : null };
}

/** Null when nobody is on the board yet. */
export async function endBoard(t: TFunction, game: string, wallet: string | null, scores?: number[]) {
  const board = ONLINE_GAMES.includes(game) ? await onlineBoard(game, wallet) : wallet ? await afterRun(game, scores) : { ...(await arcadeBoards())[game], you: null };
  const top = board.rows.slice(0, TOP);
  const shown = board.you && board.you.rank > TOP ? [...top, board.you] : top;
  if (!shown.length) return null;
  const people = new Map((await getAccountSummaries(shown.map(row => row.player.address)).catch(() => []))
    .map(one => [one.address.toLowerCase(), one] as const));
  const value = (total: number) => {
    if (board.unit !== 'time') {
      const count = total > 999_999 ? formatCount(total) : String(total).replace(/\B(?=(\d{3})+$)/g, ',');
      return board.unit === 'metres' ? t('arcade.metres', { shown: count }) : board.unit === 'kills' ? t('arcade.online.kills', { count: total, shown: count }) : count;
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
