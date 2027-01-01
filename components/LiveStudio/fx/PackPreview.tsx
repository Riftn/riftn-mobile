/** A follow and a goal wearing one pack, coming and going the way it does. Loaded only where Skia is. */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { FrameClock, PictureStore, loadOverlayFonts, phoneHost } from "../../LiveOverlay/fx/host";
import { Surface } from "../../LiveOverlay/fx/Surface";
import { paintNotice } from "../../../libs/live-overlay/fx/alerts";
import { baseFace, resolve, type CreatorPack, type OwnFont } from "../../../libs/live-overlay/fx/config";
import { Kit } from "../../../libs/live-overlay/fx/kit";
import { PACKS, PACK_IDS } from "../../../libs/live-overlay/fx/packs";
import { paintGoal } from "../../../libs/live-overlay/fx/widgets";
import { clamp01 } from "../../../libs/live-overlay/fx/pen";

const LOOP_MS = 5200;
const HOLD_MS = 3300;

/** One clock and one kit for the whole library, however many packs are showing. */
let shared: { clock: FrameClock; kit: Kit; users: number; pictures: PictureStore } | null = null;
function borrow(t: (key: string, o?: any) => string) {
  if (!shared) {
    const pictures = new PictureStore();
    shared = { clock: new FrameClock(), kit: new Kit(phoneHost({ t: (k, o) => String(t(k, o)), pictures })), users: 0, pictures };
  }
  return shared;
}

export default function PackPreview({ pack, own, fonts }: { pack: CreatorPack["base"]; own?: CreatorPack; fonts?: readonly OwnFont[] }) {
  const { t } = useTranslation();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [engine] = useState(() => borrow(t));
  useEffect(() => {
    engine.users += 1;
    return () => {
      engine.users -= 1;
      if (engine.users === 0 && shared === engine) {
        engine.pictures.close();
        shared = null;
      }
    };
  }, [engine]);
  const style = useMemo(() => resolve(PACKS[pack], own?.look ?? {}), [pack, own]);
  useEffect(() => {
    const worn = own?.look.font;
    loadOverlayFonts([baseFace(style.skin.display)], fonts?.filter((f) => worn === `own:${f.id}`));
  }, [style, own, fonts]);
  const start = useRef(performance.now() - PACK_IDS.indexOf(pack) * 170);
  return (
    <View
      style={{ width: "100%", aspectRatio: 2, borderRadius: 10, overflow: "hidden", backgroundColor: "hsla(200,2%,28%,1)" }}
      onLayout={(e) => {
        const { width: w, height: h } = e.nativeEvent.layout;
        setSize((s) => (s.w === w && s.h === h ? s : { w, h }));
      }}
    >
      {size.w > 0 ? (
        <Surface
          clock={engine.clock}
          left={0}
          top={0}
          width={size.w}
          height={size.h}
          zIndex={0}
          draw={(p, now) => {
            const { kit } = engine;
            const { w, h } = size;
            kit.p = p;
            kit.now = now;
            kit.wall = Date.now();
            kit.reduced = kit.still = kit.host.reduced();
            const round = kit.reduced ? HOLD_MS * 0.6 : (now - start.current) % LOOP_MS;
            const leaving = round > HOLD_MS;
            const at = leaving ? 1 - clamp01((round - HOLD_MS) / style.exitMs) : clamp01(round / style.enterMs);
            const notice = { key: "x", moment: "follow" as const, users: [{ displayName: t("liveStudio.fx.sample.a") }], count: 1, holdMs: HOLD_MS };
            if (!leaving || at > 0) paintNotice(kit, style, { x: w * 0.09, y: h * 0.13, w: w * 0.82, h: h * 0.4 }, notice, at, leaving, now - round);
            paintGoal(kit, style, { x: w * 0.09, y: h * 0.62, w: w * 0.82, h: h * 0.27 }, { title: t("liveStudio.kinds.goal_bar"), value: 640, target: 1000, unit: "", reachedAge: 1e9 });
          }}
        />
      ) : null}
    </View>
  );
}
