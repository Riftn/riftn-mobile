import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { Canvas, Picture, createPicture, type SkPicture } from "@shopify/react-native-skia";
import type { Pen } from "../../../libs/live-overlay/fx/pen";
import { SkiaPen } from "../../../libs/live-overlay/skia-pen";
import type { FrameClock } from "./host";

interface Props {
  clock: FrameClock;
  left: number;
  top: number;
  width: number;
  height: number;
  zIndex: number;
  draw: (pen: Pen, now: number) => void;
}

/** One canvas on a shared clock. A frame is recorded, then handed over whole. */
export function Surface({ clock, left, top, width, height, zIndex, draw }: Props) {
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  useEffect(() => {
    const paint = (now: number) => {
      setPicture(
        createPicture(
          (canvas) => {
            try {
              drawRef.current(new SkiaPen(canvas), now);
            } catch {
              // One widget with bad data must not stop the rest.
            }
          },
          { width, height },
        ),
      );
    };
    paint(performance.now());
    return clock.add(paint);
  }, [clock, width, height]);
  return (
    <View pointerEvents="none" style={{ position: "absolute", left, top, width, height, zIndex }}>
      {picture ? (
        <Canvas style={{ width, height }}>
          <Picture picture={picture} />
        </Canvas>
      ) : null}
    </View>
  );
}
