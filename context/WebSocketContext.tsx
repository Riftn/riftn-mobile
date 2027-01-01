import { createForegroundReconnect } from '../libs/foreground-reconnect';
import React, { createContext, useContext, useEffect, useMemo, useRef, useCallback, useState } from 'react';
import { useUser } from './AuthContext';
import { notConnectedError, WebSocketClient } from '../services/ws/socket-client';
import env from '../config/env';
import { AppState, Platform } from 'react-native';
import { getAuthToken as readStoredAuthToken } from '../libs/auth.utils';
import { tokenRefreshManager } from '../libs/token-refresh';
import { createLogger } from '../libs/logger';
import { DMSocketEvent, DMSocketEventSet } from '../services/enums/dm-socket-events.enum';
import { bindSocketEvents } from '../libs/socket-events';

/** How long a message waits for chat to come back before it counts as not sent. */
const DM_READY_TIMEOUT_MS = 12_000;

/**
 * Connection state. Changes on every connect and disconnect of either
 * namespace — which on Android is every trip through the background, since
 * the sockets detach there and reconnect on return.
 */
export interface WebSocketStatus {
  /**
   * Either namespace is up. Useful for a spinner, useless for anything that
   * has to be in a room: the DM socket being alive says nothing about the core
   * one, and this stays true right through a core reconnect.
   */
  connected: boolean;
  /**
   * The core namespace specifically — the one that carries livestream rooms,
   * reactions and gifts.
   */
  coreConnected: boolean;
  /**
   * Bumped every time the core socket comes up, first connection included.
   *
   * A socket.io room belongs to one connection, so every reconnect drops the
   * app out of every room it had joined and each one has to be re-emitted.
   * Anything that joins a room keys its "already sent" bookkeeping on this and
   * lists it as an effect dependency; a boolean cannot carry that, because a
   * reconnect leaves it true the whole way through.
   */
  connectionEpoch: number;
}

/**
 * The socket API. Every function here is identity-stable for the life of the
 * provider, so a consumer that only sends and subscribes never re-renders for
 * a connection change — and an effect that binds handlers through `on` binds
 * them once. Subscriptions made before the sockets exist (signed out, or
 * before auth resolves) are held and attached when they come up.
 */
export interface WebSocketApi {
  emit: (event: string, payload?: any, ack?: (resp?: any, err?: any) => void) => void;
  emitAuthed: (event: string, payload?: any, ack?: (resp?: any, err?: any) => void) => void;
  on: (event: string, handler: (data: any) => void) => () => void;
  off: (event: string, handler: (data: any) => void) => void;
  /**
   * Point-in-time read of the core namespace, for a handler that only needs
   * to know at the moment it fires — a tap that sends a reaction — without the
   * component subscribing to the status for the rest of its life.
   */
  isCoreConnected: () => boolean;
  /**
   * Resolves once chat is up for this account, rejects if it can't be reached
   * in time or somebody else is signed in by then.
   */
  whenDmReady: (address: string, timeoutMs?: number) => Promise<void>;
  /** Recover an open thread after the DM transport reconnects. */
  onDmReconnect: (listener: () => void) => () => void;
  /** Direct access to the underlying client for advanced use-cases (avoid in generic UI code) */
  client?: WebSocketClient | null;
}

type WebSocketContextValue = WebSocketStatus & WebSocketApi;

// Two contexts, one provider. The value used to be a single object holding
// both halves, so every consumer of `emit`/`on` — every mounted feed card among
// them — re-rendered on each connect and disconnect, and effects keyed on the
// whole object tore down and re-bound all their handlers each time.
const WebSocketApiContext = createContext<WebSocketApi | null>(null);
const WebSocketStatusContext = createContext<WebSocketStatus | null>(null);

