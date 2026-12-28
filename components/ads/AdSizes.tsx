import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { AD_SHAPES, type AdShapeId } from "../../libs/adShapes";
import { useKitColors } from "../page/PageKit";

/** The four shapes an ad can take. With `onPick` they are buttons that crop to a shape. */
export function AdSizes({ value, onPick, disabled }: { value?: AdShapeId | null; onPick?: (id: AdShapeId) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  const c = useKitColors();
  const names: Record<AdShapeId, string> = {
    square: t("ads.shapeSquare"), tall: t("ads.shapeTall"), wide: t("ads.shapeWide"), upright: t("ads.shapeUpright"),
  };
  return (
    <View style={styles.row} accessibilityLabel={onPick ? t("ads.shape") : undefined}>
      {AD_SHAPES.map(({ id, ratio, size }) => {
        const on = !!onPick && value === id;
        const ink = on ? c.activeInk : "#FFFFFF";
        return (
          <Pressable key={id} style={[styles.cell, disabled && { opacity: 0.45 }]} disabled={!onPick || disabled} onPress={() => onPick?.(id)}
            accessibilityRole={onPick ? "button" : "text"} accessibilityState={{ selected: on, disabled }} accessibilityLabel={`${names[id]}, ${size}`}>
            <View style={[styles.box, { borderRadius: c.isMinimal ? 0 : 10, borderColor: on ? "transparent" : c.hairline }, on && { backgroundColor: c.activeBg }]}>
              <View style={styles.seat}>
                <View style={[styles.shape, { borderColor: ink }, ratio > 1 ? { width: 26, height: 26 / ratio } : { height: 26, width: 26 * ratio }]} />
              </View>
              <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.name, { color: ink }]}>{names[id]}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.size, { color: on ? ink : "#D4D4D8" }]}>{size}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 8 },
  cell: { flex: 1, minWidth: 0 },
  box: { alignItems: "center", gap: 2, paddingHorizontal: 4, paddingVertical: 10, borderWidth: 1 },
  seat: { height: 30, justifyContent: "center" },
  shape: { borderWidth: 1.5, borderRadius: 2 },
  name: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
  size: { fontSize: 11, lineHeight: 15 },
});
