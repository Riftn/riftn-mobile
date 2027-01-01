/** One widget's look and motion, on top of its pack. The twin of the web Live Studio's LookEditor. */
import React from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { KitButton } from "../../page/PageKit";
import { lookOf, styleOf, withLook, type CreatorPack, type Look, type OwnFont } from "../../../libs/live-overlay/fx/config";
import { EASES, MOVES, PARTICLES } from "../../../libs/live-overlay/fx/motion";
import { isAlertKind } from "../../../libs/live-overlay/registry";
import type { OverlayWidget } from "../../../libs/live-overlay/types";
import { AccentRow } from "../WidgetSettingsForm";
import { FontField } from "./FontField";
import { PictureField, Pick, Range, SoundField, TextButton, percent } from "./controls";

interface Props {
  widget: OverlayWidget;
  packs: readonly CreatorPack[];
  fonts: readonly OwnFont[];
  onChange: (settings: Record<string, unknown>) => void;
  /** The same, with a typeface the overlay has to carry from now on. */
  onFont: (font: OwnFont, settings: Record<string, unknown>) => void;
  onPlay: () => void;
}

export function LookEditor({ widget, packs, fonts, onChange, onFont, onPlay }: Props) {
  const { t } = useTranslation();
  const s = widget.settings ?? {};
  const look = lookOf(s);
  const set = (change: Look) => onChange(withLook(s, { ...look, ...change }));
  if (widget.kind === "media") return <PictureField value={look.image} sheet={look.sheet} label={t("liveStudio.kinds.media")} onChange={(image, sheet) => set({ image, sheet })} />;
  const style = styleOf(s, packs);
  if (!style) return null;
  const seconds = (ms: number) => t("liveStudio.fx.look.seconds", { n: (ms / 1000).toFixed(1) });
  const alert = isAlertKind(widget.kind) && widget.kind !== "spin_wheel";

  return (
    <View className="gap-3 border-t border-theme-neutrals-700 pt-3">
      <View className="flex-row items-center justify-between gap-3">
        <Text className="text-white text-sm font-semibold flex-1">{t("liveStudio.fx.look.title")}</Text>
        <KitButton variant="quiet" label={t("liveStudio.fx.look.play")} onPress={onPlay} />
      </View>
      <Pick label={t("liveStudio.fx.look.enter")} value={style.enter} options={MOVES.map((m) => [m, t(`liveStudio.fx.moves.${m}`)] as const)} onChange={(enter) => set({ enter })} />
      <Range label={t("liveStudio.fx.look.enterMs")} value={style.enterMs} min={120} max={3000} step={20} show={seconds} onChange={(enterMs) => set({ enterMs })} />
      {alert ? (
        <>
          <Pick label={t("liveStudio.fx.look.exit")} value={style.exit} options={MOVES.map((m) => [m, t(`liveStudio.fx.moves.${m}`)] as const)} onChange={(exit) => set({ exit })} />
          <Range label={t("liveStudio.fx.look.exitMs")} value={style.exitMs} min={100} max={2000} step={20} show={seconds} onChange={(exitMs) => set({ exitMs })} />
        </>
      ) : null}
      <Pick label={t("liveStudio.fx.look.ease")} value={style.ease} options={EASES.map((m) => [m, t(`liveStudio.fx.eases.${m}`)] as const)} onChange={(ease) => set({ ease })} />
      <Range label={t("liveStudio.fx.look.power")} value={style.power} min={0} max={1.5} step={0.05} show={percent} onChange={(power) => set({ power })} />
      <Pick label={t("liveStudio.fx.look.particles")} value={style.particles} options={PARTICLES.map((m) => [m, t(`liveStudio.fx.particles.${m}`)] as const)} onChange={(particles) => set({ particles })} />
      {style.particles !== "none" ? <Range label={t("liveStudio.fx.look.density")} value={style.density} min={0} max={1} step={0.05} show={percent} onChange={(density) => set({ density })} /> : null}
      <FontField face={style.skin.display} fonts={fonts} onBuiltIn={(font) => set({ font })} onOwn={(font) => onFont(font, withLook(s, { ...look, font: `own:${font.id}` }))} />
      <AccentRow value={look.accent ?? style.skin.accent} onChange={(accent) => set({ accent })} />
      <Range label={t("liveStudio.fx.look.plate")} value={style.plate} min={0} max={1} step={0.05} show={percent} onChange={(plate) => set({ plate })} />
      <Range label={t("liveStudio.fx.look.opacity")} value={style.opacity} min={0.2} max={1} step={0.05} show={percent} onChange={(opacity) => set({ opacity })} />
      <Range label={t("liveStudio.fx.look.scale")} value={style.scale} min={0.5} max={1.5} step={0.05} show={percent} onChange={(scale) => set({ scale })} />
      <Range label={t("liveStudio.fx.look.shiftX")} value={style.shiftX} min={-0.5} max={0.5} step={0.01} show={percent} onChange={(shiftX) => set({ shiftX })} />
      <Range label={t("liveStudio.fx.look.shiftY")} value={style.shiftY} min={-0.5} max={0.5} step={0.01} show={percent} onChange={(shiftY) => set({ shiftY })} />
      {alert ? (
        <>
          <SoundField value={look.sound} onChange={(sound) => set({ sound })} />
          {look.sound ? <Range label={t("liveStudio.fx.look.volume")} value={style.volume} min={0} max={1} step={0.05} show={percent} onChange={(volume) => set({ volume })} /> : null}
          <PictureField value={look.image} sheet={look.sheet} label={t("liveStudio.fx.look.picture")} onChange={(image, sheet) => set({ image, sheet })} />
        </>
      ) : null}
      {Object.keys(look).length > 0 ? <TextButton onPress={() => onChange(withLook(s, {}))}>{t("liveStudio.fx.look.reset")}</TextButton> : null}
    </View>
  );
}