export const WebSocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const log = useMemo(() => createLogger('WebSocketContext'), []);
  const user = useUser();
  // Keep latest user in a ref so getters always read current values
  const userRef = useRef<any>(user);
  useEffect(() => { userRef.current = user; }, [user]);
  // Keep latest token from SecureStore
  const tokenRef = useRef<string | null>(null);
  const refreshTokenFromStore = useCallback(async () => {
    try {
      const tk = await readStoredAuthToken();
      tokenRef.current = tk || null;
    } catch {
      tokenRef.current = null;
    }
  }, []);
  // Stable getters (no deps) that read from ref; the socket will call these at reconnect/build time
  const getAuthToken = useCallback(() => tokenRef.current, []);
  const getAddress = useCallback(() => {
    const u = userRef.current;
    return u ? ((u as any)?.walletAddress || (u as any)?.address || null) : null;
  }, []);
  const clientRef = useRef<WebSocketClient | null>(null);
  const dmClientRef = useRef<WebSocketClient | null>(null);
  // Load the token first, then move both sockets to it. Reconnecting before the
  // token is read opens chat as the previous account, or as nobody.
  const accountRef = useRef<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const account = getAddress();
    if (accountRef.current !== account) {
      accountRef.current = account;
      tokenRef.current = null;
      // Nothing may go out on the previous account's chat meanwhile.
      dmClientRef.current?.detach();
    }
    (async () => {
      await refreshTokenFromStore();
      if (cancelled) return;
      clientRef.current?.updateAuth();
      dmClientRef.current?.updateAuth();
      if (AppState.currentState !== 'background') dmClientRef.current?.connect();
    })();
    return () => { cancelled = true; };
  }, [user, refreshTokenFromStore, getAddress]);
  // Also refresh token on foreground
  useEffect(() => {
    const sub = AppState.addEventListener('change', async (s) => {
      if (s === 'active') {
        await refreshTokenFromStore();
        clientRef.current?.updateAuth();
        dmClientRef.current?.updateAuth();
      }
    });
    return () => { sub.remove(); };
  }, [refreshTokenFromStore]);
  // Subscribe to token refresh events for immediate WebSocket auth update
  useEffect(() => {
    const unsubscribe = tokenRefreshManager.onTokenRefreshed(async () => {
      await refreshTokenFromStore();
      clientRef.current?.updateAuth();
      dmClientRef.current?.updateAuth();
    });
    return unsubscribe;
  }, [refreshTokenFromStore]);
  const [connected, setConnected] = useState(false);
  const [coreConnected, setCoreConnected] = useState(false);
  const [connectionEpoch, setConnectionEpoch] = useState(0);
  const connectedCoreRef = useRef<boolean>(false);
  const connectedDMRef = useRef<boolean>(false);
  const reconnectListenersRef = useRef<Set<() => void>>(new Set());
  const dmReconnectListenersRef = useRef<Set<() => void>>(new Set());
  // No domain state kept (stream-specific logic removed)

  // ── Subscriptions ─────────────────────────────────────────────────────────
  //
  // Held here rather than handed straight to a client, because the clients no
  // longer exist for the whole life of the provider (see the gate below). A
  // handler registered while signed out would otherwise be dropped on the floor
  // and never re-attach once the sockets came up.
  type Sub = { event: string; handler: (data: any) => void; detach?: () => void };
  const subsRef = useRef<Set<Sub>>(new Set());

  const isDmEvent = useCallback((event: string) => DMSocketEventSet.has(event), []);

  /** Bind one subscription to its namespace. No-op while that client is absent. */
  const attachSub = useCallback((sub: Sub) => {
    const target = isDmEvent(sub.event) ? dmClientRef.current : clientRef.current;
    if (!target) return;
    sub.detach = target.on(sub.event, sub.handler);
  }, [isDmEvent]);

  /** Bind everything that is still waiting for a client. */
  const attachPendingSubs = useCallback(() => {
    subsRef.current.forEach((sub) => {
      if (!sub.detach) attachSub(sub);
    });
  }, [attachSub]);

  // Create the sockets.
  //
  // Gated on having a wallet address. Both sockets used to be constructed with
  // autoConnect on the provider's first render, which is unconditional and sits
  // above the whole app — so a signed-out visitor opened two socket.io
  // connections during boot, competing with the feed's own first requests, and
  // then sat in socket.io's reconnect loop against a server with nothing to say
  // to an unauthenticated client. Nothing this app does over either socket
  // (DMs, calls, live chat, notifications) means anything without an account.
  const hasIdentity = !!getAddress();

  useEffect(() => {
    if (!hasIdentity) return;
    if (!clientRef.current) {
      const baseRaw = env?.WEBSOCKET_URL || 'https://api.dehub.io';
      // Ensure base URL does not already include the socket.io path
      const base = (baseRaw || '').replace(/\/socket\.io\/?$/i, '');
      const url = base.replace(/\/$/, '');
      log.debug('init with URL:', url);
      clientRef.current = new WebSocketClient({
        url,
        getAuthToken,
        getAddress,
        autoConnect: true,
        debug: !!env.DEBUG,
      });
      clientRef.current.on('connect_error', (err: any) => {
        log.warn('connect_error', { url, message: err?.message, stack: err?.stack });
      });
      clientRef.current.on('connected', () => { 
        log.info('connected (core namespace)');
        connectedCoreRef.current = true;
        setConnected(true);
        setCoreConnected(true);
        setConnectionEpoch((n) => n + 1);
        // Notify reconnect listeners
        reconnectListenersRef.current.forEach((fn) => {
          try { fn(); } catch {}
        });
      });
      clientRef.current.on('disconnected', () => { 
        log.info('disconnected (core namespace)');
        connectedCoreRef.current = false;
        setCoreConnected(false);
        setConnected(connectedDMRef.current);
      });
      // No domain event listeners registered.

      // Initialize DM namespace socket
      const dmUrl = `${url}/dm`;
      log.debug('init DM namespace with URL:', dmUrl);
      dmClientRef.current = new WebSocketClient({
        url: dmUrl,
        getAuthToken,
        getAddress,
        requireAuth: true,
        autoConnect: true,
        debug: !!env.DEBUG,
      });
      dmClientRef.current.on('connect_error', (err: any) => {
        log.warn('dm connect_error', { url: dmUrl, message: err?.message, stack: err?.stack });
      });
      dmClientRef.current.on('connected', () => {
        log.info('connected (dm namespace)');
        connectedDMRef.current = true;
        setConnected(true);
        dmReconnectListenersRef.current.forEach((fn) => {
          try { fn(); } catch {}
        });
        reconnectListenersRef.current.forEach((fn) => {
          try { fn(); } catch {}
        });
      });
      dmClientRef.current.on('disconnected', () => {
        log.info('disconnected (dm namespace)');
        connectedDMRef.current = false;
        setConnected(connectedCoreRef.current);
      });
      // Anything that subscribed before sign-in is bound now.
      attachPendingSubs();
    }
  }, [hasIdentity, getAuthToken, getAddress, attachPendingSubs]);

  // Track background timestamp for smart reconnection
  const backgroundTimestampRef = useRef<number | null>(null);
  // Sockets used to stay attached for the whole background stay: every server
  // push still ran JS handlers in a cached process, and on resume the frozen
  // ping-timeout fired at once and forced a handshake on both namespaces
  // anyway. Detach after a short grace instead and reconnect on return.
  const backgroundDisconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const BACKGROUND_DISCONNECT_MS = 20_000;

  // App foreground resume with smart reconnection
  useEffect(() => {
    let active = AppState.currentState === 'active';
    const recovery = createForegroundReconnect(() => {
      try { clientRef.current?.connect(); dmClientRef.current?.connect(); }
      catch (error) { log.error('Failed to reconnect WebSocket on foreground', error); }
    }, () => active && !!getAddress());
    const sub = AppState.addEventListener('change', (s) => {
      active = s === 'active';
      recovery.cancel();
      if (s === 'background' || s === 'inactive') {
        if (backgroundTimestampRef.current == null) backgroundTimestampRef.current = Date.now();
        const detach = () => {
          backgroundDisconnectRef.current = null;
          try {
            clientRef.current?.detach();
            dmClientRef.current?.detach();
          } catch (error) {
            log.error('Failed to detach WebSocket in background', error);
          }
        };
        if (s === 'background' && !backgroundDisconnectRef.current) {
          // Android freezes JS timers the moment the host pauses, so a grace
          // timer there would only fire on resume, after 'active' had already
          // cleared it. Detach at once on Android; iOS keeps the grace.
          if (Platform.OS === 'android') detach();
          else backgroundDisconnectRef.current = setTimeout(detach, BACKGROUND_DISCONNECT_MS);
        }
      } else if (s === 'active') {
        if (backgroundDisconnectRef.current) {
          clearTimeout(backgroundDisconnectRef.current);
          backgroundDisconnectRef.current = null;
        }
        const bgTime = backgroundTimestampRef.current;
        const wasLongBackground = bgTime && (Date.now() - bgTime) > 30000; // 30 seconds

        // If app was in background for a long time, delay reconnection slightly
        // to let other initialization complete first
        const delay = wasLongBackground ? 500 : 0;

        recovery.schedule(delay);
        
        backgroundTimestampRef.current = null;
      }
    });
    return () => {
      active = false;
      sub.remove();
      recovery.cancel();
      if (backgroundDisconnectRef.current) clearTimeout(backgroundDisconnectRef.current);
    };
  }, [log, getAddress]);

  const emit = useCallback((event: string, payload?: any, ack?: (resp?: any, err?: any) => void) => {
    const target = isDmEvent(event) ? dmClientRef.current : clientRef.current;
    if (event === DMSocketEvent.SendMessage && !target) {
      throw notConnectedError();
    }
    target?.emit(event, payload, ack);
  }, [isDmEvent]);

  const whenDmReady = useCallback(async (address: string, timeoutMs = DM_READY_TIMEOUT_MS) => {
    const isTheirs = () => !address || getAddress()?.toLowerCase() === address.toLowerCase();
    if (!dmClientRef.current || !isTheirs()) throw notConnectedError();
    await dmClientRef.current.whenConnected(timeoutMs);
    if (!isTheirs()) throw notConnectedError();
  }, [getAddress]);

  /**
   * Kept as a distinct name because eight DM call sites use it, but it no
   * longer differs from `emit`: the token merge it is named for was commented
   * out and the socket authenticates on the handshake instead. Left as an alias
   * rather than a copy so the two cannot drift.
   */
  const emitAuthed = emit;

  const on = useCallback((event: string, handler: (data: any) => void) => {
    // Routed by namespace, exactly like emit(). This used to subscribe the same
    // handler to BOTH sockets unconditionally, so any event name the two
    // namespaces share delivered twice — one action, two handler calls, which
    // is what a message appearing twice in a thread looks like.
    const sub: Sub = { event, handler };
    subsRef.current.add(sub);
    attachSub(sub);
    return () => {
      try { sub.detach?.(); } catch {}
      subsRef.current.delete(sub);
    };
  }, [attachSub]);

  const off = useCallback((event: string, handler: (data: any) => void) => {
    for (const sub of subsRef.current) {
      if (sub.event !== event || sub.handler !== handler) continue;
      try { sub.detach?.(); } catch {}
      subsRef.current.delete(sub);
    }
  }, []);
  // Lets the upload queue follow its server events without being a component.
  useEffect(() => bindSocketEvents(on), [on]);
  const isCoreConnected = useCallback(() => connectedCoreRef.current, []);
  const onDmReconnect = useCallback((listener: () => void) => {
    dmReconnectListenersRef.current.add(listener);
    return () => { dmReconnectListenersRef.current.delete(listener); };
  }, []);

  // `client` is read off the ref at memo time, as before. It is created once
  // per provider (see the identity gate above), so the api value is rebuilt
  // only when `coreConnected` first flips true after the sockets exist — a
  // single change per session in practice — and stays put through reconnects.
  const clientCreated = coreConnected || !!clientRef.current;
  const api = useMemo<WebSocketApi>(
    () => ({ emit, emitAuthed, on, off, isCoreConnected, onDmReconnect, whenDmReady, client: clientRef.current }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [emit, emitAuthed, on, off, isCoreConnected, onDmReconnect, whenDmReady, clientCreated],
  );
  const status = useMemo<WebSocketStatus>(
    () => ({ connected, coreConnected, connectionEpoch }),
    [connected, coreConnected, connectionEpoch],
  );

  return (
    <WebSocketApiContext.Provider value={api}>
      <WebSocketStatusContext.Provider value={status}>{children}</WebSocketStatusContext.Provider>
    </WebSocketApiContext.Provider>
  );
};

/** Send and subscribe. Stable: never re-renders the caller for a connection change. */
export const useWebSocketApi = (): WebSocketApi => {
  const ctx = useContext(WebSocketApiContext);
  if (!ctx) throw new Error('useWebSocketApi must be used within WebSocketProvider');
  return ctx;
};

/** Connection state. Re-renders the caller on every connect and disconnect. */
export const useWebSocketStatus = (): WebSocketStatus => {
  const ctx = useContext(WebSocketStatusContext);
  if (!ctx) throw new Error('useWebSocketStatus must be used within WebSocketProvider');
  return ctx;
};

/**
 * Both halves. For screens that genuinely need the epoch or the flags at
 * render time — a live room that re-joins on reconnect. Anything that only
 * sends or listens wants `useWebSocketApi` instead.
 */
export const useWebSocket = (): WebSocketContextValue => {
  const api = useWebSocketApi();
  const status = useWebSocketStatus();
  return useMemo(() => ({ ...status, ...api }), [api, status]);
};
