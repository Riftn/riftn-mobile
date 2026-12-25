/** Going and Interested, side by side: the one you picked is filled and ticked. Same as web's RsvpButtons. */
import React, { useState } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { KitButton } from "../page/PageKit";
import { haptic } from "../../libs/haptics";
import { ConfirmTick } from "../ui/ConfirmTick";

type Choice = "going" | "interested";

export function RsvpButtons({ mine, labels, onAnswer, style }: {
  mine: Choice | null;
  labels: Record<Choice, string>;
  onAnswer: (choice: Choice) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const [cheer, setCheer] = useState(0);
  return (
    <View style={[styles.row, style]}>
      {(["going", "interested"] as const).map((choice) => {
        const on = mine === choice;
        return (
          <KitButton key={choice} style={styles.half} selected={on} label={labels[choice]}
            icon={on ? <ConfirmTick cheer={choice === "going" ? cheer : 0} /> : undefined}
            onPress={() => {
              haptic.tap();
              if (choice === "going" && !on) setCheer((taps) => taps + 1);
              onAnswer(choice);
            }} />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 8 },
  half: { flex: 1 },
});
