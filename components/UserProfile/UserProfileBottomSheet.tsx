import { usePerfProbe } from "../../libs/perfTrace";
import React, { memo, startTransition, useCallback, useDeferredValue, useEffect, useRef, useState, type ComponentType } from 'react';
import ProfileSurface, { PROFILE_OPEN_MS, PROFILE_WIPE_BACK_MS } from './ProfileSurface';
import { Platform, StyleSheet, View } from 'react-native';
import { FeedPlaybackActiveContext, ProfileSongVisibleContext } from '../../libs/visualActivity';
import { useReducedMotion } from 'react-native-reanimated';
import { RouteBusyContext } from '../../context/RouteBusyContext';
import RouteLoadingShell from '../../navigation/RouteLoadingShell';
import ShellCover from '../../navigation/ShellCover';
import UnderShell from '../../navigation/UnderShell';
import { SHELL_REVEAL_MS, useShellCover } from '../../navigation/useShellCover';
import StandaloneTabBar from '../../navigation/StandaloneTabBar';
import PageBacking from '../theme/PageBacking';
import { PUT_AWAY } from '../../libs/put-away';

export interface UserProfileBottomSheetProps {
  visible: boolean;
  /** The page under the profile is out of the way, so nothing can show through it. */
  covering?: boolean;
  /** Android, canvas themes: the page under it fades away instead, so it never needs to be solid. */
  seeThrough?: boolean;
  /** Steps aside for a page opened from the profile, which comes back after it. */
  /** Android: closed, but drawn until what was opened from it is in place under it. */
  held?: boolean;
  /** Android: a full-screen viewer comes or goes under it (ProfileSurface). */
  wipe?: boolean;
  onClose: () => void;
  /** The person left the profile (Back, swipe, a tab): it stays closed. Falls back to onClose. */
  onDismiss?: () => void;
  onOpenComplete?: () => void;
  /** The closing page is fully gone, so its content can be dropped. */
  onCloseComplete?: () => void;
  /** iPhone: the profile's window is really on screen. */
  onWindowShown?: () => void;
  /** iPhone: the window could not be put up over the current page. */
  onNeverShown?: () => void;
  usernameOrAddress?: string | null;
  /** Closed but kept built for a quick return: drawn nowhere, plays nothing. */
  parked?: boolean;
  initialHeightPct?: number;
  embedded?: boolean;
}

/** Once the app has settled after launch. */
const BAR_AHEAD_MS = 5000;

let ProfileContent: ComponentType<UserProfileBottomSheetProps> | undefined;
function content() {
  // Memoised so a render that changes nothing the page reads skips it (see contentVisible).
  return ProfileContent ??= memo(require('./UserProfilePageContent').default);
}

