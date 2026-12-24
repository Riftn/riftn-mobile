/**
 * A made filter's wash, vignette and frame over the Moment stage, drawn the
 * same way the shared file is (story-compose `drawFilterOverlay`). The colour
 * look is applied to the photo itself. Skia-drawn: load only through
 * `optionalSkia`.
 */
import React from "react";
import { Canvas, Image, RadialGradient, Rect, useImage, vec } from "@shopify/react-native-skia";

import { tintRgba, vignetteAlpha, type MadeFilter } from "../../services/made-filters.service";

function MadeFilterLayer({ filter, width, height }: {
  filter: Pick<MadeFilter, "tint" | "vignette" | "frameUrl">; width: number; height: number;
}) {
  const frame = useImage(filter.frameUrl ?? null);
  const wash = tintRgba(filter.tint);
  const edge = vignetteAlpha(filter.vignette);
  const r = Math.hypot(width, height) / 2;
  if (!wash && !edge && !frame) return null;
  return (
    <Canvas style={{ position: "absolute", left: 0, top: 0, width, height }} pointerEvents="none">
      {wash ? <Rect x={0} y={0} width={width} height={height} color={wash} /> : null}
      {edge ? (
        <Rect x={0} y={0} width={width} height={height}>
          <RadialGradient c={vec(width / 2, height / 2)} r={r} colors={["rgba(0,0,0,0)", "rgba(0,0,0,0)", `rgba(0,0,0,${edge})`]} positions={[0, 0.45, 1]} />
        </Rect>
      ) : null}
      {frame ? <Image image={frame} x={0} y={0} width={width} height={height} fit="cover" /> : null}
    </Canvas>
  );
}

// The editor re-renders on every move of a dragged text layer; the overlay
// only needs redrawing when the filter or the stage size changes.
export default React.memo(MadeFilterLayer);
