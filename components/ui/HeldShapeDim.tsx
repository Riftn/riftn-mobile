import React from "react";
import Svg, { Path } from "react-native-svg";
import { heldShapePath } from "../../libs/held-shape";

interface HeldShapeDimProps {
  width: number;
  height: number;
  color: string;
  /** The held picture, on the same origin as the dim. */
  box: { x: number; y: number; width: number; height: number; radius: number };
}

/** Dims the screen around a held picture, leaving only the picture's own shape bright. */
export default function HeldShapeDim({ width, height, color, box }: HeldShapeDimProps) {
  return (
    <Svg width={width} height={height}>
      <Path d={heldShapePath(width, height, box)} fill={color} fillRule="evenodd" />
    </Svg>
  );
}
