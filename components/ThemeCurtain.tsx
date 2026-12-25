import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { isSwitchingTheme, setSwitchingTheme } from '../libs/themeSwitching';

/**
 * A theme switch happens behind a black screen with the Riftn preloader on it.
 * Changing the look rebuilds the page in view, and doing that in the open read
 * as a freeze followed by a page half in one theme and half in the other. Pages
 * hidden behind it are built after the cover lifts (libs/themeCatchUp).
 */
const FADE_MS = 140;
/** Long enough to read as a loading screen, not a flicker. */
const MIN_MS = 650;

type Pending = { change: () => void; turn: number };
let turns = 0;
let host: ((next: Pending) => void) | null = null;

const frames = () => new Promise<void>((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done())); });
const wait = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); });

/** A switch is on its way: another pick, even back to the current look, has to join it. */
export { isSwitchingTheme };

/** Covers the screen, runs `change`, and lifts once the new look has painted. Only the last of several quick picks runs. */
export function switchBehindCurtain(change: () => void): void {
  if (!host) { change(); return; }
  setSwitchingTheme(true);
  host({ change, turn: ++turns });
}

export default function ThemeCurtain() {
  const [job, setJob] = useState<Pending | null>(null);
  useEffect(() => {
    host = setJob;
    return () => { if (host === setJob) host = null; };
  }, []);
  return job ? <Cover job={job} onGone={() => setJob(null)} /> : null;
}

function Cover({ job, onGone }: { job: Pending; onGone: () => void }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const shownAt = useRef(Date.now());
  const gone = useRef(onGone);
  gone.current = onGone;
  useEffect(() => {
    let live = true;
    const fade = (toValue: number) => new Promise<void>((done) => {
      Animated.timing(opacity, { toValue, duration: FADE_MS, useNativeDriver: true }).start(() => done());
    });
    void (async () => {
      await fade(1);
      await frames();
      if (!live) return;
      job.change();
      await frames();
      await wait(Math.max(0, MIN_MS - (Date.now() - shownAt.current)));
      if (!live) return;
      setSwitchingTheme(false);
      await fade(0);
      if (live) gone.current();
    })();
    return () => { live = false; };
  }, [job, opacity]);
  return (
    // hsla(): the light themes' colour pass and the canvas themes' page fills leave it alone,
    // so this is a white mark on black in every theme.
    <Animated.View testID="theme-curtain" accessibilityRole="progressbar" accessibilityViewIsModal
      style={[StyleSheet.absoluteFill, { zIndex: 9999, elevation: 9999, backgroundColor: 'hsla(0,0%,0%,1)', alignItems: 'center', justifyContent: 'center', opacity }]}>
      <Image source={require('../assets/dehub-loader.gif')} tintColor="hsla(0,0%,100%,1)" contentFit="contain" cachePolicy="memory-disk"
        accessible={false} style={{ width: 72, height: 72 }} />
    </Animated.View>
  );
}
