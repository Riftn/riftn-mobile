import React from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { fractionPostNumber } from "../../libs/fractionPostNumber";

export function FractionPostNumber({ title, tokenId }: { title?: string | null; tokenId: string | number }) {
  const number = fractionPostNumber(title, tokenId);
  return number ? <Text style={{ color: "#A1A1AA", fontSize: 12 }}>{number}</Text> : null;
}

/** The post's name and its number on one line, under a sheet's title. */
export function FractionPostName({ title, tokenId }: { title?: string | null; tokenId: string | number }) {
  const { t } = useTranslation();
  const number = fractionPostNumber(title, tokenId);
  return (
    <Text style={{ color: "#A1A1AA", fontSize: 13, marginTop: -8 }}>
      {title?.trim() || t("fractions.postNumber", { id: tokenId })}{number ? ` ${number}` : ""}
    </Text>
  );
}
