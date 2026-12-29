import React, { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";

/** Keep old creation links working without leaving a blank screen on Back. */
export default function BuilderScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  useEffect(() => {
    navigation.replace(ScreenNames.FeatureRequests, { composeRequest: true });
  }, [navigation]);
  return (
    <View className="flex-1 bg-theme-background" style={{ justifyContent: "center" }}>
      <ActivityIndicator />
    </View>
  );
}
