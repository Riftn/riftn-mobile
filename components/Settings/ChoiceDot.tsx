import React from "react";
import { StyleSheet, View } from "react-native";

/** The round mark at the end of a pick-one row. */
const ChoiceDot: React.FC<{ on: boolean }> = ({ on }) => (
  <View style={[styles.ring, on && styles.on]}>{on ? <View style={styles.dot} /> : null}</View>
);

const styles = StyleSheet.create({
  ring: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: "#8B8D90", alignItems: "center", justifyContent: "center" },
  on: { borderColor: "#FFFFFF", backgroundColor: "#FFFFFF" },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#0B0B0C" },
});

export default ChoiceDot;
