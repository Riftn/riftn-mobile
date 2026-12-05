u"));
                            // Adjacent groups are ready before the swipe starts.
                          {!mounted ? null : group.id === "favorites"
                      // Keep neighbours ready for a swipe and retain the held
                      // tile's grid across a multi-tab carry.
                      const mounted = Math.abs(i - tabIndex) <= 1 || dragHere || carry?.to === i;
    .onEnd((e, success) => {
      if (!success) {
        tabPos.value = withTiming(tabIndex, TAB_TIMING);
        return;
      }
    tabPos.value = visible && !jump && Math.abs(tabPos.value - tabIndex) <= 1.01 ? withTiming(tabIndex, TAB_TIMING) : tabIndex;
