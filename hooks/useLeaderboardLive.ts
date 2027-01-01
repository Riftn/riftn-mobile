import { useCallback, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { io } from 'socket.io-client';
import env from '../config/env';

/** How often an open leaderboard re-reads itself when no signal arrives. */
export const LEADERBOARD_POLL_MS = 60_000;

/**
 * While the leaderboard screen is focused: re-read the board every minute,
 * and straight away when the API says a board just changed (a tip or a
 * follow). Both stop when the screen loses focus.
 */
export function useLeaderboardLive(onChanged: (sorts: string[] | null) => void) {
  const handler = useRef(onChanged);
  handler.current = onChanged;

  useFocusEffect(
    useCallback(() => {
      const base = (env.WEBSOCKET_URL || 'https://api.dehub.io').replace(/\/socket\.io\/?$/i, '');
      const socket = io(`${base}/leaderboard`, {
        transports: ['websocket'],
        reconnection: true,
        reconnectionDelay: 2_000,
        reconnectionDelayMax: 10_000,
      });
      socket.on('leaderboard:changed', (payload: { sorts?: string[] }) => {
        if (payload?.sorts?.length) handler.current(payload.sorts);
      });
      const poll = setInterval(() => handler.current(null), LEADERBOARD_POLL_MS);
      return () => {
        clearInterval(poll);
        socket.disconnect();
      };
    }, []),
  );
}
