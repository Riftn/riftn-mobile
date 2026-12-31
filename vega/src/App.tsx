import * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  useHideSplashScreenCallback,
  usePreventHideSplashScreen,
} from '@amazon-devices/react-native-kepler';
import { WebView } from '@amazon-devices/webview';

/**
 * Riftn TV on Fire TV sticks that run Vega OS, which has no Android.
 *
 * The app itself is the web build served from riftn.com, so a fix reaches every
 * stick without a store review. This opens it, closes the app when it asks, and
 * is what the viewer sees when the stick has no connection.
 */
const APP = 'https://riftn.com/samsung-tv/';
const WAIT_MS = 30_000;

export const App = () => {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const ready = useRef(false);
  const active = useRef(0);

  usePreventHideSplashScreen();
  const hideSplash = useHideSplashScreenCallback();

  const fail = () => {
    // Once it is running, the app shows its own connection notice.
    if (attempt !== active.current || ready.current) return;
    active.current++;
    setFailed(true);
    hideSplash();
  };

  useEffect(() => {
    if (failed) return;
    const timer = setTimeout(fail, WAIT_MS);
    return () => clearTimeout(timer);
  }, [attempt, failed]);

  const opened = () => {
    ready.current = true;
    hideSplash();
  };

  const onMessage = (data: string) => {
    if (attempt !== active.current) return;
    let request: { riftnTv?: string } | null = null;
    try {
      request = JSON.parse(data);
    } catch {
      return;
    }
    if (request?.riftnTv === 'ready') opened();
    else if (request?.riftnTv === 'exit') BackHandler.exitApp();
  };

  if (failed) {
    return (
      <View style={styles.help}>
        <Text style={styles.text}>Could not reach Riftn. Check the connection.</Text>
        <Pressable
          hasTVPreferredFocus
          style={styles.button}
          onPress={() => {
            ready.current = false;
            setAttempt(active.current);
            setFailed(false);
          }}
        >
          <Text style={styles.label}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <WebView
        key={attempt}
        style={styles.web}
        source={{ uri: APP }}
        hasTVPreferredFocus
        javaScriptEnabled
        domStorageEnabled
        // Back goes to the app, which knows what is open.
        allowSystemKeyEvents
        allowsDefaultMediaControl
        mediaPlaybackRequiresUserAction={false}
        onMessage={(event) => onMessage(event.nativeEvent.data)}
        onError={(event) => {
          if (event.nativeEvent.url === APP) fail();
        }}
        onHttpError={(event) => {
          if (event.nativeEvent.isMainFrame) fail();
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#010305' },
  web: { flex: 1, backgroundColor: '#010305' },
  help: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#010305' },
  text: { color: '#ffffff', fontSize: 34 },
  button: { marginTop: 40, paddingVertical: 20, paddingHorizontal: 44, borderRadius: 20, backgroundColor: '#f4f4f5' },
  label: { color: '#09090b', fontSize: 32, fontWeight: '600' },
});