/** Paint and move the light page before evaluating the profile's feed and hooks. */
export default function UserProfileBottomSheet(props: UserProfileBottomSheetProps) {
  usePerfProbe("ProfileSheet");
  const { visible, held, wipe, usernameOrAddress, embedded, onClose, onDismiss = onClose, onOpenComplete, onCloseComplete, onWindowShown, onNeverShown, parked = false, covering = false, seeThrough = false } = props;
  const [readyIdentifier, setReadyIdentifier] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const completion = useRef({ usernameOrAddress, onOpenComplete });
  completion.current = { usernameOrAddress, onOpenComplete };
  const complete = useCallback(() => {
    if (!visibleRef.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setReadyIdentifier(completion.current.usernameOrAddress ?? null);
    completion.current.onOpenComplete?.();
  }, []);
  useEffect(() => {
    if (!usernameOrAddress) setReadyIdentifier(null);
    if (!visible || embedded) return;
    // Covers an interrupted/missing native event and replacing an already-open
    // profile. Closing before this fires cancels the deferred mount.
    timer.current = setTimeout(complete, wipe ? PROFILE_WIPE_BACK_MS + 200 : PROFILE_OPEN_MS + 100);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
  }, [visible, embedded, wipe, usernameOrAddress, complete]);

  const ready = !!usernameOrAddress && (embedded || readyIdentifier === usernameOrAddress);
  // The page follows `visible` one render later. Closing re-rendered the whole
  // page (~80ms on a Galaxy S24+) before the close animation could start; now
  // the animation starts at once and the page catches up while it runs.
  const contentVisible = useDeferredValue(visible);
  const Content = ready ? content() : null;
  // The opening placeholder stays over the page until the page has its person,
  // then dissolves. Swapped at once, a canvas theme showed bare wallpaper with
  // a second, fainter placeholder on it before the profile came up.
  const reducedMotion = useReducedMotion();
  const { busy, covered, hides, fading, dropped, gone } = useShellCover(!!Content, { reducedMotion, off: embedded });
  // The profile brings its own bottom bar, but only once it has built. Until
  // then the opening page covered the bar underneath, so the bar blinked out
  // for ~0.4s on every profile open. Hold one in place until the page's own
  // takes over. On Android it sits over the fading page so it never moves;
  // on iPhone it is part of the page's window and fades in with it.
  const holdBar = visible && (!Content || covered);
  // Building it takes ~50ms on a Galaxy S24+, and in the render that starts the
  // opening it held the fade back: on Android it is built ahead, in a quiet
  // moment, and then only comes into view. Before that it joins one render
  // late, and the real bar still shows through the page while it fades in.
  const android = Platform.OS === 'android';
  const holdBarLater = useDeferredValue(holdBar);
  const [barReady, setBarReady] = useState(false);
  useEffect(() => {
    if (!android || embedded) return;
    const ready = setTimeout(() => startTransition(() => setBarReady(true)), BAR_AHEAD_MS);
    return () => clearTimeout(ready);
  }, [android, embedded]);
  if (embedded) return Content ? <Content {...props} /> : null;
  const barUp = holdBar && (!android || barReady || holdBarLater);
  const bar = barUp || barReady ? (
    <View collapsable={false} style={barUp ? StyleSheet.absoluteFill : styles.away} pointerEvents={barUp ? 'box-none' : 'none'}
      accessibilityElementsHidden={!barUp} importantForAccessibility={barUp ? 'auto' : 'no-hide-descendants'}>
      {/* On iPhone it stands in the profile's own window, which reaches the bottom of the screen. */}
      <StandaloneTabBar onBeforeNavigate={onDismiss} onScreen={barUp} overKeys={!android} />
    </View>
  ) : null;
  const shell = <RouteLoadingShell profile who={usernameOrAddress} onBack={onDismiss} />;
  return <>
    <ProfileSurface visible={visible} held={held} wipe={wipe} keepMounted={!!usernameOrAddress} onClose={onDismiss} onOpenComplete={complete} onCloseComplete={onCloseComplete} onWindowShown={onWindowShown} onNeverShown={onNeverShown}>
      {/* Until the page under it is out of the way, and from the moment it is
          back, the profile is solid: a canvas theme's page is see-through.
          Not where that page fades out of the way instead (UnderProfile). */}
      {seeThrough ? null : <PageBacking solid={!covering} />}
      {/* A parked profile holds no players and runs no ambient motion. */}
      <FeedPlaybackActiveContext.Provider value={!parked}>
        <ProfileSongVisibleContext.Provider value={visible && !parked}>
          {Content ? <RouteBusyContext.Provider value={busy}>
            <UnderShell covered={hides} fading={fading} duration={SHELL_REVEAL_MS}>
              <Content {...props} visible={contentVisible} />
            </UnderShell>
          </RouteBusyContext.Provider> : null}
          {/* One copy from the tap until it has dissolved (ShellCover). */}
          {(Content ? covered : visible || usernameOrAddress)
            ? <ShellCover over={!!Content} fading={fading} dropped={dropped} duration={SHELL_REVEAL_MS} onGone={gone}>{shell}</ShellCover> : null}
        </ProfileSongVisibleContext.Provider>
      </FeedPlaybackActiveContext.Provider>
      {android ? null : bar}
    </ProfileSurface>
    {android ? bar : null}
  </>;
}

const styles = StyleSheet.create({ away: { ...StyleSheet.absoluteFillObject, ...PUT_AWAY } });
