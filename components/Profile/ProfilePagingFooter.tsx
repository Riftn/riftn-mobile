import React from "react";
import { ActivityIndicator, View } from "react-native";

// Use the existing bottom inset for the spinner. Inserting or removing a
// footer during momentum changes Android's maximum scroll offset.
export default function ProfilePagingFooter({ loading, inset = 80, color = "#fff" }: {
  loading: boolean;
  inset?: number;
  color?: string;
}) {
  return (
    <View style={{ height: inset, alignItems: "center", paddingTop: 16 }}>
      {loading && <ActivityIndicator color={color} />}
    </View>
  );
}
