/**
 * ArcadeGameScreen
 * ================
 * One game, the whole screen, nothing else. The native counterpart of the web
 * ArcadeGamePage (/arcade/:slug).
 *
 * Everything game-specific — the URL, the boot shape, the copy — comes from
 * `config/arcade-games`. This screen knows how to host a game and nothing
 * about any particular one.
 *
 * THE TWO postMessage BRIDGES, AND WHY ONLY ONE OF THEM WORKS
 * -----------------------------------------------------------
 * Every vendored game has two channels back to its host, both `postMessage` to
 * `parent`. A WebView loads the game as a TOP-LEVEL document, so
 * `window.parent === window` and both are delivered to the game's own window.
 * What separates them is whether the page bothers to send at all:
 *
 *   - READINESS still fires. Those scripts call `parent.postMessage`
 *     unconditionally, so the message is dispatched and merely lands nowhere.
 *     READY_BRIDGE below injects the listener that was missing and forwards it
 *     on — which is what lets the boot readout tell a 25-60 second procedural
 *     bake apart from a crash, on the two games that render black throughout.
 *   - EXIT never fires. That control is *built* only when
 *     `window.parent !== window`, because it exists to solve a problem this
 *     screen does not have: a click cannot be aimed at host chrome layered over
 *     an iframe holding a pointer lock. Here it is never created, so there is
 *     nothing to listen for and deliberately no listener.
 *
 * WHY THIS DRAWS ITS OWN EXIT
 * ---------------------------
 * Which follows from the above: the in-game way out does not exist here. Nor
 * can it be a swipe — these games are driven by drag, so a horizontal drag
 * belongs to the game and the stack's edge-swipe cannot be relied on. Hence a
 * real, always-visible control rather than one that fades out: on iOS it would
 * otherwise be the only exit, and a hidden only-exit is a trap.
 */
import { saveGameFrame } from '../libs/arcade-live';
import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, StatusBar, AppState, Alert } from "react-native";
import Animated, { FadeOut } from "react-native-reanimated";
import { WebView } from "react-native-webview";
import { Image } from "expo-image";
import type { WebViewMessageEvent, WebViewNavigation } from "react-native-webview";
import { useNavigation, useRoute } from "@react-navigation/native";
import { Trans, useTranslation } from "react-i18next";
import * as ScreenOrientation from "expo-screen-orientation";
import Icon from "../components/ui/Icon";
import { TrenchstarIcon } from "../components/trenchstar/TrenchstarIcon";
import { ScreenNames } from "../navigation/ScreenNames";
import { getArcadeGame } from "../config/arcade-games";
import { ArenaLobby } from "../components/games/ArenaLobby";
import { GameVoiceBar } from "../components/games/GameVoiceBar";
import { gameVoice, type VoiceRoster, type VoiceVolumes } from "../libs/game-voice";
import { cleanRoomCode, onlineLink, useArenaSession, type ArenaChoice } from "../libs/arena-session";
import { openInApp } from "../libs/links.utils";
// Games are served from dehub.io (see config/arcade-games.ts), not riftn.com.
const WEBSITE_LINK = "https://dehub.io";
// dehub.io answers some game pages with a 301 to riftn.com, so the document
// that actually loads (and posts to this screen) can be on either host.
const GAME_ORIGINS = [WEBSITE_LINK, "https://riftn.com", "https://www.riftn.com"];
import { colors } from "../theme/colors";
import { useAuth } from "../context/AuthContext";
import { afterRun } from '../services/games.service';
import { endBoard, ONLINE_GAMES } from '../libs/end-board';
import { premiumMarkUrl } from '../libs/premiumTick';
import { getPremiumAmong } from '../services/premium.service';
import { getAvatarUrl, getBadgeName } from '../libs/misc';
import { personName } from '../libs/person-name';
import { useArcadeTime } from "../hooks/useArcadeTime";
import { useKidsModeLock } from "../hooks/useKidsModeLock";
import { getAuthToken } from "../libs/auth.utils";
import { parsePresenceRequest } from "../libs/map-presence";
import env from "../config/env";
import EmptyArt from "../components/ui/EmptyArt";

const MAP_PRESENCE_ENDPOINT = `${env.SUPABASE_URL}/functions/v1/map-presence`;
/** One decimal place of a degree, about 10 km. */
const roundCoord = (value: unknown) => Math.round(Number(value) * 10) / 10;

/** Nothing below this is reported: an opening 0% reads as "did not start". */
const FLOOR = 2;
/** The curve's ceiling. Only the load event gets past it. */
const CEILING = 99;
/** Refresh interval. Fast enough to look live, cheap enough to ignore. */
const STEP_MS = 120;
/** How long 100% stays up once ready, so the fill visibly lands. */
const SETTLE_MS = 320;
/**
 * Hard ceiling on the boot readout, in ms.
 *
 * The panel is retired by `onLoadEnd` for a game with no readiness bridge, and
 * by the bridge itself for the two that have one. Neither is guaranteed: a
 * request can stall behind a captive portal, and a bridge can go stale on a
 * re-vendor — and a progress bar with no way to end is worse than no bar. Well
 * past the slowest boot measured, which is Riftoff's procedural bake.
 */
const BOOT_CAP_MS = 180000;

