/**
 * What the web app asks of the store package that opened it.
 *
 * Only the package gets the TV's own functions, so the app passes these on. On
 * a Samsung TV it runs in the package's frame (samsung/app/index.html), and on
 * a Vega OS Fire TV in its web view (vega/src/App.tsx). In a normal browser
 * nobody answers.
 */
import { tellXbox, xboxBridge } from './xbox';

type TvRequest = { riftnTv: 'ready' } | { riftnTv: 'exit' } | { riftnTv: 'holdScreen'; on: boolean };

const fireTv = (): { postMessage: (data: string) => void } | undefined =>
  typeof window === 'undefined' ? undefined : (window as any).ReactNativeWebView;

export function isFireTv(): boolean {
  return !!fireTv();
}

function ask(request: TvRequest): void {
  if (xboxBridge()) {
    // Xbox waits for the first React render before dropping the launch cover.
    if (request.riftnTv === 'exit') tellXbox('exit');
    if (request.riftnTv === 'holdScreen') tellXbox(request.on ? 'hold' : 'release');
    return;
  }
  const bridge = fireTv();
  if (bridge) {
    bridge.postMessage(JSON.stringify(request));
    return;
  }
  // A packaged page has no web address to name as the receiver.
  if (window.parent !== window) window.parent.postMessage(request, '*');
}

/** The app is on screen, so the package can take its loading picture away. */
export function appReady(): void {
  ask({ riftnTv: 'ready' });
}

export function closeApp(): void {
  ask({ riftnTv: 'exit' });
}

/** Keeps the TV from starting its screen saver over a playing video. */
export function holdScreen(on: boolean): void {
  ask({ riftnTv: 'holdScreen', on });
}
