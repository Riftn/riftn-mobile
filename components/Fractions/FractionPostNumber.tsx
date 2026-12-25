import React from "react";
import { Text } from "react-native";
import { fractionPostNumber } from "../../libs/fractionPostNumber";

export function FractionPostNumber({ title, tokenId }: { title?: string | null; tokenId: string | number }) {
  const number = fractionPostNumber(title, tokenId);
  return number ? <Text style={{ color: "#A1A1AA", fontSize: 12 }}>{number}</Text> : null;
}