/**
 * Injected into every game, and the reason the boot readout can be honest.
 *
 * The vendored pages report readiness with `parent.postMessage`. That was
 * written for the web arcade, where the game is an iframe and `parent` is the
 * host — but a WebView loads the game as the TOP-LEVEL document, so
 * `parent === window` and the announcement is delivered to the game's own
 * window, where nothing was listening. This adds the listener and hands the
 * message on to React Native, which is a hop the page has no other way to make.
 *
 * Only messages carrying a `source` are forwarded, so the channel stays as
 * narrow as the one the host listens on and cannot be widened by anything else
 * the page happens to post at itself. Messages this screen posted INTO the page
 * (`war-host` and `street-slayer-host`, the online match feeds) land on the same window, so they are
 * left out rather than sent straight back.
 *
 * The trailing `true;` is required rather than stylistic: react-native-webview
 * warns when injected script evaluates to a non-primitive, and on iOS the
 * completion value of the last statement is what gets marshalled back.
 */
const READY_BRIDGE = `
(function () {
  if (window.__dehubReadyBridge) return;
  window.__dehubReadyBridge = true;
  window.addEventListener('message', function (e) {
    try {
      // Only the game's own page. A site it shows inside itself has no say here.
      if (e.source !== window) return;
      var d = e.data;
      if (!d || !d.source || d.source === 'war-host' || d.source === 'street-slayer-host' || d.source === 'chartopia-host') return;
      window.ReactNativeWebView.postMessage(JSON.stringify(d));
    } catch (err) {}
  });
})();
true;
`;

const PRESENCE_BRIDGE = `
(function () {
  if (window.__dehubPresenceBridge) return;
  window.__dehubPresenceBridge = true;
  window.addEventListener('gev:presence-request', function (event) {
    var request = event.detail;
    if (!request || request.source !== 'gods-eye-view') return;
    if (request.type === 'presence-remove-requested' || request.latitude !== undefined) {
      window.ReactNativeWebView.postMessage(JSON.stringify(request));
      return;
    }
    var fail = function () {
      window.ReactNativeWebView.postMessage(JSON.stringify({ source: 'gods-eye-view', type: 'presence-location-error', requestId: request.requestId }));
    };
    if (!navigator.geolocation) {
      fail();
      return;
    }
    navigator.geolocation.getCurrentPosition(function (position) {
      window.ReactNativeWebView.postMessage(JSON.stringify({
        source: 'gods-eye-view', type: 'presence-place-requested', requestId: request.requestId,
        latitude: position.coords.latitude, longitude: position.coords.longitude
      }));
    }, function () {
      fail();
    }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 });
  });
})();
true;
`;

/**
 * A percentage readout for the game's boot.
 *
 * The number is MODELLED, not measured: an exponential approach that is fastest
 * at the start, always moving, and clamped below 100 so it can never claim to
 * be finished over a game that has not started. `bootTauMs` is the curve's time
 * constant — progress passes 63% at tau, 86% at 2x.
 *
 * King's Gambit has a real loading screen of its own that counts figures as
 * they land, which is better than anything modelled from out here. So this only
 * has to cover the gap before the WebView's first paint, and it is retired at
 * `onLoadEnd` rather than left to run behind a game already showing its own
 * progress. Kept deliberately short (tau 6s in the registry) for that reason.
 */
function useBootProgress(ready: boolean, tauMs: number | null) {
  const [pct, setPct] = useState(FLOOR);
  const [showBoot, setShowBoot] = useState(true);
  // One start stamp for the life of the overlay. Deriving it from state would
  // restart the curve on every re-render.
  const startedRef = useRef(0);
  if (startedRef.current === 0) startedRef.current = Date.now();

  useEffect(() => {
    if (ready || tauMs === null) return;
    const id = setInterval(() => {
      const t = Date.now() - startedRef.current;
      const eased = 1 - Math.exp(-t / tauMs);
      const next = Math.min(CEILING, Math.max(FLOOR, Math.round(eased * 100)));
      // Guarded rather than assigned: a backgrounded app must never walk the
      // number backwards when it wakes.
      setPct((prev) => (next > prev ? next : prev));
    }, STEP_MS);
    return () => clearInterval(id);
  }, [ready, tauMs]);

  useEffect(() => {
    if (!ready || tauMs === null) return;
    setPct(100);
    // The fill is mid-transition when this fires, so the panel stays put long
    // enough for it to arrive. Without the hold the readout vanishes at 90-odd
    // percent and the load looks abandoned rather than finished.
    const id = setTimeout(() => setShowBoot(false), SETTLE_MS);
    return () => clearTimeout(id);
  }, [ready, tauMs]);

  return { pct, showBoot: tauMs !== null && showBoot, dismiss: useCallback(() => setShowBoot(false), []) };
}

const NotInTheArcade = ({ slug, onBack }: { slug?: string; onBack: () => void }) => {
  const { t } = useTranslation();
  return (
    <View style={styles.panel}>
      <EmptyArt icon="arcade" />
      <Text style={styles.panelBody}>
        <Trans i18nKey="arcade.noGameCalled" values={{ slug }} components={{ slug: <Text style={styles.panelSlug} /> }} />
      </Text>
      <Pressable onPress={onBack} style={styles.panelButton}>
        <Text style={styles.panelButtonLabel}>{t("arcade.seeWhatIsHere")}</Text>
      </Pressable>
    </View>
  );
};

const ArcadeGameScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const slug: string | undefined = route.params?.slug;
  const game = getArcadeGame(slug);
  const riftoff = game?.slug === 'claude-of-duty';
  const webRef = useRef<WebView>(null);
  const { user, isSignedIn, requireAuth } = useAuth();

  // Online play, for the one game that has it. The player picks a way in on
  // the lobby; the WebView is only mounted once that is settled, because the
  // room's seed is part of the game's address and a new address restarts a
  // boot that takes the better part of a minute.
  const online = game?.online === true;
  const invitedTo = online ? cleanRoomCode(route.params?.room) : null;
  const [arenaChoice, setArenaChoice] = useState<ArenaChoice | null>(null);
  const [solo, setSolo] = useState(false);
  const [entered, setEntered] = useState(false);
  const link = onlineLink(game?.onlineKind);
  const arena = useArenaSession(webRef, online ? arenaChoice : null, link);
  // A private room its host just made waits on the invite panel; every other
  // way in goes straight to the game.
  const hostingRoom = arenaChoice?.mode === 'private' && !arenaChoice.code && !invitedTo;
  const inLobby = online && !solo && !(arena.room && (entered || !hostingRoom));
  const arenaSeed = arena.room?.seed ?? null;

  const kids = useKidsModeLock();
  const gameUrl = React.useMemo(() => {
    // No talking and no strangers in Kids Mode: the game leaves both out itself.
    if (slug === 'smashed' && kids && game) return `${game.url}&kids=1`;
    if (game?.online) {
      // The game shows its own name on its pause menu; it is handed the listing's.
      const named = `${game.url}${game.url.includes('?') ? '&' : '?'}title=${encodeURIComponent(game.title)}`;
      return arenaSeed !== null && !solo ? `${named}&mp=1&seed=${arenaSeed}` : named;
    }
    if (!game || slug !== 'trenchstar') return game?.manual && route.params?.manual ? `${game.url}#manual` : game?.url;
    const query = ['room', 'symbol', 'lobby'].filter(key => typeof route.params?.[key] === 'string')
      .map(key => `${key}=${encodeURIComponent(route.params[key])}`).join('&');
    return `${game.url}${query ? '&' + query : ''}`;
  }, [game, slug, route.params, arenaSeed, solo, kids]);
  const presenceBusy = useRef(false);
  const presenceLifetime = useRef(new AbortController());
  useEffect(() => {
    const lifetime = new AbortController();
    presenceLifetime.current = lifetime;
    return () => lifetime.abort();
  }, [user?.walletAddress, slug]);

  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  /**
   * A non-fatal complaint from inside the game, shown under the bar.
   *
   * Deliberately not the same thing as `failed`: that replaces the game with a
   * panel and is for a document that never loaded. These engines report the odd
   * throw on the way up and then carry on — the chess build's whole asset story
   * is built around surviving exactly that — so this says what happened without
   * taking the game away from someone who can still play it.
   */
  const [fault, setFault] = useState("");
  // Bumped by Retry to remount the WebView from scratch.
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setFailed(false);
    setReady(false);
    setFault("");
    setAttempt((n) => n + 1);
  }, []);
  const { pct, showBoot, dismiss } = useBootProgress(ready || failed || inLobby, game?.bootTauMs ?? null);

  // react-native-webview never pauses the Android WebView on host pause, so a
  // backgrounded game kept its own loop, WebAudio and GL burning CPU in a
  // cached process. There is no pause API, so unmount it while backgrounded
  // and let it reload on return.
  const [suspended, setSuspended] = useState(false);

  useArcadeTime(slug, isSignedIn && !inLobby && !failed && !suspended);

  // Voice: Riftoff and Street Slayer get it over this screen's socket
  // (libs/arena-session); Chartopia's page hands it over (onFrameMessage).
  const voiceGame = (online || slug === 'trenchstar') && !solo;
  useEffect(() => {
    gameVoice.setWallet(user?.walletAddress || user?.address || null);
  }, [user?.walletAddress, user?.address]);
  useEffect(() => () => gameVoice.roster(null), []);
  useEffect(() => {
    if (slug !== 'trenchstar') return;
    let last = '';
    const syncSpeakers = () => {
      const state = gameVoice.getState();
      const uids = state.people.filter(p => p.here && p.speaking && !p.muted && p.gain > 0.02).map(p => p.uid);
      const message = { source: 'chartopia-speakers', uids, self: state.live && state.speaking };
      const payload = JSON.stringify(message);
      if (last === payload) return;
      last = payload;
      webRef.current?.injectJavaScript(`window.postMessage(${payload}, location.origin);true;`);
    };
    return gameVoice.subscribe(syncSpeakers);
  }, [slug]);
  useEffect(() => {
    const lockTradingWallet = () => {
      if (slug === 'trenchstar') {
        webRef.current?.injectJavaScript("window.dispatchEvent(new Event('trenchstar:wallet-lock')); true;");
      }
    };
    const sub = AppState.addEventListener("change", (state) => {
      // Lock device-local trading keys as soon as the app loses focus,
      // including the iOS app switcher before the WebView is unmounted.
      if (state !== 'active') lockTradingWallet();
      setSuspended(state === "background");
      // The page is unmounted while backgrounded and the room gives a silent
      // seat away, so an online match ends here and the lobby is what returns.
      if (state === "background") {
        setArenaChoice(null);
        setEntered(false);
        setReady(false);
      }
    });
    // Android's notification drawer blurs the app without changing AppState.
    const blur = AppState.addEventListener('blur', lockTradingWallet);
    const removeNavigationBlur = navigation.addListener('blur', lockTradingWallet);
    return () => { sub.remove(); blur.remove(); removeNavigationBlur(); };
  }, [slug, navigation]);

  // Go live with this game: the composer opens on Live with the game's name,
  // cover and category; the producer shares the screen and brings you back.
  const onAir = route.params?.onAir === true;
  // Going live swaps the whole stack for the producer, which removes this
  // screen; that is not the player walking out of a match, so no prompt.
  const leavingForLiveRef = useRef(false);
  useEffect(() => navigation.addListener("focus", () => { leavingForLiveRef.current = false; }), [navigation]);
  const pendingFrame = useRef<{ key: string; finish: (data?: unknown) => void } | null>(null);
  useEffect(() => () => { pendingFrame.current?.finish(); }, []);
  const goLive = useCallback(() => {
    if (!game) return;
    requireAuth(() => {
      leavingForLiveRef.current = true;
      const open = (coverUri?: string) => {
        if (navigation.isFocused()) {
          navigation.navigate(ScreenNames.Upload, { live: true, liveGame: { slug: game.slug, title: game.title, coverUri } });
        }
      };
      if (game.slug !== 'trenchstar' || !webRef.current) return open();
      if (pendingFrame.current) return;
      const key = String(Date.now());
      const finish = (data?: unknown) => {
        if (pendingFrame.current?.key !== key) return;
        pendingFrame.current = null;
        clearTimeout(timer);
        void saveGameFrame(data).then(open, () => open());
      };
      const timer = setTimeout(finish, 2200);
      pendingFrame.current = { key, finish };
      webRef.current.injectJavaScript(`
        Promise.resolve(window.TRENCHSTAR?.captureCover?.()).then(data =>
          window.ReactNativeWebView.postMessage(JSON.stringify({source:'chartopia-cover',key:'${key}',data})));
        true;`);
    });
  }, [game, navigation, requireAuth]);

  // A deep link opens the player with nothing beneath it, so "back" has to mean
  // the grid rather than an empty stack the app cannot pop.
  const goBack = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.replace(ScreenNames.Arcade);
  }, [navigation]);

  // Once the game is up, one stray back press or a tap on the corner exit threw
  // away a match in progress. Every way out (hardware back, the exit button,
  // the edge swipe) removes this screen, so the check sits on beforeRemove.
  const gameTitle = game?.title;
  useEffect(() => {
    if (!gameTitle || !ready || failed) return;
    return navigation.addListener("beforeRemove", (e: any) => {
      if (leavingForLiveRef.current) return;
      e.preventDefault();
      Alert.alert(t("arcade.leaveTitle", { title: gameTitle }), undefined, [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("communities.leave"), style: "destructive", onPress: () => navigation.dispatch(e.data.action) },
      ]);
    });
  }, [gameTitle, ready, failed, navigation, t]);

  useEffect(() => {
    if (ready || inLobby) return;
    const id = setTimeout(() => setReady(true), BOOT_CAP_MS);
    return () => clearTimeout(id);
  }, [ready, inLobby]);

  const landscape = game?.landscape === true;
  useEffect(() => {
    // The app is portrait-locked (app.json), but a 3D board on a phone is worth
    // far more space than a portrait window gives it. Unlock for the duration
    // and put the lock back on the way out, so the rest of the app is
    // unaffected by having visited here.
    //
    // A fixed-aspect 2D game (Street Slayer) is locked to landscape instead of
    // unlocked: in portrait its whole layout shrinks to a strip across the
    // middle with touch controls too small to hit, and its page can only ask
    // the player to rotate. Here the device can be turned for them.
    if (landscape) {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
    } else {
      ScreenOrientation.unlockAsync().catch(() => {});
    }
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, [landscape]);

  /**
   * The other end of READY_BRIDGE.
   *
   * `type: 'error'` is surfaced under the bar rather than replacing the game
   * with a failure panel: the pages send it from a global `error` handler, and
   * these engines throw non-fatally on the way up more often than they die.
   * Unknown types are ignored rather than asserted on, so a stale vendored
   * page can never break this screen.
   */
  const arenaFromGame = arena.fromGame;

  // A run ended, or the page handed over a best score it had kept. The game
  // draws the board itself (riftn.com/arcade/after-run.js); this saves the
  // score and sends the rows. `lastRun` goes again if its player signs in.
  const wallet = isSignedIn ? (user?.walletAddress || user?.address)?.toLowerCase() ?? null : null;
  const lastRun = useRef<number[] | null>(null);
  const showEndBoard = useCallback(async (scores: number[]) => {
    if (!slug) return;
    lastRun.current = scores;
    const board = await endBoard(t, slug, wallet, scores).catch(() => null);
    const premium = await getPremiumAmong((board?.rows ?? []).map(row => row.player.address)).catch(() => null);
    const keeps = !ONLINE_GAMES.includes(slug);
    if (lastRun.current !== scores || (!board && (wallet || !keeps))) return;
    const message = {
      source: 'arcade-board', title: board?.title ?? t('arcade.bestScore'), signIn: wallet || !keeps ? undefined : t('arcade.signInForBoard'),
      rows: (board?.rows ?? []).map(({ player, ...row }) => {
        const avatar = getAvatarUrl(player.avatarImageUrl, 28);
        const badge = getBadgeName(player.badgeBalance ?? 0, { username: player.username ?? undefined, lock: player.badgeLock });
        const look = premium?.get(player.address.toLowerCase());
        return {
          ...row, name: personName(player), avatar: avatar.startsWith('http') ? avatar : undefined,
          badge: look ? premiumMarkUrl(look) : badge && `https://riftn.com/brand/share-badges/${badge.toLowerCase().replace(/ /g, '-')}.png`,
        };
      }),
    };
    webRef.current?.injectJavaScript(`window.postMessage(${JSON.stringify(message)}, '*'); true;`);
  }, [slug, wallet, t]);
  useEffect(() => { if (wallet && lastRun.current) void showEndBoard(lastRun.current); }, [wallet, showEndBoard]);
  const onFrameMessage = useCallback(
    async (e: WebViewMessageEvent) => {
      try {
        const d = JSON.parse(e.nativeEvent.data) as {
          source?: string; type?: string; text?: string; latitude?: number; longitude?: number;
          scores?: unknown; key?: string; body?: Record<string, unknown>; requestId?: string; ev?: string; data?: unknown;
        };
        if (slug === 'kings-gambit' && d.source === 'chess-game' && d.type === 'online') {
          const page = new URL(e.nativeEvent.url);
          if (page.origin === new URL(WEBSITE_LINK).origin && ['/chess-game/crown.html', '/chess-game/crown'].includes(page.pathname)) {
            navigation.navigate(ScreenNames.ArcadeChessOnline);
          }
          return;
        }
        if (slug === 'trenchstar' && d.source === 'chartopia-cover') {
          const page = new URL(e.nativeEvent.url);
          const pending = pendingFrame.current;
          if (pending && d.key === pending.key && page.origin === new URL(WEBSITE_LINK).origin
              && page.pathname.startsWith('/trenchstar-game/')) pending.finish(d.data);
          return;
        }
        if (slug === 'trenchstar' && d.source === 'chartopia-online' && d.type === 'voice') {
          // Who is in the lobby's voice and how loud each is; the talking happens here.
          const origin = new URL(e.nativeEvent.url);
          if (origin.origin !== new URL(WEBSITE_LINK).origin || !origin.pathname.startsWith('/trenchstar-game/')) return;
          if (d.ev === 'voice') gameVoice.roster((d.data as VoiceRoster | null) ?? null);
          else if (d.ev === 'vol') gameVoice.volumes(d.data as VoiceVolumes);
          return;
        }
        if (slug === 'trenchstar' && d.source === 'chartopia-online' && d.type === 'auth') {
          // Chartopia's online floor signs its socket in as this account. Only the
          // game's own page on our site is answered.
          const origin = new URL(e.nativeEvent.url);
          if (origin.origin !== new URL(WEBSITE_LINK).origin || !origin.pathname.startsWith('/trenchstar-game/')) return;
          const token = (await getAuthToken()) || '';
          webRef.current?.injectJavaScript(
            `window.dispatchEvent(new MessageEvent('message',{data:${JSON.stringify({ source: 'chartopia-host', type: 'auth', token })},source:window,origin:location.origin})); true;`,
          );
          return;
        }
        if (slug === 'trenchstar' && d.source === 'trenchstar-connected' && d.type === 'request') {
          // Only the trusted game document can invoke this account-bound relay.
          const origin = new URL(e.nativeEvent.url);
          if (origin.origin !== new URL(WEBSITE_LINK).origin || !origin.pathname.startsWith('/trenchstar-game/')) return;
          if (typeof d.key !== 'string' || d.key.length > 80 || !d.body || JSON.stringify(d.body).length > 150000) return;
          const reply = (payload: object) => webRef.current?.injectJavaScript(
            `window.dispatchEvent(new MessageEvent('message',{data:${JSON.stringify({source:'trenchstar-host',key:d.key,...payload})},source:window,origin:location.origin})); true;`,
          );
          const token = await getAuthToken();
          if (!token) { reply({error:t("copy.2f147e9971d6", { defaultValue: "Sign in to Riftn to sync desks, join rooms and compete." })}); return; }
          try {
            const response = await fetch(`${env.SUPABASE_URL}/functions/v1/trenchstar`, {
              method:'POST', headers:{'Content-Type':'application/json','x-dehub-token':token},
              body:JSON.stringify(d.body), signal:AbortSignal.timeout(20000),
            });
            const data = await response.json();
            reply(response.ok && !data.error ? {data} : {error:data.error || t("copy.d97728568f6d", { defaultValue: "Could not connect. Try again." })});
          } catch { reply({error:t("copy.f42ceacc6bc8", { defaultValue: "Connection interrupted. Try again." })}); }
          return;
        }
        if (game?.socialPresence && d.source === 'gods-eye-view') {
          const origin = new URL(e.nativeEvent.url);
          if (!GAME_ORIGINS.includes(origin.origin) || !['/gods-eye-game/', '/gods-eye-game/index.html'].includes(origin.pathname)) return;
          const target = webRef.current;
          const lifetime = presenceLifetime.current;
          const reply = (result: { error?: string; removed?: boolean }) => {
            if (lifetime.signal.aborted || target !== webRef.current) return;
            target?.injectJavaScript(`window.postMessage(${JSON.stringify({source:'social-presence-host',type:'presence-result',requestId:d.requestId,...result})}, '*'); true;`);
          };
          if (d.type === 'presence-location-error') { reply({ error: t('arcade.locationNotGranted') }); return; }
          const request = parsePresenceRequest(d);
          if (!request || presenceBusy.current) return;
          if (request.type === 'presence-place-requested' && request.latitude === undefined) return;
          presenceBusy.current = true;
          const requestAbort = new AbortController();
          const cancelRequest = () => requestAbort.abort();
          const timer = setTimeout(cancelRequest, 15000);
          lifetime.signal.addEventListener('abort', cancelRequest, { once: true });
          try {
            const token = await getAuthToken();
            const wallet = user?.walletAddress?.toLowerCase();
            if (!token || !wallet) { reply({ error: t('arcade.signInToPlaceOnGlobe') }); requireAuth(() => undefined); return; }
            if (lifetime.signal.aborted) return;
            const removing = request.type === 'presence-remove-requested';
            const response = await fetch(MAP_PRESENCE_ENDPOINT, {
              method: removing ? 'DELETE' : 'POST',
              signal: requestAbort.signal,
              headers: { 'Content-Type': 'application/json', 'x-dehub-token': token, 'x-wallet-address': wallet },
              body: removing ? undefined : JSON.stringify({
                // Only an approximate spot (about 10 km) ever leaves the phone.
                latitude: roundCoord(request.latitude), longitude: roundCoord(request.longitude), precisionKm: 25,
                username: user?.username, avatarUrl: user?.avatarImageUrl || user?.avatarUrl,
              }),
            });
            if (!response.ok) throw new Error('Map update failed');
            reply({ removed: removing });
          } catch { reply({ error: t('arcade.couldNotPlaceOnGlobe') }); }
          finally {
            clearTimeout(timer);
            lifetime.signal.removeEventListener('abort', cancelRequest);
            presenceBusy.current = false;
          }
          return;
        }
        if (game?.online && d.source === link.gameSource && d.type === 'net') {
          // Only the game's own page may speak to the room as this player.
          const origin = new URL(e.nativeEvent.url);
          if (!GAME_ORIGINS.includes(origin.origin) || !origin.pathname.startsWith(link.path)) return;
          arenaFromGame(d as { source?: string; type?: string; ev?: unknown; data?: unknown });
          return;
        }
        if (d.type === 'over' || d.type === 'best' || d.type === 'sign-in') {
          // Only the game's own page may report a score.
          if (![...GAME_ORIGINS, game?.site].includes(new URL(e.nativeEvent.url).origin) || !slug) return;
          const scores = Array.isArray(d.scores) ? d.scores.filter((score): score is number => Number.isFinite(score)) : [];
          if (d.type === 'over') void showEndBoard(scores);
          else if (d.type === 'sign-in') requireAuth(() => undefined);
          else if (wallet && !ONLINE_GAMES.includes(slug)) void afterRun(slug, scores).catch(() => undefined);
          return;
        }
        if (d.source !== game?.readySource) return;
        if (d.type === 'ready') setReady(true);
        else if (d.type === 'error') setFault(d.text || 'unknown');
      } catch {
        // Not our JSON. A page is free to post whatever it likes at itself.
      }
    },
    [game?.readySource, game?.socialPresence, game?.online, arenaFromGame, link, user, slug, t, navigation, wallet, showEndBoard, game?.site, requireAuth],
  );

  /**
   * Keep the WebView on the game.
   *
   * The engine itself never navigates — it is a single-page canvas — so any
   * top-level load away from dehub.io is either an outbound link in its credits
   * or something unexpected. Either way it belongs in the browser and not in a
   * chrome-less window the user cannot read a URL bar in. Sub-resource requests
   * (the ~44 MB of armies from upstream's bucket) do not pass through here.
   */
  const onShouldStartLoadWithRequest = useCallback((req: WebViewNavigation) => {
    if ((game?.site ? [...GAME_ORIGINS, game.site] : GAME_ORIGINS).some((origin) => req.url.startsWith(`${origin}/`) || req.url === origin)) return true;
    // about:blank and the initial load are allowed through; anything else that
    // is a real http(s) destination goes out to the system browser.
    if (/^https?:\/\//i.test(req.url)) {
      openInApp(req.url);
      return false;
    }
    return true;
  }, [game?.site]);

  if (!game) {
    return (
      <View className="flex-1 bg-theme-background">
        <StatusBar hidden />
        <NotInTheArcade slug={slug} onBack={goBack} />
      </View>
    );
  }

  return (
    <View className="dark-surface" style={styles.screen}>
      <StatusBar hidden barStyle="light-content" />

      {failed ? (
        <View style={styles.panel}>
          <Text style={styles.panelKicker}>{t("arcade.couldNotReach")}</Text>
          <Text style={styles.panelTitle}>{t("arcade.didNotLoad", { title: game.title })}</Text>
          <Text style={styles.panelBody}>{t("arcade.needsConnection")}</Text>
          <Pressable onPress={retry} style={styles.panelButton}>
            <Text style={styles.panelButtonLabel}>{t("common.retry")}</Text>
          </Pressable>
          <Pressable onPress={goBack} style={styles.panelButton}>
            <Text style={styles.panelButtonLabel}>{t("arcade.backToArcade")}</Text>
          </Pressable>
        </View>
      ) : inLobby ? (
        <ArenaLobby
          slug={game.slug}
          title={game.title}
          art={game.art}
          coop={game.onlineKind === 'coop'}
          signedIn={isSignedIn}
          invitedTo={invitedTo}
          choice={arenaChoice}
          status={arena.status}
          error={arena.error}
          room={arena.room}
          onChoose={setArenaChoice}
          onSolo={() => { setArenaChoice(null); setSolo(true); }}
          onEnter={() => setEntered(true)}
          onSignIn={() => requireAuth(() => undefined)}
        />
      ) : suspended ? (
        <View style={styles.web} />
      ) : (
        <WebView
          key={attempt}
          ref={webRef}
          source={{ uri: gameUrl || game.url }}
          style={styles.web}
          // The game is the only thing on screen and it paints black before it
          // paints anything else; a white default flashes on every open.
          containerStyle={styles.web}
          // Scrolling belongs to the game: the board is orbited by dragging, and
          // a scroll view under it would steal those gestures and rubber-band
          // the canvas around at the edges.
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          // WebGL wants a hardware-backed layer on Android. The default
          // ('none') lets the platform choose, and it has been observed to
          // choose software for a full-screen WebView.
          androidLayerType="hardware"
          // The engine remembers the player's quality override between sessions.
          domStorageEnabled
          javaScriptEnabled
          geolocationEnabled={Boolean(game.socialPresence)}
          // The score and the battle cries should start with the game rather
          // than wait for a second tap the player has no reason to make.
          mediaPlaybackRequiresUserAction={false}
          allowsInlineMediaPlayback
          // Nothing here should ever open a second window.
          setSupportMultipleWindows={false}
          // ~44 MB of armies come down on first play; caching them is the
          // difference between a first open and every open.
          cacheEnabled
          onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
          // Forwards each game's own readiness bridge out to React Native.
          //
          // The vendored pages announce themselves with `parent.postMessage`.
          // In an iframe that reaches the host directly; here the WebView IS
          // the top-level document, so `parent === window`, the message is
          // dispatched to the game's own window, and nothing outside ever sees
          // it. This listener is the missing hop.
          injectedJavaScript={`${READY_BRIDGE}\n${game.socialPresence ? PRESENCE_BRIDGE : ''}`}
          onMessage={onFrameMessage}
          // For a game with NO readiness bridge, the document's load event is
          // the hand-off: King's Gambit has a real loading screen of its own,
          // driven by real download counts, and that beats anything this side
          // can model. Retiring here for a game that HAS one would be actively
          // wrong — for the other two, `onLoadEnd` is the moment a 25-60s bake
          // BEGINS, and they render black throughout it.
          onLoadEnd={() => {
            if (game.socialPresence) {
              webRef.current?.injectJavaScript(`window.postMessage({source:'social-presence-host',type:'configure',endpoint:${JSON.stringify(MAP_PRESENCE_ENDPOINT)}}, '*'); true;`);
            }
            if (!game.readySource) setReady(true);
          }}
          onError={() => setFailed(true)}
          onHttpError={() => setFailed(true)}
        />
      )}

      {game.socialPresence ? (
        <Pressable
          onPress={() => Alert.alert(t('arcade.openPrivacySettings'), t('arcade.privacyWarning'), [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('arcade.openPrivacySettings'), onPress: () => navigation.navigate(ScreenNames.PrivacySettings) },
          ])}
          accessibilityRole="button"
          accessibilityLabel={t("arcade.openPrivacySettings")}
          style={styles.privacyWarning}
        >
          <Icon name="TriangleAlert" size={16} color="#FCD34D" />
          <Text style={styles.privacyWarningText}>{t("arcade.openPrivacySettings")}</Text>
        </Pressable>
      ) : null}

      {voiceGame && !failed ? (
        <GameVoiceBar style={styles.voice} onSignIn={() => requireAuth(() => undefined)} />
      ) : null}

      {/* The way out. Always visible: an edge-swipe belongs to the board and on
          iOS there is no hardware back, so this is the only exit and must not
          be something the player has to discover.

          Offset by a flat 10 rather than `insets.top + 10`. Every screen in the
          app renders inside the SafeAreaView in App.tsx, so this one's origin is
          already past the notch — adding the device inset again would push the
          control a status bar's height down into the board.

          Top-left by default; top-centre for a game whose own HUD owns that
          corner (Street Slayer keeps the player's portrait and life bar there,
          and its top edge's midpoint is the one empty strip in its layout). */}
      <Pressable
        onPress={goBack}
        accessibilityRole="button"
        accessibilityLabel={t("arcade.leaveGame")}
        hitSlop={12}
        style={[styles.exit, game.exitPlacement === "center" ? styles.exitCenter : styles.exitLeft]}
      >
        {game.slug === "trenchstar" ? <TrenchstarIcon name="exit" size={26} /> : <Icon name="ChevronLeft" size={20} color="#FFFFFF" />}
      </Pressable>

      {/* Stream this game, next to the exit so it stays out of the game's own
          HUD. Opened from a live already on air, it is the way back to it. */}
      <Pressable
        onPress={onAir ? goBack : goLive}
        accessibilityRole="button"
        accessibilityLabel={onAir ? t("arcade.goLive.showStream", { defaultValue: "Show stream" }) : t("arcade.goLive.button", { defaultValue: "Go live" })}
        hitSlop={8}
        style={({ pressed }) => [styles.goLive, game.exitPlacement === "center" ? styles.goLiveCenter : styles.goLiveLeft, pressed && { opacity: 0.85 }]}
      >
        {onAir ? <View style={styles.liveDot} /> : <Icon name="Radio" size={16} color="#FFFFFF" />}
        <Text style={[styles.goLiveLabel, onAir && styles.goLiveLabelOn]} numberOfLines={1}>
          {onAir ? t("arcade.goLive.live", { defaultValue: "LIVE" }) : t("arcade.goLive.button", { defaultValue: "Go live" })}
        </Text>
      </Pressable>

      {/* Boot readout. A percentage and a bar, nothing else: the only question
          somebody staring at a black screen has is "is this doing anything". */}
      {!failed && showBoot ? (
        <Animated.View exiting={FadeOut.duration(200)} style={[styles.boot, riftoff && styles.riftBoot]} pointerEvents="box-none">
          {riftoff ? (
            <>
              <Image source={{ uri: game.art }} style={styles.riftScene} contentFit="cover" contentPosition="top" accessible={false} />
              <Text style={styles.riftTitle}>{game.title}</Text>
            </>
          ) : game.brand ? (
            <Image source={game.brand} style={styles.bootBrand} contentFit="contain" accessibilityLabel={game.title} />
          ) : (
            <Text style={styles.bootTitle}>{game.title}</Text>
          )}
          <View
            accessibilityRole="progressbar"
            accessibilityLabel={t("arcade.loadingGame", { title: game.title })}
            accessibilityValue={{ min: 0, max: 100, now: pct }}
            style={styles.bootTrack}
          >
            <View style={[styles.bootFill, riftoff && styles.riftFill, { width: `${pct}%` }]} />
          </View>
          {/* Hidden from the accessibility tree: the progressbar above already
              carries the number, and announcing a value that moves every 120ms
              would have a screen reader read the panel over and over. */}
          <Text style={[styles.bootPct, riftoff && styles.riftText]} accessibilityElementsHidden importantForAccessibility="no">
            {pct}%
          </Text>
          {fault ? <Text style={styles.bootFault}>{fault}</Text> : null}
          <Pressable onPress={dismiss} hitSlop={10}>
            <Text style={[styles.bootHide, riftoff && styles.riftText]}>{t("arcade.hideThis")}</Text>
          </Pressable>
        </Animated.View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  riftBoot: { backgroundColor: "#080e14", overflow: "hidden" },
  // Keep the cover's baked-in lettering below the viewport.
  riftScene: { position: "absolute", top: 0, width: "100%", height: "135%", opacity: 0.46 },
  riftTitle: {
    color: "#fff", fontSize: 38, fontWeight: "900", textTransform: "uppercase",
    letterSpacing: 6, textShadowColor: "#000", textShadowRadius: 12,
    textShadowOffset: { width: 0, height: 2 },
  },
  riftFill: { backgroundColor: "#ffbf32" },
  riftText: { color: "#fff", fontSize: 14, fontWeight: "600" },
  bootBrand: { width: "80%", maxWidth: 320, aspectRatio: 1.5 },
  screen: { flex: 1, backgroundColor: "#000" },
  web: { flex: 1, backgroundColor: "#000" },
  privacyWarning: {
    position: "absolute",
    right: 12,
    bottom: 12,
    maxWidth: 360,
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "rgba(0,0,0,0.82)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  privacyWarningText: {
    flex: 1,
    marginLeft: 8,
    color: "#D4D4D8",
    fontSize: 11,
    lineHeight: 16,
  },
  exit: {
    position: "absolute",
    top: 10,
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.55)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  exitLeft: { left: 10 },
  // Opposite the exit, in the same top strip.
  voice: { top: 10, right: 10 },
  goLive: {
    position: "absolute",
    top: 10,
    height: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  // Beside the exit: 10 + 36 + 8.
  goLiveLeft: { left: 54 },
  goLiveCenter: { left: "50%", marginLeft: 26 },
  goLiveLabel: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  goLiveLabelOn: { color: "#F87171", letterSpacing: 0.5 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#EF4444" },
  // `left: 50%` on a 36-wide control, pulled back by half its width. RN has
  // no `translateX(-50%)`, so the width is fixed above and halved here.
  exitCenter: { left: "50%", marginLeft: -18 },
  boot: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    backgroundColor: "#000000",
  },
  bootTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  bootTrack: {
    height: 4,
    width: 224,
    borderRadius: 2,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  bootFill: { height: "100%", borderRadius: 2, backgroundColor: "#FFFFFF" },
  bootPct: { color: "#808089", fontSize: 12, fontVariant: ["tabular-nums"] },
  bootHide: { color: "#808089", fontSize: 11, textDecorationLine: "underline" },
  bootFault: {
    color: "#D4D4D8",
    fontSize: 11,
    lineHeight: 16,
    textAlign: "center",
    maxWidth: 320,
    paddingHorizontal: 24,
  },
  panel: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: 32,
  },
  panelKicker: {
    color: "#D4D4D8",
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 2,
  },
  panelTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "600" },
  panelBody: {
    color: "#A1A1AA",
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    maxWidth: 340,
  },
  panelSlug: { color: "#E4E4E7", fontFamily: "monospace" },
  panelButton: {
    marginTop: 6,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 9,
    backgroundColor: colors.accent,
  },
  panelButtonLabel: {
    color: colors.accentForeground,
    fontSize: 12,
    fontWeight: "600",
  },
});

export default ArcadeGameScreen;
