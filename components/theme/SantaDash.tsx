import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { WebView as WebViewHandle, WebViewMessageEvent } from 'react-native-webview';
import { useTranslation } from 'react-i18next';
import { useAuthState, useUser } from '../../context/AuthContext';
import { getAuthToken } from '../../libs/auth.utils';
import { readSantaEvent, santaDashTitle, santaDashUrl } from '../../libs/santaDash';
import { supabase } from '../../services/supabase';
import Icon from '../ui/Icon';

const source = { uri: santaDashUrl };

function Flight({ close }: { close: () => void }) {
  const { WebView } = require('react-native-webview') as typeof import('react-native-webview');
  const ref = useRef<WebViewHandle>(null);
  const { t } = useTranslation();
  const { isSignedIn } = useAuthState();
  const user = useUser();
  const insets = useSafeAreaInsets();
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (state !== 'loading') return;
    const timer = setTimeout(() => setState('failed'), 30000);
    return () => clearTimeout(timer);
  }, [state, attempt]);

  useEffect(() => {
    const pause = () => ref.current?.injectJavaScript("window.dispatchEvent(new Event('santa:pause')); true;");
    const change = AppState.addEventListener('change', next => { if (next !== 'active') pause(); });
    const blur = AppState.addEventListener('blur', pause);
    return () => { change.remove(); blur.remove(); };
  }, []);

  // Only the finished gift count crosses the bridge. Keep the session in the app.
  const submit = async (score: number) => {
    if (!isSignedIn || !(user?.walletAddress || user?.address)) return;
    const token = await getAuthToken();
    if (!token) return;
    const { data, error } = await supabase.functions.invoke<{ improved?: boolean }>('santa-score', {
      body: { score, username: (user.username || user.displayName || '').trim() || null },
      headers: { 'x-dehub-token': token },
    });
    if (!error && data?.improved) {
      ref.current?.injectJavaScript("window.dispatchEvent(new Event('santa:saved')); true;");
    }
  };

  const message = ({ nativeEvent }: WebViewMessageEvent) => {
    const event = readSantaEvent(nativeEvent.url, nativeEvent.data);
    if (event?.type === 'santa:exit') close();
    if (event?.type === 'santa:ready') setState('ready');
    if (event?.type === 'santa:score' && state === 'ready') void submit(event.score).catch(() => {});
  };
  const fail = () => setState('failed');

  return (
    <Modal visible animationType="fade" onRequestClose={close} statusBarTranslucent
      supportedOrientations={['portrait', 'landscape-left', 'landscape-right']}>
      <View style={[styles.page, { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
        {state !== 'failed' && (
          <WebView
            ref={ref}
            key={attempt}
            source={source}
            style={styles.page}
            originWhitelist={['https://riftn.com']}
            onShouldStartLoadWithRequest={({ url }) => url === santaDashUrl}
            onMessage={message}
            onError={fail}
            onHttpError={({ nativeEvent }) => { if (nativeEvent.url === santaDashUrl) fail(); }}
            onContentProcessDidTerminate={fail}
            onRenderProcessGone={fail}
            allowsInlineMediaPlayback
            javaScriptCanOpenWindowsAutomatically={false}
            allowFileAccess={false}
            scrollEnabled={false}
            bounces={false}
          />
        )}
        {state !== 'ready' && (
          <View style={styles.cover}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={close}
              style={[styles.close, { top: insets.top + 8, right: insets.right + 10 }]}>
              <Icon name="X" size={22} color="#ffffff" />
            </Pressable>
            <Text style={styles.title}>{santaDashTitle}</Text>
            {state === 'loading' ? <ActivityIndicator color="#bde8ff" /> : (
              <Pressable style={styles.retry} accessibilityRole="button" onPress={() => {
                setAttempt(n => n + 1);
                setState('loading');
              }}>
                <Text style={styles.play}>{t('common.tryAgain')}</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </Modal>
  );
}

export default function SantaDash() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable style={styles.row} accessibilityRole="button" onPress={() => setOpen(true)}>
        <Image source={{ uri: 'https://riftn.com/santa-sleigh.png' }} style={styles.sleigh} contentFit="contain" accessible={false} />
        <Text style={styles.name}>{santaDashTitle}</Text>
        <Icon name="Play" size={16} color="#dbf1ff" />
        <Text style={styles.play}>{t('arcadeCard.play')}</Text>
      </Pressable>
      {open && <Flight close={() => setOpen(false)} />}
    </>
  );
}

const styles = StyleSheet.create({
  row: { marginTop: 12, borderRadius: 16, borderWidth: 1, borderColor: '#a5eaff4a', backgroundColor: '#06243ce6',
    paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
  sleigh: { width: 66, height: 40 },
  name: { flex: 1, color: '#ffffff', fontWeight: '800', fontSize: 16 },
  play: { flexShrink: 1, color: '#dbf1ff', fontWeight: '600', fontSize: 14 },
  page: { flex: 1, backgroundColor: '#06152b' },
  cover: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 20, backgroundColor: '#06152b' },
  title: { color: '#ffdc72', fontSize: 30, fontWeight: '900' },
  close: { position: 'absolute', width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  retry: { paddingHorizontal: 24, paddingVertical: 15, borderRadius: 24, backgroundColor: '#153f61' },
});
