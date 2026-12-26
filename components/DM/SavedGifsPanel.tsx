/** The Saved tab of the GIF picker: tap a GIF to send it, Edit to take some off. */
import React, { useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import SkeletonBlock from "../Feed/SkeletonBlock";
import SmartImage from "../common/SmartImage";
import Icon from "../ui/Icon";
import { outsideImage } from "../../libs/outside-image";
import { saveSavedGifs, useSavedGifs } from "../../libs/savedGifs";

export default function SavedGifsPanel({ wallet, onSelect }: { wallet: string; onSelect: (url: string) => void }) {
  const { t } = useTranslation();
  const gifs = useSavedGifs(wallet);
  const [editing, setEditing] = useState(false);

  if (!gifs.length) {
    return (
      <Text className="px-6 py-10 text-[13px] leading-5 text-center text-theme-neutrals-400">{t("savedGifs.empty")}</Text>
    );
  }
  return (
    <View className="flex-1">
      <FlatList
        data={gifs}
        keyExtractor={(url) => url}
        extraData={editing}
        numColumns={3}
        showsVerticalScrollIndicator={false}
        renderItem={({ item: url }) => (
          <Pressable
            onPress={() => (editing ? saveSavedGifs(gifs.filter((item) => item !== url), wallet) : onSelect(url))}
            accessibilityRole="button"
            accessibilityLabel={editing ? t("savedGifs.remove") : "GIF"}
            className="w-1/3 p-1"
          >
            <SkeletonBlock className="w-full aspect-square rounded-lg overflow-hidden">
              <SmartImage
                source={{ uri: outsideImage(url) }}
                recyclingKey={url}
                style={{ width: "100%", height: "100%" }}
                contentFit="cover"
              />
              {editing && (
                <View className="absolute inset-0 items-end p-1.5" style={{ backgroundColor: "rgba(0,0,0,0.4)" }}>
                  <Icon name="X" size={20} color="#FFFFFF" />
                </View>
              )}
            </SkeletonBlock>
          </Pressable>
        )}
      />
      <Pressable
        onPress={() => setEditing(!editing)}
        accessibilityRole="button"
        className="self-end h-11 px-3 items-center justify-center"
      >
        <Text className="text-[13px] font-semibold" style={{ color: "#FFFFFF" }}>{t(editing ? "common.done" : "common.edit")}</Text>
      </Pressable>
    </View>
  );
}
