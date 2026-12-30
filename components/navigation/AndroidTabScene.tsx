import React, { useCallback, useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';

/** The tab that is drawn. It changes once the next one has its page ready. */
let drawnTab: string | undefined;
const watchers = new Set<() => void>();
const watchDrawn = (onChange: () => void) => { watchers.add(onChange); return () => { watchers.delete(onChange); }; };
const setDrawn = (key: string) => { if (drawnTab !== key) { drawnTab = key; watchers.forEach((tell) => tell()); } };

/**
 * Keep tab state mounted, but paint only the selected tab. "Selected" is the
 * tab navigator's own choice, not screen focus: a transparent screen pushed
 * over the tabs (the Shorts viewer) blurs them too, and the feed must keep
 * showing through it while that viewer is dragged away.
 */
export default function AndroidTabScene({ children }: { children: ReactNode }) {
  const navigation = useNavigation();
  const route = useRoute();
  const subscribe = useCallback((onChange: () => void) => navigation.addListener('state', onChange), [navigation]);
  const selected = useSyncExternalStore(subscribe, () => {
    const state = navigation.getState();
    return state?.routes?.[state.index]?.key === route.key;
  });
  // The tab that was left stays until the chosen one is there: a tab opened for
  // the first time takes a moment to build, and that moment was an empty page.
  const drawn = useSyncExternalStore(watchDrawn, () => drawnTab === route.key);
  useLayoutEffect(() => { if (selected) setDrawn(route.key); }, [selected, route.key]);
  const shown = selected || drawn;
  return (
    // collapsable={false}: a view that is only sometimes see-through moves all
    // its children to another parent each time that changes, and going back to
    // Home showed an empty page while the phone put the whole feed back.
    <View
      testID="android-tab-scene"
      collapsable={false}
      style={[styles.fill, !shown && styles.hidden]}
      pointerEvents={selected ? 'auto' : 'none'}
      accessibilityElementsHidden={!selected}
      importantForAccessibility={selected ? 'auto' : 'no-hide-descendants'}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hidden: { opacity: 0 },
});
