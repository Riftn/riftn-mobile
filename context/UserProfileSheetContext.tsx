import React, { createContext, useCallback, useContext, useDeferredValue, useRef, useState, useMemo, useEffect } from 'react';
import { mediaHandoffThumb } from '../libs/mediaHandoffThumb';
import { beginProfileCover, endProfileCover, onProfileCoverEnd, onViewerLeaving, viewerCovered } from '../libs/profileCover';
import { Image, Platform, StyleSheet, View } from 'react-native';
import { ScreenNames } from '../navigation/ScreenNames';
import { CommonActions, NavigationContainerRefContext } from '@react-navigation/core';
import { stackWithoutWindows } from '../navigation/ownWindow';
import { FeedPlaybackActiveContext } from '../libs/visualActivity';
import UserProfileBottomSheet from '../components/UserProfile/UserProfileBottomSheet';
import { PROFILE_CLOSE_MS, PROFILE_WIPE_AWAY_MS } from '../components/UserProfile/ProfileSurface';
import UnderProfile from '../components/UserProfile/UnderProfile';
import { setProfileDeepLinkHandler, setProfileSheetCloser } from '../libs/deeplink.events';
import { useAppTheme } from './ThemeContext';
import { prefetchUserProfile } from '../hooks/useUserProfileData';
import { perfMark } from '../libs/perfTrace';
import {
  resolveProfilePresentation,
  type ProfilePresentation,
} from '../libs/profile-presentation';

type ProfileOpenOptions = { initialHeightPct?: number; source?: string; playlistId?: string };

export const SubscriptionDestinationContext = createContext(false);
export const LinkedPlaylistContext = createContext<string | undefined>(undefined);

interface CtxValue {
  showUserProfile: (identifier: string, options?: ProfileOpenOptions) => void;
  hideUserProfile: () => void;
  /** Read when it is needed (a press handler), so the caller never re-renders for it. */
  isProfileVisible: () => boolean;
  /** Told each time a profile opens or closes, without a render. Returns the unsubscribe. */
  subscribeProfileVisible: (listener: (visible: boolean) => void) => () => void;
  setFeedProfileHostActive: (active: boolean) => void;
}

interface PresentationCtxValue {
  profileVisible: boolean;
  profileIdentifier: string | null;
  profilePresentation: ProfilePresentation;
  setFeedProfileHostActive: (active: boolean) => void;
}

/** A profile drawn inside Home's feed. No longer used: profiles open over the page everywhere. */
interface FeedProfileCtxValue {
  feedProfileVisible: boolean;
  feedProfileIdentifier: string | null;
}

const SHOWN_PAGE = { flex: 1 } as const;
const COVERED_PAGE = { flex: 1, transform: [{ translateX: 100000 }] } as const;
const HANDOFF_STAGE = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' } as const;

const UserProfileSheetContext = createContext<CtxValue | undefined>(undefined);
const UserProfilePresentationContext = createContext<PresentationCtxValue | undefined>(undefined);
const NO_FEED_PROFILE: FeedProfileCtxValue = { feedProfileVisible: false, feedProfileIdentifier: null };
const FeedProfileContext = createContext<FeedProfileCtxValue>(NO_FEED_PROFILE);

/** How long a closed profile stays built for an instant return. */
const KEEP_PROFILE_MS = 45_000;
/** A page opened this soon after the profile closed was opened from it. */
const OPENED_FROM_PROFILE_MS = 1500;

type ProfileReturn = { id: string; opts: ProfileOpenOptions | null; routeKey: string | undefined; at: number };
/** A profile to come back to once what was opened from it closes. */
type PendingReturn = ProfileReturn & { openedKey: string; media: boolean };
/** Deep enough for any real trip; the oldest goes first. */
const MAX_RETURNS = 12;

/**
 * iPhone: a video opened from a profile is its own window over the app, and
 * the profile's window has to go before it can come up. In between, the page
 * the profile was opened over (usually Home) showed for a moment, so it looked
 * like the app jumped to Home before playing (Requests board). This holds the
 * video's own black stage, with its poster, in that gap instead.
 */
type VideoHandoff = { thumb: string | null };
/**
 * After the video closes, the most the stage waits for the profile to come
 * back. It normally goes the moment the profile is back in place.
 */
