import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { queryClient } from '../config/queryClient';
import { useAuthActions, useUser } from '../context/AuthContext';
import { useWebSocketApi } from '../context/WebSocketContext';
import { createLogger } from '../libs/logger';
import { unreadTotal } from '../libs/notifications-cache';
import { dmActions } from '../store/dm.store';
import { PUBLIC_CHAT_ID, publicChatReadKey } from './usePublicChatReadSync';

const log = createLogger('AccountSync');
/** Coming back to the app re-reads the bell at most this often. */
const RETURN_GAP_MS = 30_000;

/**
 * Read on the computer, read on the phone. The server pings every open device
 * of an account when a notification arrives or is read (`notification`) and
 * when a chat is read (`accountSync`), so the numbers here follow at once
 * instead of at the next app start. Mounted once.
 */
export function useAccountSync() {
  const user = useUser();
  const account = String(user?.walletAddress || user?.address || '').toLowerCase();
  const { on } = useWebSocketApi();
  const { patchUser } = useAuthActions();
  const patchUserRef = useRef(patchUser);
  patchUserRef.current = patchUser;

  useEffect(() => {
    if (!account) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastAt = Date.now();
    const recount = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        lastAt = Date.now();
        try {
          const count = await unreadTotal(account);
          if (live && count !== null) await patchUserRef.current({ notificationCount: count });
        } catch (error) {
          log.warn('unread count', error);
        }
      }, 600);
    };
    const offs = [
      on('notification', recount),
      on('accountSync', (sync?: { what?: string; chatId?: string }) => {
        if (sync?.what !== 'chatRead' || !sync.chatId) return;
        if (sync.chatId === PUBLIC_CHAT_ID) void queryClient.invalidateQueries({ queryKey: publicChatReadKey(account) });
        else dmActions.clearUnread(sync.chatId);
      }),
    ];
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active' && Date.now() - lastAt > RETURN_GAP_MS) recount();
    });
    return () => {
      live = false;
      clearTimeout(timer);
      offs.forEach((off) => off());
      app.remove();
    };
  }, [account, on]);
}
