imated.View>
  );
};
    </View>
        backgroundColor: isLight ? 'rgba(11,11,13,0.08)' : 'rgba(255,255,255,0.14)',
        opacity: glow,
      }]} />
    <View onLayout={onLayout}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, {
    const unsubscribe = subscribeSettingsHighlight(run);
    return () => { unsubscribe(); pulse?.stop(); };
      if (highlight?.anchor !== id) return;
      pulse = Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 260, useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0.35, duration: 320, useNativeDriver: true }),
        Animated.timing(glow, { toValue: 1, duration: 320, useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0, duration: 700, useNativeDriver: true }),
      ]);
      pulse.start();
  StyleSheet,
      if (highlight?.anchor !== id && !pulse) return;
      pulse?.stop();
      pulse = null;
    let pulse: Animated.CompositeAnimation | null = null;
      onScrollBeginDrag={(event) => {
        cancelPendingSettingsReveal();
        onScrollBeginDrag?.(event);
      }}
  onScrollBeginDrag,
  cancelPendingSettingsReveal,
