import React, { useEffect, useRef } from 'react';
import { giveKeysTo } from '../lib/remote.web';
import { connectArcadePads } from '../lib/arcadePads';
import { holdScreen } from '../lib/samsung';
import { gameMessage } from '../services/games.service';
import type { GameFrameProps } from './GameFrame';

/** GameFrame for the Samsung and Fire TV (Vega) build, which is a page itself. */
export function GameFrame({ url, onReady, onExit }: GameFrameProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  const calls = useRef({ onReady, onExit });
  calls.current = { onReady, onExit };

  useEffect(() => {
    let stopPads: (() => void) | undefined;
    const origin = new URL(url).origin;
    const toGame = (message: object) => frame.current?.contentWindow?.postMessage({ source: 'tv-host', ...message }, origin);
    const onMessage = (event: MessageEvent) => {
      if (!frame.current || event.source !== frame.current.contentWindow || event.origin !== origin) return;
      const message = gameMessage(event.data);
      if (message === 'ready') {
        stopPads ??= connectArcadePads(origin, event.data, (pads) => toGame({ type: 'controllers', pads }));
        ready.current = true;
        calls.current.onReady();
        frame.current.focus();
      } else if (message === 'exit') calls.current.onExit();
    };
    window.addEventListener('message', onMessage);
    const release = giveKeysTo((event) => {
      const isBack = [27, 461, 10009].includes(event.keyCode);
      if (!ready.current) {
        if (isBack && event.type === 'keydown') calls.current.onExit();
        return;
      }
      frame.current?.focus();
      toGame({ type: 'key', down: event.type === 'keydown', key: event.keyCode, repeat: event.repeat });
    });
    holdScreen(true);
    return () => {
      window.removeEventListener('message', onMessage);
      stopPads?.();
      ready.current = false;
      release();
      holdScreen(false);
      window.focus();
    };
  }, [url]);

  return (
    <iframe
      ref={frame}
      src={url}
      title="Game"
      allow="autoplay; fullscreen; gamepad; focus-without-user-activation"
      onLoad={() => frame.current?.focus()}
      style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 0, backgroundColor: '#010305' }}
    />
  );
}