const HANDOFF_RELEASE_MS = 3_500;
/**
 * iPhone: the video or photo window is still sliding away when the app is
 * already back on the page under it, and a profile window put up during that
 * slide is turned down by the system. It then only came up ~2.5 s later on
 * the retry, so closing a video showed Home in between (Requests board).
 * The profile comes back once the slide has ended.
 */
const IOS_RETURN_AFTER_MEDIA_MS = 420;
const MEDIA_ROUTES: readonly string[] = [ScreenNames.ShortsViewer, ScreenNames.ImageFeed, ScreenNames.ImageViewer];
/** The same, with lives. A live never turns a profile's window down for good. */
const VIEWER_ROUTES: readonly string[] = [...MEDIA_ROUTES, ScreenNames.LiveViewer, ScreenNames.StoryViewer];

/** Android: what the profile is wiped off from the bottom up; it fades off everything else. */
const WIPED_ENTRANCES: readonly string[] = [ScreenNames.LiveViewer, ScreenNames.ShortsViewer];
/** Longest it stays, if the viewer never says it has arrived. */
const COVER_BACKSTOP_MS = 600;

/** The viewer's own way out, with room to spare, before the profile goes up. */
const IOS_PROFILE_AFTER_VIEWER_MS = 650;

export const UserProfileSheetProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { theme, skin, isLight } = useAppTheme();
  const canvas = !!skin && !isLight;
  const [visible, setVisible] = useState(false);
  const [openComplete, setOpenComplete] = useState(false);
  const handleOpenComplete = useCallback(() => { setOpenComplete(true); viewerCovered(); }, []);
  // iPhone: whether the profile's window is really up. UIKit can turn it down
  // (a video or photo viewer presented over the app), and covering the page
  // for a window that never came left a blank backdrop that took every tap.
  const [windowShown, setWindowShown] = useState(Platform.OS !== 'ios');
  const handleWindowShown = useCallback(() => setWindowShown(true), []);
  const [identifier, setIdentifier] = useState<string | null>(null);
  // What was last asked for, known before React has drawn it. The app opened
  // on a profile link is busy starting: the "close has finished" of a sheet
  // that was never open came in between the ask and its render, and took the
  // person away. The profile stayed on its grey placeholder for good.
  const wantedRef = useRef(false);
  const [options, setOptions] = useState<ProfileOpenOptions | null>(null);
  const [presentation, setPresentation] = useState<ProfilePresentation>('modal');
  const feedProfileHostActiveRef = useRef(false);
  // The profile just closed stays built, out of sight, for a short while:
  // going back into the same one shows it at once instead of building the
  // page and its grid again. Android only; the iPhone sheet unmounts with
  // its Modal. Nothing in it plays while it is parked (see the sheet).
  const [kept, setKept] = useState<string | null>(null);
  const keptTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const identifierRef = useRef(identifier);
  identifierRef.current = identifier;
  const presentationRef = useRef(presentation);
  presentationRef.current = presentation;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  // Back from a post, video or list opened out of a profile lands on that
  // profile again, not on the page the profile was opened over (Requests
  // board). The profile is a sheet over the page, not a route, so it closes
  // when something is opened from it; it is reopened when that page comes
  // back into focus.
  const nav = useContext(NavigationContainerRefContext);
  const closingProfileRef = useRef<ProfileReturn | null>(null);
  const [handoff, setHandoff] = useState<VideoHandoff | null>(null);
  const handoffTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const endHandoff = useCallback((afterMs = 0) => {
    if (handoffTimerRef.current) clearTimeout(handoffTimerRef.current);
    handoffTimerRef.current = null;
    if (afterMs <= 0) { setHandoff(null); return; }
    handoffTimerRef.current = setTimeout(() => { handoffTimerRef.current = null; setHandoff(null); }, afterMs);
  }, []);
  // One per page that has a profile waiting, not only the last: a profile
  // opened inside a replay forgot the profile that replay was opened from.
  const returnsRef = useRef<PendingReturn[]>([]);
  const returnFor = useCallback((routeKey: string | undefined) =>
    returnsRef.current.find((entry) => entry.routeKey === routeKey), []);
  /** Forgets the profile waiting on a page, and any opened further on from it. */
  const dropReturn = useCallback((routeKey: string | undefined) => {
    const at = returnsRef.current.findIndex((entry) => entry.routeKey === routeKey);
    if (at >= 0) returnsRef.current.length = at;
  }, []);
  const currentKey = useCallback((): string | undefined => {
    try { return nav?.isReady() ? nav.getCurrentRoute()?.key : undefined; } catch { return undefined; }
  }, [nav]);
  const returnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelReturn = useCallback(() => {
    if (returnTimerRef.current) clearTimeout(returnTimerRef.current);
    returnTimerRef.current = null;
  }, []);
  const dropKept = useCallback(() => {
    if (keptTimerRef.current) clearTimeout(keptTimerRef.current);
    keptTimerRef.current = null;
    setKept(null);
  }, []);
  /** The close has finished: forget the open profile, park it if it can be. */
  const clearProfile = useCallback(() => {
    if (Platform.OS === 'ios') setWindowShown(false);
    const closed = identifierRef.current;
    // Both the end of the fade and its backstop say so. On a busy phone the
    // backstop came first, and the second word threw the parked profile away:
    // Back from a post then built the whole page again behind its grey shape.
    if (!closed) return;
    if (keptTimerRef.current) clearTimeout(keptTimerRef.current);
    keptTimerRef.current = null;
    if (Platform.OS === 'android' && closed && presentationRef.current === 'modal') {
      setKept(closed);
      keptTimerRef.current = setTimeout(() => { keptTimerRef.current = null; setKept(null); }, KEEP_PROFILE_MS);
    } else {
      setKept(null);
    }
    setIdentifier(null);
    setOptions(null);
  }, []);
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The covered page comes back the moment the profile has slid away: the old
  // 300ms matched a slower JS-driven slide and left Back waiting on nothing.
  //
  // The page itself says when its fade has ended (see handleCloseComplete).
  // A timer started at the press ran out ~0.1s into the fade, because the
  // fade only starts once the closing render has landed: the profile was
  // dropped mid-fade in the same render that woke the feed back up, and the
  // screen blinked empty for a frame or two. The timer stays as the backstop.
  const CLOSE_CLEAR_DELAY_MS = PROFILE_CLOSE_MS + 400;

  // Android: closed for something opened from it, and still drawn until that
  // is known to have arrived, or known to be no viewer at all.
  const [held, setHeld] = useState(false);
  const coverClaimedRef = useRef(false);
  // A viewer is coming or going under the profile: see ProfileSurface.
  const [wipe, setWipe] = useState(false);
  // The page under the profile fades out of its way (UnderProfile). A viewer
  // under it is solid itself, and is wiped on and off.
  const [seeThrough, setSeeThrough] = useState(false);
  useEffect(() => onProfileCoverEnd(() => setHeld(false)), []);
  useEffect(() => {
    if (!held) return;
    // The new route is announced in the same commit as the close. Nothing by
    // the next frame: the profile just closed, and goes at once.
    const frame = requestAnimationFrame(() => { if (!coverClaimedRef.current) endProfileCover(); });
    const backstop = setTimeout(endProfileCover, COVER_BACKSTOP_MS);
    return () => { cancelAnimationFrame(frame); clearTimeout(backstop); };
  }, [held]);

  const openProfile = useCallback((id: string, opts: ProfileOpenOptions | undefined, overViewer: boolean) => {
    endProfileCover();
    setWipe(overViewer);
    let under: string | undefined;
    try { under = nav?.isReady() ? nav.getCurrentRoute()?.name : undefined; } catch {}
    setSeeThrough(Platform.OS === 'android' && canvas && !overViewer && !(under && VIEWER_ROUTES.includes(under)));
    perfMark('profile:open');
    prefetchUserProfile(id);
    if (clearTimerRef.current) {
      clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
    closingProfileRef.current = null;
    if (returnTimerRef.current) clearTimeout(returnTimerRef.current);
    returnTimerRef.current = null;
    // Set all state together to prevent flicker
    wantedRef.current = true;
    dropKept();
    setIdentifier(id);
    setOptions(opts || null);
    // Android uses the profile's own back control in every theme.
    setPresentation(
      resolveProfilePresentation(feedProfileHostActiveRef.current, opts?.source, theme, Platform.OS),
    );
    setVisible(true);
  }, [theme, canvas, nav, dropKept]);
  const windowsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showUserProfile = useCallback((id: string, opts?: ProfileOpenOptions) => {
    if (windowsTimerRef.current) clearTimeout(windowsTimerRef.current);
    windowsTimerRef.current = null;
    // iPhone: from a page over a video or sign-in the profile's window would be
    // turned down, so those close first (navigation/ownWindow).
    let without: ReturnType<typeof stackWithoutWindows> = null;
    try { without = Platform.OS === 'ios' && nav?.isReady() ? stackWithoutWindows(nav.getRootState()) : null; } catch {}
    if (without && nav) {
      nav.dispatch({ ...CommonActions.reset(without.state as any), target: without.key });
      windowsTimerRef.current = setTimeout(() => {
        windowsTimerRef.current = null;
        dropReturn(currentKey());
        openProfile(id, opts, false);
      }, IOS_PROFILE_AFTER_VIEWER_MS);
      return;
    }
    dropReturn(currentKey());
    openProfile(id, opts, false);
  }, [openProfile, dropReturn, currentKey, nav]);

  const setFeedProfileHostActive = useCallback((active: boolean) => {
    feedProfileHostActiveRef.current = active;
  }, []);
  
  const closeProfile = useCallback((hold: boolean) => {
    const open = visibleRef.current ? identifierRef.current : null;
    let routeKey: string | undefined;
    try { routeKey = nav?.isReady() ? nav.getCurrentRoute()?.key : undefined; } catch {}
    closingProfileRef.current = open && routeKey
      ? { id: open, opts: optionsRef.current, routeKey, at: Date.now() }
      : null;
    const holding = hold && !!closingProfileRef.current && Platform.OS === 'android' && presentationRef.current === 'modal';
    if (holding) {
      coverClaimedRef.current = false;
      beginProfileCover();
      setHeld(true);
    }
    wantedRef.current = false;
    setWipe(false);
    setOpenComplete(false);
    setVisible(false);
    // Delay clearing identifier/options until the close animation finishes to prevent flicker
    if (clearTimerRef.current) {
      clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
    clearTimerRef.current = setTimeout(() => {
      clearProfile();
      clearTimerRef.current = null;
    }, CLOSE_CLEAR_DELAY_MS + (holding ? COVER_BACKSTOP_MS + PROFILE_WIPE_AWAY_MS : 0));
  }, [clearProfile, nav]);
  const hideUserProfile = useCallback(() => closeProfile(true), [closeProfile]);

  // Back, a swipe or a tab in the bar: the person is done with this profile.
  // Only pages opened out of a profile come back to it. Without this, opening
  // anything within 1.5s of going back counted as opened from the profile, and
  // it flashed up again on the next Back (Requests board).
  const dismissUserProfile = useCallback(() => {
    // Back again while it was still coming over a viewer: that goes too.
    viewerCovered();
    closeProfile(false);
    closingProfileRef.current = null;
    dropReturn(currentKey());
  }, [closeProfile, dropReturn, currentKey]);

  const visibleRef = useRef(visible);
  visibleRef.current = visible;

  useEffect(() => {
    if (!nav) return;
    return nav.addListener('state', () => {
      let key: string | undefined;
      let route: { name?: string; params?: any } | undefined;
      try { route = nav.getCurrentRoute(); key = (route as any)?.key; } catch { return; }
      const onMedia = !!route?.name && VIEWER_ROUTES.includes(route.name);
      const from = closingProfileRef.current;
      if (from && key !== from.routeKey && Platform.OS === 'android') {
        if (route?.name && WIPED_ENTRANCES.includes(route.name)) setWipe(true);
        // The profile stands solid over a viewer until that is in place.
        if (onMedia) setSeeThrough(false);
        coverClaimedRef.current = true;
      }
      else endProfileCover();
      // Left the page again before the profile came back: it stays closed.
      if (returnTimerRef.current && !returnFor(key)) cancelReturn();
      const closing = closingProfileRef.current;
      if (closing) {
        closingProfileRef.current = null;
        // Something was opened from the profile: come back to it.
        if (key && key !== closing.routeKey && Date.now() - closing.at < OPENED_FROM_PROFILE_MS) {
          dropReturn(closing.routeKey);
          returnsRef.current = [...returnsRef.current, { ...closing, openedKey: key, media: onMedia }].slice(-MAX_RETURNS);
          // Photos too: a post opened from a profile over Public Chat showed
          // the chat for a moment on the way in and out (Requests board).
          if (Platform.OS === 'ios' && onMedia) {
            if (handoffTimerRef.current) clearTimeout(handoffTimerRef.current);
            handoffTimerRef.current = null;
            setHandoff({ thumb: mediaHandoffThumb(route?.params) });
          }
          return;
        }
      }
      // The video has gone. Back on the page it came from, the stage waits for
      // the profile to come back over it; anywhere else it goes at once.
      if (!onMedia) endHandoff(returnFor(key) ? HANDOFF_RELEASE_MS : 0);
      const back = returnFor(key);
      if (!back) {
        // On a tab with nothing open over it: whatever waited on another page
        // was left behind, not gone back to. The pages are the stack inside the
        // root's App route: the root itself always stands at 0, and reading that
        // one forgot the profile as soon as the page opened from it changed its
        // own params (a post does, once it has settled).
        try {
          const root = nav.getRootState?.();
          const pages = root?.routes?.[root.index]?.state;
          if (pages?.index === 0) returnsRef.current = [];
        } catch {}
        return;
      }
      if (!visibleRef.current) {
        if (Platform.OS === 'ios' && back.media) {
          if (returnTimerRef.current) return;
          returnTimerRef.current = setTimeout(() => {
            returnTimerRef.current = null;
            if (visibleRef.current) return;
            const pending = returnFor(currentKey());
            if (pending !== back) { endHandoff(); return; }
            dropReturn(back.routeKey);
            openProfile(back.id, back.opts ?? undefined, false);
          }, IOS_RETURN_AFTER_MEDIA_MS);
          return;
        }
        dropReturn(back.routeKey);
        openProfile(back.id, back.opts ?? undefined, false);
      }
    });
  }, [nav, openProfile, endHandoff, cancelReturn, returnFor, dropReturn, currentKey]);
  // Android: told before what it opened is popped, which waits for the profile
  // to be over it.
  useEffect(() => onViewerLeaving((routeKey) => {
    const back = returnsRef.current.find((entry) => entry.openedKey === routeKey);
    if (!back || visibleRef.current) return false;
    dropReturn(back.routeKey);
    openProfile(back.id, back.opts ?? undefined, back.media);
    return true;
  }), [openProfile, dropReturn]);
  useEffect(() => () => {
    if (handoffTimerRef.current) clearTimeout(handoffTimerRef.current);
    if (returnTimerRef.current) clearTimeout(returnTimerRef.current);
    if (windowsTimerRef.current) clearTimeout(windowsTimerRef.current);
  }, []);
  // iPhone: the profile window was turned down twice over a video or photo
  // viewer (a commenter tapped in an old post's comments). Leave the viewer,
  // then open the profile over the page underneath, instead of nothing.
  const neverShownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleNeverShown = useCallback(() => {
    const id = identifierRef.current;
    const opts = optionsRef.current;
    hideUserProfile();
    setWindowShown(false);
    let route: { name?: string } | undefined;
    try { route = nav?.isReady() ? nav.getCurrentRoute() : undefined; } catch {}
    if (!id || !nav || !route?.name || !MEDIA_ROUTES.includes(route.name) || !nav.canGoBack()) return;
    closingProfileRef.current = null;
    nav.goBack();
    if (neverShownTimerRef.current) clearTimeout(neverShownTimerRef.current);
    neverShownTimerRef.current = setTimeout(() => {
      neverShownTimerRef.current = null;
      showUserProfile(id, opts ?? undefined);
    }, IOS_PROFILE_AFTER_VIEWER_MS);
  }, [hideUserProfile, nav, showUserProfile]);
  useEffect(() => () => {
    if (neverShownTimerRef.current) clearTimeout(neverShownTimerRef.current);
  }, []);
  // The profile is back in place over its page: the video stage can go.
  const handleProfileBack = useCallback(() => {
    handleOpenComplete();
    endHandoff();
  }, [handleOpenComplete, endHandoff]);
  const handleCloseComplete = useCallback(() => {
    // Reopened before the fade ended: that profile keeps its identifier.
    if (wantedRef.current || visibleRef.current) return;
    if (clearTimerRef.current) {
      clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
    clearProfile();
  }, [clearProfile]);
  const isProfileVisible = useCallback(() => visibleRef.current, []);
  const visibleListeners = useRef(new Set<(visible: boolean) => void>());
  const subscribeProfileVisible = useCallback((listener: (visible: boolean) => void) => {
    visibleListeners.current.add(listener);
    return () => { visibleListeners.current.delete(listener); };
  }, []);
  const notifiedVisible = useRef(visible);
  useEffect(() => {
    if (notifiedVisible.current === visible) return;
    notifiedVisible.current = visible;
    visibleListeners.current.forEach((listener) => listener(visible));
  }, [visible]);

  // Memoize context value to prevent unnecessary re-renders
  const contextValue = useMemo(
    () => ({ showUserProfile, hideUserProfile, isProfileVisible, subscribeProfileVisible, setFeedProfileHostActive }),
    [showUserProfile, hideUserProfile, isProfileVisible, subscribeProfileVisible, setFeedProfileHostActive],
  );
  const presentationContextValue = useMemo(
    () => ({
      profileVisible: visible,
      profileIdentifier: identifier,
      profilePresentation: presentation,
      setFeedProfileHostActive,
    }),
    [
      visible,
      identifier,
      presentation,
      setFeedProfileHostActive,
    ],
  );

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (clearTimerRef.current) {
        clearTimeout(clearTimerRef.current);
        clearTimerRef.current = null;
      }
    };
  }, []);

  // Register deep-link handler so profile URLs (dehub.io/:username) open the sheet
  useEffect(() => {
    setProfileDeepLinkHandler((username: string) => {
      showUserProfile(username, { source: 'deeplink' });
    }, () => {
      const state = nav?.isReady() ? nav.getRootState() : undefined;
      return state?.routes[state.index]?.name === ScreenNames.App;
    });
    return () => setProfileDeepLinkHandler(null);
  }, [showUserProfile, nav]);

  // A link opened while a profile is showing would otherwise land beneath it.
  useEffect(() => {
    setProfileSheetCloser(() => {
      if (visibleRef.current) hideUserProfile();
    });
    return () => setProfileSheetCloser(null);
  }, [hideUserProfile]);

  const feedProfileVisible = visible && presentation === 'feed' && identifier !== null;
  const feedProfileIdentifier = presentation === 'feed' ? identifier : null;
  const feedProfileValue = useMemo(
    () => (feedProfileVisible || feedProfileIdentifier !== null
      ? { feedProfileVisible, feedProfileIdentifier }
      : NO_FEED_PROFILE),
    [feedProfileVisible, feedProfileIdentifier],
  );

  // Keep the previous page behind both animations. Removing it before the
  // incoming page fills the window exposed the theme canvas as a flash; Back
  // also needs its native layout restored before the outgoing page moves.
  //
  // Covering and pausing the page wait one render more than the profile:
  // the profile's content mounts when the entrance ends, and tearing down the
  // page's native views and pausing every feed card in that same render held
  // the content back by ~0.4s on a Galaxy S24+. Uncovering never waits.
  //
  // iPhone too: its profile is a see-through window over this page, and a
  // canvas theme's backdrop has to show through it, not the page underneath.
  const coverNow = visible && openComplete && windowShown && presentation === 'modal';
  const coverLater = useDeferredValue(coverNow);
  const covered = coverNow && coverLater;
  const pageActiveNow = identifier === null || presentation !== 'modal' || (visible && !openComplete);
  const pageActiveLater = useDeferredValue(pageActiveNow);
  const pageActive = pageActiveNow || pageActiveLater;
  const blocked = identifier !== null && presentation === 'modal';
  const away = seeThrough && presentation === 'modal' && (visible || held);

  return (
    <UserProfileSheetContext.Provider value={contextValue}>
      <View style={{ flex: 1 }}>
        <FeedProfileContext.Provider value={feedProfileValue}>
        <UserProfilePresentationContext.Provider value={presentationContextValue}>
          {/* Pause expensive feed consumers after the entrance, rather than
              re-rendering every player before the shell's first frame. Keep
              them paused through closing so Back can start immediately too. */}
          <FeedPlaybackActiveContext.Provider value={pageActive}>
            {/* Park the covered page off screen: opacity alone still prepares
                its image textures on every profile scroll frame, and
                display: none collapsed every layout in it, so on Back the
                lists and bars measured themselves again from zero and drew
                nothing for a frame. Moved aside, nothing is drawn and
                nothing is measured again.
                Never flattened: blocking its touches would bring the view
                back and re-attach the whole page, and a playing clip showed
                its cover for a frame as the profile came in. */}
            <View collapsable={false} style={covered ? COVERED_PAGE : SHOWN_PAGE}
              pointerEvents={blocked ? 'none' : 'auto'}
              accessibilityElementsHidden={blocked}
              importantForAccessibility={blocked ? 'no-hide-descendants' : 'auto'}>
              <UnderProfile away={away} atOnce={!seeThrough}>{children}</UnderProfile>
            </View>
          </FeedPlaybackActiveContext.Provider>
          {handoff ? (
            <View pointerEvents="none" style={HANDOFF_STAGE}>
              {handoff.thumb ? <Image source={{ uri: handoff.thumb }} resizeMode="contain" style={StyleSheet.absoluteFill} /> : null}
            </View>
          ) : null}
        <SubscriptionDestinationContext.Provider value={options?.source === "subscription-gate"}>
        <LinkedPlaylistContext.Provider value={options?.playlistId}>
          <UserProfileBottomSheet
            visible={visible && presentation === 'modal'}
            held={held}
            wipe={wipe}
            covering={covered}
            seeThrough={seeThrough}
            usernameOrAddress={identifier ?? kept}
            parked={identifier === null && kept !== null}
            onClose={hideUserProfile}
            onDismiss={dismissUserProfile}
            onOpenComplete={handleProfileBack}
            onCloseComplete={handleCloseComplete}
            onWindowShown={handleWindowShown}
            onNeverShown={handleNeverShown}
            initialHeightPct={options?.initialHeightPct}
          />
        </LinkedPlaylistContext.Provider>
        </SubscriptionDestinationContext.Provider>
        </UserProfilePresentationContext.Provider>
        </FeedProfileContext.Provider>
      </View>
    </UserProfileSheetContext.Provider>
  );
};

