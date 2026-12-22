/** A small day by day line. A second, dashed line compares version B. */
import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Line, Path } from "react-native-svg";
import { appLocale } from "../../libs/date.util";
import { formatCount } from "../../libs/format-count";

const HEIGHT = 150;
const PAD = 6;

export function AdTrend({ days, values, others, format = formatCount }: {
  days: string[];
  values: number[];
  others?: number[];
  format?: (value: number) => string;
}) {
  const [width, setWidth] = useState(0);
  const top = Math.max(1, ...values, ...(others ?? []));
  const place = (list: number[]) => list.map((value, index) => {
    const x = PAD + (index / Math.max(1, list.length - 1)) * (width - PAD * 2);
    const y = HEIGHT - PAD - (value / top) * (HEIGHT - PAD * 2);
    return `${index ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join("");
  const label = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString(appLocale(), { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} accessible accessibilityLabel={`${label(days[0])}: ${format(values[0])}. ${label(days[days.length - 1])}: ${format(values[values.length - 1])}.`}>
      <Text style={styles.axis}>{format(top)}</Text>
      {width > 0 ? (
        <Svg width={width} height={HEIGHT}>
          {[PAD, HEIGHT / 2, HEIGHT - PAD].map((y) => <Line key={y} x1={0} x2={width} y1={y} y2={y} stroke="rgba(255,255,255,0.14)" strokeWidth={1} />)}
          <Path d={place(values)} stroke="#FFFFFF" strokeWidth={2} strokeLinejoin="round" fill="none" />
          {others ? <Path d={place(others)} stroke="#D4D4D8" strokeWidth={2} strokeDasharray="5 5" strokeLinejoin="round" fill="none" /> : null}
        </Svg>
      ) : <View style={{ height: HEIGHT }} />}
      <View style={styles.days}>
        <Text style={styles.axis}>{label(days[0])}</Text>
        <Text style={styles.axis}>{label(days[days.length - 1])}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  axis: { color: "#D4D4D8", fontSize: 11, lineHeight: 15 },
  days: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
});
