;
        onTouchStart={() => {
          if (!settleTimer.current) return;
          clearInterval(settleTimer.current);
          settleTimer.current = null;
          navigation.setParams({ section: undefined });
        }}