/**
 * Swaps how a profile opens for everything inside it, leaving the rest of the
 * sheet controls alone. A native sheet (a Modal) wraps its body in this so a
 * name tapped inside it can first get the sheet out of the way.
 */
export function ProfileOpenOverride({
  showUserProfile,
  children,
}: {
  showUserProfile: CtxValue['showUserProfile'];
  children: React.ReactNode;
}) {
  const ctx = useUserProfileSheet();
  const value = useMemo(() => ({ ...ctx, showUserProfile }), [ctx, showUserProfile]);
  return <UserProfileSheetContext.Provider value={value}>{children}</UserProfileSheetContext.Provider>;
}

/** The same, or undefined outside the provider (screenshot harness, previews). */
export function useMaybeUserProfileSheet() {
  return useContext(UserProfileSheetContext);
}

export function useUserProfileSheet() {
  const ctx = useContext(UserProfileSheetContext);
  if (!ctx) throw new Error('useUserProfileSheet must be used within UserProfileSheetProvider');
  return ctx;
}

/**
 * A profile shown inside Home's feed rather than over it. Changes only for
 * that presentation, so on Android, where profiles always open over the page,
 * Home never re-renders when one opens: that render (every feed page and its
 * cards) ran before the profile's first frame and the tap sat still ~0.3s.
 */
export function useFeedProfilePresentation() {
  return useContext(FeedProfileContext);
}

/**
 * Feed-shell state is deliberately separate from the action context. Opening a
 * profile must not re-render every visible card that only calls
 * showUserProfile. Everything that reads this re-renders on every open and
 * close: a page that stays mounted should use useFeedProfilePresentation or the
 * action context's isProfileVisible / subscribeProfileVisible instead.
 */
export function useUserProfilePresentation() {
  const ctx = useContext(UserProfilePresentationContext);
  if (!ctx) {
    throw new Error('useUserProfilePresentation must be used within UserProfileSheetProvider');
  }
  return ctx;
}
