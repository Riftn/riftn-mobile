import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { stillPlaying } from '../services/games.service';

/** Ranked by time played on the Arcade leaderboard. The server and riftn.com keep the same list. */
export const TIMED_GAMES = [
  'barca', 'home-for-christmas', 'smashed', 'faultline', 'tide-crown', 'gods-eye', 'trenchstar', 'jungle-trail', 'splurge',
];
const EVERY_MS = 30_000;

/**
 * Says "still playing" twice a minute while a game is on screen, for the games
 * that are ranked by time. The server does the counting.
 */
export function useArcadeTime(slug: string | undefined, playing: boolean) {
  const focused = useIsFocused();
  const game = playing && focused && slug && TIMED_GAMES.includes(slug) ? slug : null;
  useEffect(() => {
    if (!game) return;
    const say = () => { if (AppState.currentState === 'active') void stillPlaying(game).catch(() => undefined); };
    say();
    const timer = setInterval(say, EVERY_MS);
    return () => { clearInterval(timer); say(); };
  }, [game]);
}
