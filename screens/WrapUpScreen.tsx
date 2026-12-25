/**
 * WrapUpScreen
 * ============
 * Your year on Riftn, full screen. riftn.com/<you>/2026wrapup draws it (story
 * viewer, song, page turns) and this screen opens it already signed in, then
 * does what a web view can't: save or share a picture, and start a post or a
 * story with it. The session is handed over in memory only (libs/year-wrap).
 *
 * It is private, so it is always the signed-in person's own, whatever name was
 * in the link that led here.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Share, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { WebView } from 'react-native-webview';
import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system/legacy';
import { DeHubLoader } from '../components/DeHubLoader';
import { KitButton } from '../components/page/PageKit';
import { useUser } from '../context/AuthContext';
import { useOpenSignIn } from '../hooks/useOpenSignIn';
import { copyImage, saveToLibrary } from '../libs/assistantMedia';
import { getAuthToken, getTokenExpiresAt } from '../libs/auth.utils';
import { openInApp } from '../libs/links.utils';
import { createLogger } from '../libs/logger';
import { toastError, toastSuccess } from '../libs/toast';
import { tokenRefreshManager } from '../libs/token-refresh';
import { WRAP_YEAR, isWrapUpPage, readWrapUpMessage, wrapUpAppUrl, wrapUpScript, type WrapUpMessage } from '../libs/year-wrap';
import { canSharePicture, sharePicture } from '../modules/media-bridge';
import { ScreenNames } from '../navigation/ScreenNames';
import type { AppStackParamList } from '../navigation/types';
import { openPhotoMoment } from '../store/stories.store';
import { WEBSITE_LINK } from '../config/links';

const logger = createLogger('WrapUp');
const DIR = `${FileSystem.cacheDirectory ?? ''}wrap-up/`;
/** A page's picture is always this size (web's year-card). */
const PICTURE = { width: 1080, height: 1350 };
/** Shown anyway after this long, so a page that never says it is ready is still reachable. */
const COVER_MS = 15_000;

async function keepPicture(picture: string): Promise<{ uri: string; mimeType: string }> {
  const png = picture.startsWith('iVBOR');
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => undefined);
  const uri = `${DIR}my-${WRAP_YEAR}-${Date.now()}.${png ? 'png' : 'jpg'}`;
  await FileSystem.writeAsStringAsync(uri, picture, { encoding: FileSystem.EncodingType.Base64 });
  return { uri, mimeType: png ? 'image/png' : 'image/jpeg' };
}

