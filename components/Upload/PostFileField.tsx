/**
 * The file a post hands out, as it is written: the file with its price. The
 * post's first photo is its cover, so the photo row under this one does the
 * rest; with no photo yet, a tile asks for one.
 */
import React, { useRef } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { DhbCoin } from "../common/DhbCoin";
import { useKitColors } from "../page/PageKit";
import { FileFace } from "../PostFile/FileParts";
import { TOKEN_SPENDING_ENABLED } from "../../config/storefront";
import { cleanFilePrice, type PostFileDraft } from "../../services/post-files.service";

export default function PostFileField({ file, onChange, hasCover, onAddCover }: {
  file: PostFileDraft;
  onChange: (file: PostFileDraft | null) => void;
  hasCover: boolean;
  onAddCover: () => void;
}) {
  const { t } = useTranslation();
  const c = useKitColors();
  const input = useRef<TextInput>(null);
  return (
    <View style={{ marginTop: 12, gap: 12 }} testID="post-file-field">
      <View style={[styles.row, { borderColor: c.hairline }]}>
        <FileFace name={file.name} size={file.size} kind={file.kind} />
        {TOKEN_SPENDING_ENABLED ? (
          <Pressable onPress={() => input.current?.focus()} accessible={false}>
            <View style={[styles.price, { backgroundColor: c.chipBg, borderColor: c.hairline }]}>
              <TextInput
                ref={input}
                value={file.price}
                onChangeText={(raw) => onChange({ ...file, price: cleanFilePrice(raw) })}
                keyboardType="number-pad"
                placeholder={t("postFile.free")}
                placeholderTextColor="rgba(255,255,255,0.6)"
                accessibilityLabel={t("postFile.priceLabel")}
                style={[styles.input, { width: Math.max(44, 14 + file.price.length * 11) }]}
                testID="post-file-price"
              />
              <DhbCoin size={16} label="" />
            </View>
          </Pressable>
        ) : null}
        <Pressable onPress={() => onChange(null)} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("postFile.remove")}>
          <Icon name="X" size={16} color="#A1A1AA" />
        </Pressable>
      </View>
      {hasCover ? null : (
        <Pressable onPress={onAddCover} accessibilityRole="button" accessibilityLabel={t("postFile.addCover")}>
          <View style={styles.cover}>
            <Icon name="Image" size={22} color="#A1A1AA" />
            <Text style={styles.coverText}>{t("postFile.addCover")}</Text>
          </View>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 12, padding: 11 },
  price: { height: 44, minWidth: 84, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 6, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12 },
  input: { padding: 0, color: "#FFFFFF", fontSize: 16, fontWeight: "600", textAlign: "right" },
  cover: { height: 80, borderRadius: 12, borderWidth: 1.5, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.3)", alignItems: "center", justifyContent: "center", gap: 6 },
  coverText: { color: "rgba(255,255,255,0.76)", fontSize: 13, fontWeight: "600" },
});
