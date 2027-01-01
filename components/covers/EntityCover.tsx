/** The banner a community, shop, bounty or live gets when nobody added a picture. */
import React from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { buildEntityCover, type CoverEntity, type EntityCoverSource } from "../../libs/entity-cover";
import GeneratedCover, { type CoverVariant } from "./GeneratedCover";

interface Props {
  kind: CoverEntity;
  source: EntityCoverSource;
  tag?: string;
  variant?: CoverVariant;
  style?: StyleProp<ViewStyle>;
}

export default function EntityCover({ kind, source, ...rest }: Props) {
  return <GeneratedCover cover={buildEntityCover(kind, source)} {...rest} />;
}
