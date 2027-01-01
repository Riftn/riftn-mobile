import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { WebView } from 'react-native-webview';
import { useTranslation } from 'react-i18next';
import { BACKDROPS, drawLoader, OPEN_MS } from '../../libs/arcade-loader';

/** The dark every loading screen starts from, and the page before it. */
export const LOADER_BG = '#05070c';
/** How long somebody waits before they are offered to look for themselves. */
const OFFER_MS = 20_000;
/** The picture gets this long to appear before the game starts to load anyway. */
const DRAW_CAP_MS = 700;

interface GameLoaderProps {
  slug: string;
  /** The game is there: the screen parts over it, then `onGone`. */
  open: boolean;
  onGone: () => void;
  title: string;
  /** How fast the bar fills: it is 63% full after this long. */
  tauMs: number;
  /** What the game complained about on its way up. */
  fault?: string;
  /** The picture stands: from here on the game may keep the web view busy. */
  onDrawn: () => void;
  onDismiss: () => void;
}

/**
 * The Riftn Games loading screen, the same one the web draws
 * (src/components/app/arcade/loaders/loader.ts there; copy it when it changes).
 * A game with a loading screen of its own only gets the colour of that one.
 */
export default function GameLoader({ slug, open, onGone, title, tauMs, fault, onDrawn, onDismiss }: GameLoaderProps) {
  const { t } = useTranslation();
  const still = useReducedMotion();
  const html = useMemo(
    () => `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>html,body{height:100%;margin:0;overflow:hidden}</style><body>${BACKDROPS[slug] ? `<div style="height:100%;background:${BACKDROPS[slug]}"></div>` : drawLoader(title, tauMs, still)}`,
    [slug, title, tauMs, still],
  );
  const screen = useRef<WebView>(null);
  const latest = useRef({ onDrawn, onGone });
  latest.current = { onDrawn, onGone };
  useEffect(() => {
    if (!open) return;
    if (!BACKDROPS[slug]) screen.current?.injectJavaScript("document.querySelector('.gl').setAttribute('data-open','');true;");
    const gone = setTimeout(() => latest.current.onGone(), BACKDROPS[slug] ? 0 : OPEN_MS);
    return () => clearTimeout(gone);
  }, [open, slug]);
  const [offered, setOffered] = useState(false);
  useEffect(() => {
    const cap = setTimeout(() => latest.current.onDrawn(), DRAW_CAP_MS);
    const offer = setTimeout(() => setOffered(true), OFFER_MS);
    return () => { clearTimeout(cap); clearTimeout(offer); };
  }, []);

  return (
    <View testID="game-loader" style={[styles.fill, open && styles.open]} pointerEvents="box-none">
      <View
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t('arcade.loadingGame', { title })}
      >
        <WebView
          ref={screen}
          source={{ html }}
          originWhitelist={['about:*']}
          style={styles.web}
          containerStyle={styles.web}
          scrollEnabled={false}
          androidLayerType="hardware"
          onLoadEnd={() => latest.current.onDrawn()}
        />
      </View>
      {!open && (fault || offered) ? (
        <View style={styles.words} pointerEvents="box-none">
          {fault ? <Text style={styles.fault}>{fault}</Text> : null}
          {offered ? (
            <Pressable accessibilityRole="button" onPress={onDismiss} hitSlop={10}>
              <Text style={styles.hide}>{t('arcade.hideThis')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFillObject, backgroundColor: LOADER_BG },
  open: { backgroundColor: 'transparent' },
  web: { flex: 1, backgroundColor: 'transparent' },
  words: { position: 'absolute', left: 24, right: 24, bottom: 24, alignItems: 'center', gap: 10 },
  fault: { color: '#D4D4D8', fontSize: 12, lineHeight: 16, textAlign: 'center', maxWidth: 320 },
  hide: { color: '#FFFFFF', fontSize: 13, textDecorationLine: 'underline' },
});
