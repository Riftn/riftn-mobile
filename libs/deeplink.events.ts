/**
 * Lightweight event bus for deep-link side-effects that need access to
 * React context (e.g. opening the profile bottom-sheet from a URL).
 *
 * `getStateFromPath` runs outside of React, so it can't call hooks.
 * Instead it pushes the username here and a hook inside the context tree
 * picks it up.
 */

type ProfileHandler = (username: string) => void;

let _handler: ProfileHandler | null = null;
let _onAPage: (() => boolean) | null = null;
/**
 * A profile link that arrives before the sheet provider mounts. That is every
 * cold start from a link: NavigationContainer resolves the initial URL before
 * it renders its children, so the provider that registers the handler does not
 * exist yet and the link used to be dropped — the app opened on Home and the
 * profile never appeared. Parked and replayed, as stage links are below.
 */
let _pendingProfile: string | null = null;

/**
 * Called from a React context (UserProfileSheetProvider) to register a handler.
 * `onAPage`: whether the app is past its first screen, so a profile can open
 * over whatever is showing.
 */
export function setProfileDeepLinkHandler(handler: ProfileHandler | null, onAPage?: () => boolean) {
  _handler = handler;
  _onAPage = handler && onAPage ? onAPage : null;
  if (handler && _pendingProfile) {
    const pending = _pendingProfile;
    _pendingProfile = null;
    setTimeout(() => handler(pending), 350);
  }
}

/**
 * True when a profile can open right where the reader is. The trip to Home
 * first closed their page and showed Home for half a second before the profile.
 */
export function profileOpensInPlace(): boolean {
  try { return !!_handler && !!_onAPage?.(); } catch { return false; }
}

/** Called from getStateFromPath (or subscribe) when a /:username link is detected. */
export function emitProfileDeepLink(username: string) {
  if (_handler) {
    // Slight delay so navigation state settles first
    setTimeout(() => _handler?.(username), 350);
  } else {
    _pendingProfile = username;
  }
}

type CloseHandler = () => void;

let _closeProfileHandler: CloseHandler | null = null;

/** Called from UserProfileSheetProvider so a link can close an open profile. */
export function setProfileSheetCloser(handler: CloseHandler | null) {
  _closeProfileHandler = handler;
}

/**
 * A link that arrives while the app is open closes an open profile first. The
 * profile sheet sits above the whole navigator, so the page a link opened used
 * to land underneath it and nothing seemed to happen: on the iOS simulator
 * every link after a profile link stayed on that profile. A profile link
 * reopens the sheet with its own person 350ms later.
 */
export function closeProfileSheetForLink() {
  _closeProfileHandler?.();
}

/**
 * A stage invite link, in either shape the web app hands out: `/stage/<uuid>`
 * (the original) or `/stages/<n>` (the short share form backed by
 * audio_spaces.short_id). Exactly one of the two ids is set; neither means
 * "just open Stages", which is what a bare /stages link should do.
 *
 * Stages are modals here rather than a screen, so React Navigation has nothing
 * to route to — the same reason profiles go through this bus.
 */
export type StageDeepLink = { startSeconds?: number; id?: string; shortId?: number };

type StageHandler = (link: StageDeepLink) => void;

let _stageHandler: StageHandler | null = null;
/**
 * A link that arrives before the handler registers — a cold start, where the
 * URL is delivered while the provider tree is still mounting — is parked here
 * and replayed on the next registration. Without it, opening the app FROM a
 * stage link would do nothing, while tapping one with the app already running
 * worked; that difference is exactly the case an invite link is for.
 */
let _pendingStageLink: StageDeepLink | null = null;

/** Called from StagesModalsHost, which sits inside StageProvider. */
export function setStageDeepLinkHandler(handler: StageHandler | null) {
  _stageHandler = handler;
  if (handler && _pendingStageLink) {
    const pending = _pendingStageLink;
    _pendingStageLink = null;
    setTimeout(() => handler(pending), 350);
  }
}

/** Called from getStateFromPath when a stage invite link is detected. */
export function emitStageDeepLink(link: StageDeepLink) {
  if (_stageHandler) {
    setTimeout(() => _stageHandler?.(link), 350);
  } else {
    _pendingStageLink = link;
  }
}

/**
 * A moment link tapped inside the app (a chat card, a link in a post). The
 * moment opens straight over the page it was tapped on, so closing it goes
 * back there. Routing it as a URL put Home up first and left the viewer
 * sitting over Home. False when nothing is listening yet (signed out, cold
 * start): the link then goes through the router as before.
 */
export type MomentLink = { id: string; reply?: boolean };

let _momentHandler: ((link: MomentLink) => void) | null = null;

/** Called from SharedMediaLink, which owns the moment checks. */
export function setMomentLinkHandler(handler: ((link: MomentLink) => void) | null) {
  _momentHandler = handler;
}

export function emitMomentLink(link: MomentLink): boolean {
  if (!_momentHandler) return false;
  _momentHandler(link);
  return true;
}
