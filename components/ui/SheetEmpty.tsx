import React from "react";
import { Text, View } from "react-native";
import EmptyArt from "./EmptyArt";
import type { ThemeIconKey } from "../../theme/icons";
import { asHeading } from "../../libs/heading";

/** An empty list inside a sheet: the theme's drawing with one line under it. */
export default function SheetEmpty({ icon, text }: { icon: ThemeIconKey; text: string }) {
  return (
    <View className="items-center py-8 px-6">
      <EmptyArt icon={icon} />
      <Text className="text-theme-neutrals-400 text-sm text-center mt-3">{asHeading(text)}</Text>
    </View>
  );
}