export default function WrapUpScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const focused = useIsFocused();
  const openSignIn = useOpenSignIn();
  const user = useUser();
  const wallet = (user?.walletAddress || user?.address || '').toLowerCase();
  const web = useRef<WebView>(null);
  const [attempt, setAttempt] = useState(0);
  const [script, setScript] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  const person = useRef(user);
  person.current = user;
  useEffect(() => {
    setScript(null);
    setReady(false);
    setFailed(false);
    if (!wallet) return;
    let alive = true;
    void (async () => {
      try {
        await tokenRefreshManager.ensureFreshToken().catch(() => undefined);
        const [token, expiresAt] = await Promise.all([getAuthToken(), getTokenExpiresAt()]);
        if (!alive) return;
        if (!token) return setFailed(true);
        const me = person.current;
        setScript(wrapUpScript({
          token,
          expiresAt: expiresAt ?? Date.now() + 10 * 60_000,
          wallet,
          user: { address: wallet, username: me?.username ?? null, displayName: me?.displayName ?? null, avatarImageUrl: me?.avatarImageUrl ?? null },
        }));
      } catch (error) {
        logger.warn('Could not prepare the wrap up', { error });
        if (alive) setFailed(true);
      }
    })();
    return () => { alive = false; };
  }, [wallet, attempt]);

  useEffect(() => {
    if (!script || ready || failed) return;
    const timer = setTimeout(() => setReady(true), COVER_MS);
    return () => clearTimeout(timer);
  }, [script, ready, failed]);

  // The composer, the story maker or another app is in front: its song waits.
  const rest = useCallback((away: boolean) => {
    web.current?.injectJavaScript(`window.__riftnYearAway=${away};window.dispatchEvent(new Event('riftn-year-away'));true;`);
  }, []);
  useEffect(() => {
    rest(!focused);
    const sub = AppState.addEventListener('change', (state) => rest(state !== 'active' || !focused));
    return () => sub.remove();
  }, [focused, ready, rest]);

  const close = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate(ScreenNames.Root as never);
  }, [navigation]);

  const busy = useRef(false);
  const handle = useCallback(async (message: WrapUpMessage) => {
    if (message.do === 'ready') return setReady(true);
    if (message.do === 'close') return close();
    if (message.do === 'open') return void openInApp(`${WEBSITE_LINK}${message.path}`);
    if (message.do === 'copy') {
      await Clipboard.setStringAsync(message.text);
      return toastSuccess(t('wrapUp.linkCopied', { defaultValue: 'Link copied' }));
    }
    if (busy.current) return;
    busy.current = true;
    try {
      const { uri, mimeType } = await keepPicture(message.picture);
      if (message.do === 'save') await saveToLibrary(uri, 'image');
      else if (message.do === 'post') {
        navigation.navigate(ScreenNames.Upload, {
          tab: 'feed',
          initialText: t('wrapUp.postText', { year: WRAP_YEAR, defaultValue: 'My {{year}} on Riftn' }),
          images: [{ uri, ...PICTURE, mimeType }],
        });
      } else if (message.do === 'story') openPhotoMoment({ uri, ...PICTURE, mimeType });
      else if (Platform.OS === 'ios') await Share.share({ url: uri });
      else if (!canSharePicture()) await copyImage(uri);
      else if (!sharePicture(await FileSystem.getContentUriAsync(uri))) throw new Error('No share screen');
    } catch (error) {
      logger.warn('Wrap up picture failed', { what: message.do, error });
      toastError(t('wrapUp.pictureFailed', { defaultValue: "Couldn't make your picture. Try again." }));
    } finally {
      busy.current = false;
    }
  }, [close, navigation, t]);

  const title = t('wrapUp.title', { year: WRAP_YEAR, defaultValue: 'Your {{year}}' });
  const again = () => { setFailed(false); setAttempt((n) => n + 1); };
  const covered = !wallet || failed || !ready;

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <StatusBar barStyle="light-content" />
      {!!script && !failed && (
        <WebView
          key={`${wallet}:${attempt}`}
          ref={web}
          source={{ uri: wrapUpAppUrl(wallet) }}
          style={styles.web}
          containerStyle={styles.web}
          injectedJavaScriptBeforeContentLoaded={script}
          injectedJavaScriptBeforeContentLoadedForMainFrameOnly
          javaScriptEnabled
          domStorageEnabled
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          androidLayerType="hardware"
          bounces={false}
          overScrollMode="never"
          setSupportMultipleWindows={false}
          allowFileAccess={false}
          mixedContentMode="never"
          originWhitelist={['https://*', 'about:*']}
          onShouldStartLoadWithRequest={(request) => {
            // Frames inside the page are the page's business; the page itself never leaves the wrap up.
            if (request.isTopFrame === false || request.url === 'about:blank' || isWrapUpPage(request.url)) return true;
            // Sent elsewhere before it ever showed: nobody tapped a link, so offer Retry and Close, not a browser.
            if (!ready) setFailed(true);
            else if (/^https:\/\//i.test(request.url)) void openInApp(request.url);
            return false;
          }}
          onError={() => setFailed(true)}
          onHttpError={({ nativeEvent }) => { if (isWrapUpPage(nativeEvent.url)) setFailed(true); }}
          onContentProcessDidTerminate={again}
          onRenderProcessGone={again}
          onMessage={({ nativeEvent }) => {
            if (!isWrapUpPage(nativeEvent.url)) return;
            const message = readWrapUpMessage(nativeEvent.data);
            if (message) void handle(message);
          }}
        />
      )}
      {covered && (
        <View style={[StyleSheet.absoluteFill, styles.cover]}>
          {!wallet ? (
            <>
              <Text style={styles.title}>{t('wrapUp.signIn', { year: WRAP_YEAR, defaultValue: 'Sign in to see your {{year}}' })}</Text>
              <KitButton variant="primary" label={t('common.signIn')} onPress={() => openSignIn()} />
              <KitButton variant="quiet" label={t('common.close')} onPress={close} />
            </>
          ) : failed ? (
            <>
              <Text style={styles.title}>{t('wrapUp.loadFailed', { defaultValue: "Couldn't load your year" })}</Text>
              <KitButton variant="primary" label={t('common.retry')} onPress={again} />
              <KitButton variant="quiet" label={t('common.close')} onPress={close} />
            </>
          ) : (
            <View accessibilityRole="progressbar" accessibilityLabel={title}><DeHubLoader size={64} /></View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  web: { flex: 1, backgroundColor: '#000' },
  cover: { backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  title: { color: '#fff', fontSize: 18, fontWeight: '600', textAlign: 'center', marginBottom: 8 },
});
