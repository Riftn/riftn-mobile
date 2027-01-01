/**
 * What the whole overlay does, rather than one widget: scenes, effects,
 * entrances and linked steps. The twin of the web Live Studio's ShowPanel.
 *
 * Everything here edits the draft and is played on the preview only. The two
 * solid buttons are the exception: a scene is switched and an effect is fired
 * on the stream, on top of what is saved, never the draft with it.
 */
import React, { useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { KitButton, PageTabs } from "../../page/PageKit";
import Icon from "../../ui/Icon";
import { formatCount } from "../../../libs/format-count";
import type { LiveRule } from "../../../libs/live-overlay/rules";
import {
  EFFECTS, LEVEL_STEPS, MAX, MOMENTS, SCENE_IDS, SCENE_MOVES, STEPS, TIERS, defaultSetup,
  type EffectId, type EffectTrigger, type Moment, type SceneId, type SceneSetup, type Sequence, type Step, type StepKind, type StudioFx,
} from "../../../libs/live-overlay/fx/config";
import { PACK_IDS, PACK_NAMES } from "../../../libs/live-overlay/fx/packs";
import type { OverlayWidget } from "../../../libs/live-overlay/types";
import { NumberInput } from "../NumberInput";
import { FIELD, Label, Toggle } from "../WidgetSettingsForm";
import { Choice, Lines, Pick, Range, RemoveButton, SoundField, TextButton, TextField, newId, percent } from "./controls";

export interface ShowProps {
  fx: StudioFx;
  widgets: OverlayWidget[];
  rules: readonly LiveRule[];
  onFx: (next: StudioFx) => void;
  /** Shown on the preview, and nowhere else. */
  onTryEffect: (effect: EffectId) => void;
  onTrySequence: (s: Sequence) => void;
  onTryArrival: () => void;
  onTryScene: (id: SceneId | null) => void;
  tryingScene: SceneId | null;
  /** Changes what is on the stream now. */
  onLive: (change: (fx: StudioFx) => StudioFx) => void;
  /** The scene viewers have now. */
  liveScene: SceneId | null;
  busy: boolean;
}

const TABS = ["scenes", "effects", "entrances", "sequences"] as const;
type Tab = (typeof TABS)[number];
const packs = PACK_IDS.map((p) => [p, PACK_NAMES[p]] as const);

export function ShowSection(props: ShowProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>("scenes");
  return (
    <View className="gap-3">
      <PageTabs<Tab> size="sm" style={{ paddingHorizontal: 0, paddingVertical: 0 }} value={tab} onChange={setTab} tabs={TABS.map((id) => ({ id, label: t(`liveStudio.fx.show.${id}`) }))} />
      {tab === "scenes" ? <Scenes {...props} /> : tab === "effects" ? <Effects {...props} /> : tab === "entrances" ? <Entrances {...props} /> : <Sequences {...props} />}
    </View>
  );
}

const Grid = ({ children }: { children: React.ReactNode }) => (
  <View className="flex-row flex-wrap justify-between" style={{ rowGap: 8 }}>{children}</View>
);

function NumberField({ label, value, min, max, onValue }: { label: string; value: number; min: number; max: number; onValue: (v: number) => void }) {
  return (
    <View>
      <Label>{label}</Label>
      <NumberInput className={FIELD} style={{ height: 44 }} accessibilityLabel={label} min={min} max={max} value={value} onValue={onValue} />
    </View>
  );
}

function Scenes({ fx, onFx, onTryScene, tryingScene, onLive, liveScene, busy }: ShowProps) {
  const { t } = useTranslation();
  const [id, setId] = useState<SceneId>(liveScene ?? "starting");
  const setup = fx.scenes.setups[id] ?? defaultSetup();
  const set = (change: Partial<SceneSetup>) => onFx({ ...fx, scenes: { ...fx.scenes, setups: { ...fx.scenes.setups, [id]: { ...setup, ...change } } } });
  const timed = id === "starting" || id === "intermission" || id === "brb";
  const named = id === "interview" || id === "intermission";
  return (
    <View className="gap-3">
      <Grid>
        {SCENE_IDS.map((s) => (
          <Choice
            key={s}
            label={t(`liveStudio.fx.scenes.${s}`)}
            note={liveScene === s ? t("liveStudio.fx.scenes.onAir") : undefined}
            picked={id === s}
            onPress={() => {
              setId(s);
              if (tryingScene) onTryScene(s);
            }}
          />
        ))}
      </Grid>
      <TextField label={t("liveStudio.fields.title")} value={setup.title} max={60} onChange={(title) => set({ title })} />
      <TextField label={t("liveStudio.fields.subtext")} value={setup.subtitle} max={120} onChange={(subtitle) => set({ subtitle })} />
      {timed ? <NumberField label={t("liveStudio.fx.scenes.minutes")} min={0} max={120} value={setup.minutes} onValue={(minutes) => set({ minutes })} /> : null}
      {named ? <Lines key={id} label={t(id === "interview" ? "liveStudio.fx.scenes.guests" : "liveStudio.fx.scenes.schedule")} value={setup.names} max={MAX.names} length={40} onChange={(names) => set({ names })} /> : null}
      <Pick label={t("liveStudio.fx.scenes.move")} value={setup.move} options={SCENE_MOVES.map((m) => [m, t(`liveStudio.fx.sceneMoves.${m}`)] as const)} onChange={(move) => set({ move })} />
      <Pick label={t("liveStudio.fx.packs.one")} value={fx.scenes.pack} options={packs} onChange={(pack) => onFx({ ...fx, scenes: { ...fx.scenes, pack } })} />
      <View className="flex-row flex-wrap gap-2">
        <KitButton variant="quiet" label={t(tryingScene === id ? "liveStudio.fx.stopPreview" : "liveStudio.fx.tryIt")} onPress={() => onTryScene(tryingScene === id ? null : id)} />
        <KitButton
          disabled={busy}
          label={t(liveScene === id ? "liveStudio.fx.scenes.takeOff" : "liveStudio.fx.scenes.putOn")}
          onPress={() => {
            const scenes = fx.scenes;
            onLive((live) => ({ ...live, scenes: { ...scenes, active: liveScene === id ? null : id, since: Date.now() } }));
          }}
        />
      </View>
    </View>
  );
}

/** What sets something off, and from how much. */
function When<T extends { on: Moment; min: number; rule: string }>({ value, rules, onChange }: { value: T; rules: readonly LiveRule[]; onChange: (change: Partial<T>) => void }) {
  const { t } = useTranslation();
  const set = (c: { on?: Moment; min?: number; rule?: string }) => onChange(c as Partial<T>);
  return (
    <>
      <Pick label={t("liveStudio.rules.when")} value={value.on} options={MOMENTS.map((m) => [m, t(`liveStudio.fx.moments.${m}`)] as const)} onChange={(on) => set({ on, min: on === "goal" ? 100 : on === "hype" ? 1 : 0, rule: "" })} />
      {value.on === "tip" || value.on === "goal" || value.on === "hype" ? (
        <NumberField
          label={t(`liveStudio.fx.min.${value.on}`)}
          min={value.on === "tip" ? 0 : 1}
          max={value.on === "tip" ? 1_000_000_000 : value.on === "goal" ? 1000 : 100}
          value={value.min}
          onValue={(min) => set({ min })}
        />
      ) : null}
      {value.on === "rule" ? (
        <Pick label={t("liveStudio.fx.whichRule")} value={value.rule} options={[["", t("liveStudio.fx.anyRule")] as const, ...rules.map((r) => [r.id, r.name || t(`liveStudio.rules.triggers.${r.trigger.type}`)] as const)]} onChange={(rule) => set({ rule })} />
      ) : null}
    </>
  );
}

function Effects({ fx, onFx, rules, onTryEffect, onLive, busy }: ShowProps) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<EffectId>("fireworks");
  const e = fx.effects;
  const set = (change: Partial<StudioFx["effects"]>) => onFx({ ...fx, effects: { ...e, ...change } });
  const names = EFFECTS.map((id) => [id, t(`liveStudio.fx.effects.${id}`)] as const);
  const change = (id: string, c: Partial<EffectTrigger>) => set({ triggers: e.triggers.map((x) => (x.id === id ? { ...x, ...c } : x)) });
  return (
    <View className="gap-3">
      <Grid>
        {names.map(([id, name]) => (
          <Choice
            key={id}
            label={name}
            picked={picked === id}
            onPress={() => {
              setPicked(id);
              onTryEffect(id);
            }}
          />
        ))}
      </Grid>
      <KitButton
        fit
        disabled={busy || !e.on}
        label={t("liveStudio.fx.effects.fire", { name: t(`liveStudio.fx.effects.${picked}`) })}
        onPress={() => onLive((live) => ({ ...live, effects: { ...live.effects, fire: { id: newId(), effect: picked, at: Date.now() } } }))}
      />
      <Toggle label={t("liveStudio.fx.effects.on")} value={e.on} onChange={(on) => set({ on })} />
      <Range label={t("liveStudio.fx.look.power")} value={e.power} min={0.2} max={1} step={0.05} show={percent} onChange={(power) => set({ power })} />
      <Toggle label={t("liveStudio.fx.effects.protect")} value={fx.protect.on} onChange={(on) => onFx({ ...fx, protect: { ...fx.protect, on } })} />
      {e.triggers.map((x) => (
        <View key={x.id} className="flex-row items-end gap-1 border-t border-theme-neutrals-700 pt-2">
          <View className="flex-1 gap-1">
            <When value={x} rules={rules} onChange={(c) => change(x.id, c)} />
            <Pick label={t("liveStudio.fx.effects.play")} value={x.effect} options={names} onChange={(effect) => change(x.id, { effect })} />
          </View>
          <RemoveButton label={t("liveStudio.fx.effects.remove")} onPress={() => set({ triggers: e.triggers.filter((y) => y.id !== x.id) })} />
        </View>
      ))}
      {e.triggers.length < MAX.triggers ? <TextButton onPress={() => set({ triggers: [...e.triggers, { id: newId(), on: "tip", min: 1000, rule: "", effect: picked }] })}>{t("liveStudio.fx.effects.add")}</TextButton> : null}
    </View>
  );
}

