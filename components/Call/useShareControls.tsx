import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet } from 'react-native';

// Only a mounted remote screen owns this toggle. Pinning a camera in TownHall
// removes the target even though the remote share is still being received.
export function useShareControls(scope: string | null) {
  const [hiddenFor, setHiddenFor] = useState<string | null>(null);
  const restore = useCallback(() => setHiddenFor(null), []);
  const hidden = !!scope && hiddenFor === scope;
  const target = scope ? (
    <ShareTarget key={scope} hidden={hidden} restore={restore}
      toggle={() => setHiddenFor(value => value === scope ? null : scope)} />
  ) : null;
  return { hidden, target };
}

function ShareTarget({ hidden, restore, toggle }: {
  hidden: boolean;
  restore: () => void;
  toggle: () => void;
}) {
  const { t } = useTranslation();
  useLayoutEffect(() => restore, [restore]);
  const label = hidden ? t('liveViewer.showControls', 'Show controls') : t('liveViewer.hideCallControls', 'Hide call controls');
  const start = useRef<{ x: number; y: number } | null>(null);
  const cancelled = useRef(false);
  return (
    <Pressable
      style={StyleSheet.absoluteFill}
      accessibilityRole="button"
      accessibilityLabel={label}
      onAccessibilityEscape={hidden ? restore : undefined}
      onTouchStart={({ nativeEvent: e }) => {
        start.current = { x: e.pageX, y: e.pageY };
        cancelled.current = e.touches.length !== 1;
      }}
      onTouchMove={({ nativeEvent: e }) => {
        const p = start.current;
        if (!p || e.touches.length !== 1 || Math.hypot(e.pageX - p.x, e.pageY - p.y) > 10) cancelled.current = true;
      }}
      onLongPress={() => { cancelled.current = true; }}
      onPress={() => {
        if (!cancelled.current) toggle();
        cancelled.current = false;
      }}
    />
  );
}
