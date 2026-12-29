import React, { createContext, useRef } from "react";
import { Pressable, View } from "react-native";

/** What a tap on the line around a switch does. `CustomSwitch` fills it in. */
export const LineTap = createContext<React.MutableRefObject<(() => void) | null> | null>(null);

/**
 * The line a switch stands in: a tap on its words flips the switch too, as in a phone's own
 * settings. Takes what a View takes. A screen reader still lands on the switch alone.
 */
const SwitchLine: React.FC<React.ComponentProps<typeof View>> = (props) => {
  const flip = useRef<(() => void) | null>(null);
  return (
    <LineTap.Provider value={flip}>
      <Pressable accessible={false} onPress={() => flip.current?.()}>
        <View {...props} />
      </Pressable>
    </LineTap.Provider>
  );
};

export default SwitchLine;
