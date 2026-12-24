import React from 'react';
import { View } from 'react-native';
import { useAppTheme } from '../../context/ThemeContext';
import { LIGHT_PAGE_FILL } from '../../theme/colors';
import { ScreenNames } from '../../navigation/ScreenNames';

/** Home's top bar, feed tabs and stories: the cards start under them. */
const HOME_HEADER = 176;
const never = { then() {} };

/**
 * Stops drawing what is inside while `held`: React keeps it as it was, hidden,
 * and skips it. The same trick the navigator uses for pages further down.
 */
export function HeldPage({ held, placeholder, children }: { held: boolean; placeholder: React.ReactNode; children: React.ReactNode }) {
  return <React.Suspense fallback={placeholder}><Hold on={held}>{children}</Hold></React.Suspense>;
}
function Hold({ on, children }: { on: boolean; children: React.ReactNode }) {
  if (on) throw never;
  return <>{children}</>;
}

/**
 * What someone sees if they get back to a page before it has been built in the
 * new theme: its loading shapes, already in the new colours. Never the old look.
 */
export default function HeldPagePlaceholder({ name, tab }: { name: string; tab: boolean }) {
  const { pageColors, isLight } = useAppTheme();
  if (!tab) {
    // Required here: the shell loads the skeletons, which boot does not need.
    const Shell = require('../../navigation/RouteLoadingShell').default as typeof import('../../navigation/RouteLoadingShell').default;
    return <Shell route={{ name }} />;
  }
  const Cards = name === ScreenNames.Home
    ? require('../Feed/FeedCardSkeleton').default as typeof import('../Feed/FeedCardSkeleton').default
    : null;
  return (
    <View testID="held-page" style={{ flex: 1, overflow: 'hidden', backgroundColor: isLight ? LIGHT_PAGE_FILL : pageColors.background }}>
      {Cards ? <View style={{ paddingTop: HOME_HEADER, paddingHorizontal: 8 }}><Cards count={4} cinematic edgeInset={8} /></View> : null}
    </View>
  );
}
