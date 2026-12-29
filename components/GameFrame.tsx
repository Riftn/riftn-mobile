import React, { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import env from '../config/env';
import { BackHandler } from '../lib/remoteKeys';
import { gameMessage } from '../services/games.service';

export interface GameFrameProps {
  url: string;
  onReady: () => void;
  onExit: () => void;
  onFail: () => void;
}

/**
 * The page a game runs in. It holds the focus, so the remote and any gamepad
 * go straight to the game. Back is the one key Android keeps for itself, and
 * it goes to the game too, whose menu has Leave game in it.
 */
export function GameFrame({ url, onReady, onExit, onFail }: GameFrameProps) {
  const view = useRef<WebView>(null);
  const ready = useRef(false);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!ready.current) return false;
      view.current?.injectJavaScript('window.riftnTvBack && window.riftnTvBack(); true;');
      return true;
    });
    return () => sub.remove();
  }, []);

  return (
    <WebView
      ref={view}
      source={{ uri: url }}
      style={styles.view}
      hasTVPreferredFocus
      focusable
      mediaPlaybackRequiresUserAction={false}
      allowsInlineMediaPlayback
      domStorageEnabled
      setSupportMultipleWindows={false}
      onShouldStartLoadWithRequest={(request) => !request.isTopFrame || request.url.startsWith(`${env.APP_ORIGIN}/tv-play/`)}
      onLoadEnd={() => view.current?.requestFocus()}
      onMessage={(event) => {
        const message = gameMessage(event.nativeEvent.data);
        if (message === 'ready') {
          ready.current = true;
          onReady();
        } else if (message === 'exit') onExit();
      }}
      onError={onFail}
      // Android closes a page that ran out of memory.
      onRenderProcessGone={onFail}
    />
  );
}

const styles = StyleSheet.create({
  view: { flex: 1, backgroundColor: '#010305' },
});
