import React, { memo } from "react";
import { Linking, Pressable, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { CC_LICENSE_NAMES, CC_LICENSE_URLS, ccLicense } from "../../libs/post-license";

/**
 * "CC BY" beside a post's time and views: the creator put a Creative Commons
 * license on it. Opens the license's own page. Nothing for all rights reserved.
 * Same as web's LicenseBadge.
 */
export const PostLicensePill = memo(function PostLicensePill({ license, color }: { license?: string | null; color: string }) {
  const { t } = useTranslation();
  const cc = ccLicense(license);
  if (!cc) return null;
  const name = CC_LICENSE_NAMES[cc];
  return (
    <Pressable
      onPress={() => { Linking.openURL(CC_LICENSE_URLS[cc]).catch(() => {}); }}
      hitSlop={8}
      accessibilityRole="link"
      accessibilityLabel={t("postLicense.badge", { license: name })}
      testID="post-license-badge"
      style={({ pressed }) => [
        { flexDirection: "row", alignItems: "center", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.08)" },
        pressed && { opacity: 0.85 },
      ]}
    >
      <Text style={{ fontSize: 11, lineHeight: 16, fontWeight: "600", letterSpacing: 0.3, color }}>{name}</Text>
    </Pressable>
  );
});
