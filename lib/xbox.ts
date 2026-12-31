/** Only the top-level TV document in the console package speaks this protocol. */
interface ConsoleBridge {
  postMessage(message: string): void;
  addEventListener(type: 'message', handler: (event: MessageEvent) => void): void;
  removeEventListener(type: 'message', handler: (event: MessageEvent) => void): void;
}

type HostWindow = { top: unknown; location: { href: string }; chrome?: { webview?: ConsoleBridge } };

export function xboxBridge(
  page: HostWindow | undefined = typeof window === 'undefined' ? undefined : window,
): ConsoleBridge | undefined {
  if (!page || page.top !== page || page.location?.href !== 'https://riftn.com/samsung-tv/?host=xbox-v1') return;
  const bridge = page.chrome?.webview;
  if (typeof bridge?.postMessage !== 'function' ||
      typeof bridge.addEventListener !== 'function' ||
      typeof bridge.removeEventListener !== 'function') return;
  return bridge;
}

export type ConsoleMessage = 'ready' | 'exit' | 'hold' | 'release' | 'playing' | 'paused' | 'stopped'
  | 'controllers:on' | 'controllers:off';

export function tellXbox(message: ConsoleMessage): void {
  try { xboxBridge()?.postMessage(message); } catch { /* The host may already be closing. */ }
}

export const consoleCommands = [
  'back', 'play', 'pause', 'rewind', 'fastForward', 'hide', 'show',
  'pad:neutral', 'pad:up', 'pad:down', 'pad:left', 'pad:right', 'pad:select',
  'pad:back', 'pad:playPause', 'pad:rewind', 'pad:fastForward',
] as const;
export type ConsoleCommand = (typeof consoleCommands)[number];

export function onXboxCommand(receive: (command: ConsoleCommand) => void): () => void {
  const bridge = xboxBridge();
  let active = true;
  const onMessage = ({ data }: MessageEvent) => {
    if (active && consoleCommands.some((command) => command === data)) receive(data);
  };
  const stop = () => {
    if (!active) return;
    active = false;
    try { bridge?.removeEventListener('message', onMessage); } catch { /* Detached host. */ }
  };
  try { bridge?.addEventListener('message', onMessage); } catch { stop(); }
  return stop;
}