function Entrances({ fx, onFx, onTryArrival }: ShowProps) {
  const { t } = useTranslation();
  const a = fx.arrivals;
  const set = (change: Partial<StudioFx["arrivals"]>) => onFx({ ...fx, arrivals: { ...a, ...change } });
  return (
    <View className="gap-3">
      <Toggle label={t("liveStudio.fx.arrivals.on")} value={a.on} onChange={(on) => set({ on })} />
      {a.on ? (
        <>
          <Text className="text-theme-neutrals-400 text-sm">{t("liveStudio.fx.arrivals.consent")}</Text>
          {TIERS.map((tier) => (
            <Toggle key={tier} label={t(`liveStudio.fx.arrivals.${tier}`)} value={a.tiers[tier]} onChange={(v) => set({ tiers: { ...a.tiers, [tier]: v } })} />
          ))}
          {a.tiers.vip ? <Lines label={t("liveStudio.fx.arrivals.vips")} value={a.vips} max={MAX.vips} length={40} onChange={(vips) => set({ vips })} /> : null}
          {a.tiers.level ? <Pick label={t("liveStudio.fx.arrivals.minPoints")} value={String(a.minPoints)} options={LEVEL_STEPS.map((n) => [String(n), formatCount(n)] as const)} onChange={(n) => set({ minPoints: Number(n) })} /> : null}
          <NumberField label={t("liveStudio.fx.arrivals.cooldown")} min={0} max={1440} value={a.cooldownMin} onValue={(cooldownMin) => set({ cooldownMin })} />
          <NumberField label={t("liveStudio.fx.arrivals.group")} min={1} max={20} value={a.groupSec} onValue={(groupSec) => set({ groupSec })} />
          <Pick label={t("liveStudio.fx.packs.one")} value={a.pack} options={packs} onChange={(pack) => set({ pack })} />
          <KitButton variant="quiet" label={t("liveStudio.fx.tryIt")} onPress={onTryArrival} />
        </>
      ) : null}
    </View>
  );
}

