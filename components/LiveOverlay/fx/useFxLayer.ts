/**
 * Loads the engine for dressed overlays, and says which widgets it has taken.
 *
 * A build without Skia never gets it: those phones draw the plain widgets, so
 * a viewer always gets the creator's overlay.
 */
import { useCallback, useMemo, useState } from "react";
import { FX_KIND, isDressed, usesFx } from "../../../libs/live-overlay/fx/kinds";
import type { OverlayWidget } from "../../../libs/live-overlay/types";
import { optionalSkia } from "../../../libs/skia";
import type { FxState } from "./FxLayer";

type Module = typeof import("./FxLayer");
let loaded: Module | null | undefined;

export function useFxLayer(widgets: readonly OverlayWidget[] | undefined) {
  const wanted = usesFx(widgets);
  if (wanted && loaded === undefined) loaded = optionalSkia(() => require("./FxLayer") as Module);
  const mod = wanted ? loaded ?? null : null;
  const [state, setState] = useState<FxState | null>(null);

  /** True when this widget is not the plain layer's to draw. */
  const takes = useCallback(
    (w: OverlayWidget) => {
      if (w.kind === FX_KIND) return true;
      if (!mod) return false;
      return state ? state.draws(w) || state.hides(w) : isDressed(w);
    },
    [mod, state],
  );
  return useMemo(() => ({ Layer: mod?.default ?? null, state: mod ? state : null, onState: setState, takes }), [mod, state, takes]);
}
