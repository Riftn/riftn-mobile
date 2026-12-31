import { xboxBridge } from './xbox';

/** Standard button mask, two sticks and two triggers. No device or account identifiers. */
export type ArcadePad = [number, number, number, number, number, number, number];
const PREFIX = 'controllers:';

export function decodePads(message: unknown): ArcadePad[] | null {
  if (typeof message !== 'string' || !message.startsWith(PREFIX) || message.length > 512) return null;
  try {
    const pads: unknown = JSON.parse(message.slice(PREFIX.length));
    if (!Array.isArray(pads) || pads.length > 4) return null;
    for (const values of pads) {
      if (!Array.isArray(values) || values.length !== 7 || !values.every(Number.isFinite)) return null;
      const [mask, x, y, rx, ry, lt, rt] = values;
      if (!Number.isInteger(mask) || mask < 0 || mask > 65535) return null;
      if (Math.max(Math.abs(x), Math.abs(y), Math.abs(rx), Math.abs(ry)) > 1) return null;
      if (lt < 0 || lt > 1 || rt < 0 || rt > 1) return null;
    }
    return pads;
  } catch {
    return null;
  }
}

/**
 * Both ends must opt in. Old game pages keep the remote key path. An older
 * package ignores the request and continues to send its normal buttons.
 */
export function connectArcadePads(
  origin: string,
  announcement: unknown,
  send: (pads: ArcadePad[]) => void,
): (() => void) | undefined {
  const bridge = xboxBridge();
  if (!bridge || origin !== 'https://riftn.com') return;
  const message = announcement as { riftnTv?: unknown; controllers?: unknown } | null;
  if (message?.riftnTv !== 'ready' || message.controllers !== 1) return;

  let active = true;
  let hidden = false;
  const read = ({ data }: MessageEvent) => {
    if (!active) return;
    if (data === 'hide') {
      hidden = true;
      send([]);
    } else if (data === 'show') {
      hidden = false;
    } else if (!hidden) {
      const pads = decodePads(data);
      if (pads) send(pads);
    }
  };
  let requested = false;
  const stop = () => {
    if (!active) return;
    active = false;
    try { bridge.removeEventListener('message', read); } catch { /* Detached host. */ }
    if (requested) {
      try { bridge.postMessage('controllers:off'); } catch { /* Continue releasing the frame. */ }
    }
  };
  try {
    bridge.addEventListener('message', read);
    requested = true;
    bridge.postMessage('controllers:on');
    return stop;
  } catch {
    stop();
    return undefined;
  }
}