function Sequences({ fx, onFx, rules, widgets, onTrySequence }: ShowProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<string | null>(null);
  const all = fx.sequences;
  const set = (sequences: Sequence[]) => onFx({ ...fx, sequences });
  const change = (id: string, c: Partial<Sequence>) => set(all.map((s) => (s.id === id ? { ...s, ...c } : s)));
  const add = () => {
    const id = newId();
    set([...all, { id, on: "goal", min: 100, rule: "", cooldownSec: 30, enabled: true, steps: [{ kind: "title", delayMs: 0, value: t("liveOverlay.goalReached") }, { kind: "effect", delayMs: 800, value: "fireworks" }] }]);
    setOpen(id);
  };
  const fresh = (kind: StepKind): string => (kind === "effect" ? "fireworks" : kind === "sound" ? "applause" : kind === "spotlight" ? widgets[0]?.id ?? "" : "");
  return (
    <View className="gap-1">
      {all.map((s) => (
        <View key={s.id}>
          <View className="flex-row items-center gap-1">
            <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: open === s.id }} onPress={() => setOpen(open === s.id ? null : s.id)} className="flex-1 flex-row items-center gap-1.5" style={{ minHeight: 44 }}>
              <Icon name={open === s.id ? "ChevronDown" : "ChevronRight"} size={16} color="#a1a1aa" />
              <Text className="text-white text-sm font-medium flex-1" numberOfLines={1}>{t(`liveStudio.fx.moments.${s.on}`)}</Text>
            </TouchableOpacity>
            <TextButton disabled={!s.steps.length} onPress={() => onTrySequence(s)}>{t("liveStudio.fx.tryIt")}</TextButton>
            <RemoveButton label={t("liveStudio.fx.sequences.remove")} onPress={() => set(all.filter((x) => x.id !== s.id))} />
          </View>
          {open === s.id ? (
            <View className="gap-3 pb-3 pt-1">
              <Toggle label={t("liveStudio.fx.sequences.on")} value={s.enabled} onChange={(enabled) => change(s.id, { enabled })} />
              <When value={s} rules={rules} onChange={(c) => change(s.id, c)} />
              <NumberField label={t("liveStudio.rules.cooldown")} min={0} max={3600} value={s.cooldownSec} onValue={(cooldownSec) => change(s.id, { cooldownSec })} />
              {s.steps.map((step, i) => {
                const edit = (c: Partial<Step>) => change(s.id, { steps: s.steps.map((x, j) => (j === i ? { ...x, ...c } : x)) });
                return (
                  <View key={i} className="flex-row items-end gap-1 border-t border-theme-neutrals-700 pt-2">
                    <View className="flex-1 gap-2">
                      <Pick label={t("liveStudio.fx.sequences.step", { n: i + 1 })} value={step.kind} options={STEPS.map((k) => [k, t(`liveStudio.fx.steps.${k}`)] as const)} onChange={(kind) => edit({ kind, value: fresh(kind) })} />
                      {step.kind === "title" ? <TextField label={t("liveStudio.fields.text")} value={step.value} max={80} onChange={(value) => edit({ value })} /> : null}
                      {step.kind === "effect" ? <Pick label={t("liveStudio.fx.whichEffect")} value={step.value as EffectId} options={EFFECTS.map((id) => [id, t(`liveStudio.fx.effects.${id}`)] as const)} onChange={(value) => edit({ value })} /> : null}
                      {step.kind === "sound" ? <SoundField value={step.value} onChange={(value) => edit({ value: value ?? "applause" })} /> : null}
                      {step.kind === "spotlight" ? <Pick label={t("liveStudio.widgets")} value={step.value} options={widgets.map((w) => [w.id, t(`liveStudio.kinds.${w.kind}`)] as const)} onChange={(value) => edit({ value })} /> : null}
                      <NumberField label={t("liveStudio.fx.sequences.wait")} min={0} max={60} value={Math.round(step.delayMs / 1000)} onValue={(sec) => edit({ delayMs: sec * 1000 })} />
                    </View>
                    <RemoveButton label={t("liveStudio.fx.sequences.removeStep", { n: i + 1 })} onPress={() => change(s.id, { steps: s.steps.filter((_, j) => j !== i) })} />
                  </View>
                );
              })}
              {s.steps.length < MAX.steps ? <TextButton onPress={() => change(s.id, { steps: [...s.steps, { kind: "title", delayMs: 1000, value: "" }] })}>{t("liveStudio.fx.sequences.addStep")}</TextButton> : null}
            </View>
          ) : null}
        </View>
      ))}
      {all.length < MAX.sequences ? <TextButton onPress={add}>{t("liveStudio.fx.sequences.add")}</TextButton> : null}
    </View>
  );
}
