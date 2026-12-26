import React, { useContext } from "react";
import { SvgXml } from "react-native-svg";
import { isLightToneOn, KeepDark, toneColor } from "../../libs/jsx/tone";

/**
 * A one colour brand mark kept as an SVG string. The light theme's pass can't
 * see a colour written inside a string, so the ink is turned around here.
 */
export function BrandMark({ xml, size, color }: { xml: string; size: number; color: string }) {
  const onDark = useContext(KeepDark);
  const ink = isLightToneOn() && !onDark ? toneColor(color, false, true) : color;
  return <SvgXml xml={xml.replace(/currentColor/g, ink)} width={size} height={size} />;
}
