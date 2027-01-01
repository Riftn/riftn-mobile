/**
 * Games for the room. Each is played on the stream's own live poll, so votes
 * are counted by the server, once a person, and every screen shows the same
 * result. King of the Stream follows the loyalty board. Nothing is staked.
 * The twin of the web Live Studio's GamePanel.
 */
import React, { useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useMutation } from "@tanstack/react-query";
import { KitButton } from "../../page/PageKit";
import { toastError } from "../../../libs";
import { closePoll, startPoll } from "../../../services/live.service";
import { POLL_DURATIONS, POLL_OPTION_MAX, POLL_QUESTION_MAX, isPollOpen, type LivePoll } from "../../../libs/live-overlay/polls";
import { GAMES, type Game, type GameId, type StudioFx } from "../../../libs/live-overlay/fx/config";
import { GAME_OPTIONS } from "../../../libs/live-overlay/fx/games";
import { NumberInput } from "../NumberInput";
import { FIELD, Label } from "../WidgetSettingsForm";
import { Choice, Pick, RemoveButton, TextButton, TextField } from "./controls";

interface Props {
  poll: LivePoll | null;
  onPoll: (poll: LivePoll | null) => void;
  /** The game the stream has now. */
  game: Game | null;
  /** Saves onto the stream. Resolves false when it could not. */
  onLive: (change: (fx: StudioFx) => StudioFx) => Promise<boolean>;
}

const DEFAULTS: Record<Exclude<GameId, "king">, number> = { teams: 2, discs: 5, predict: 2, boss: 3, territory: 3, race: 4 };

export function GameSection({ poll, onPoll, game, onLive }: Props) {
  const { t } = useTranslation();
  const [id, setId] = useState<GameId>("teams");
  const names = (g: GameId) => (g === "king" ? [] : Array.from({ length: DEFAULTS[g] }, (_, i) => t(`liveStudio.fx.games.answers.${g}.${i}`)));
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<string[]>(() => names("teams"));
  const [duration, setDuration] = useState(120);
  const [hits, setHits] = useState(50);
  const pick = (g: GameId) => {
    setId(g);
    setOptions(names(g));
    setQuestion("");
  };
  const running = !!game && (game.id === "king" || (!!poll && poll.id === game.poll));
  const open = running && !!poll && game!.id !== "king" && isPollOpen(poll, Date.now());
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const need = id === "king" ? null : GAME_OPTIONS[id];
  const ready = !need || (filled.length >= need.min && filled.length <= need.max && new Set(filled.map((o) => o.toLowerCase())).size === filled.length);

  const start = useMutation({
    mutationFn: async () => {
      let started: LivePoll | null = null;
      if (id !== "king") {
        started = await startPoll({ question: question.trim() || t(`liveStudio.fx.games.ask.${id}`), options: filled, durationSec: duration });
        if (!started) throw new Error("no poll");
        onPoll(started);
      }
      const shown = await onLive((fx) => ({ ...fx, game: { id, poll: started?.id ?? "", answer: -1, hits } }));
      // The vote is open either way: say what viewers see instead of calling it a failure.
      if (!shown && started) toastError(t("liveStudio.fx.games.plainPoll"));
    },
    onError: (err: any) => toastError(t((err?.httpStatus ?? err?.status ?? err?.response?.status) === 400 ? "liveStudio.polls.notLive" : "liveStudio.fx.games.startFailed")),
  });
  const stop = useMutation({
    mutationFn: async () => {
      if (open) onPoll(await closePoll());
      else await onLive((fx) => ({ ...fx, game: null }));
    },
    onError: () => toastError(t("liveStudio.polls.closeFailed")),
  });
  const answer = useMutation({ mutationFn: (i: number) => onLive((fx) => ({ ...fx, game: fx.game && { ...fx.game, answer: i } })) });

  return (
    <View className="gap-3">
      {running ? (
        <View className="gap-2">
          <View className="flex-row items-center justify-between gap-3">
            <Text className="text-white text-sm font-semibold flex-1" numberOfLines={1}>{t(`liveStudio.fx.games.${game!.id}`)}</Text>
            <KitButton variant="quiet" disabled={stop.isPending} label={t(open ? "liveStudio.polls.end" : "liveStudio.fx.games.clear")} onPress={() => stop.mutate()} />
          </View>
          {game!.id === "predict" && poll && !open && game!.answer < 0 ? (
            <View className="gap-2">
              <Text className="text-white text-sm font-medium">{t("liveStudio.fx.games.whatHappened")}</Text>
              <View className="flex-row flex-wrap gap-2">
                {poll.options.map((o, i) => (
                  <KitButton key={i} variant="quiet" fit disabled={answer.isPending} label={o.text} onPress={() => answer.mutate(i)} />
                ))}
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
      <View className="flex-row flex-wrap justify-between" style={{ rowGap: 8 }}>
        {GAMES.map((g) => (
          <Choice key={g} label={t(`liveStudio.fx.games.${g}`)} picked={id === g} onPress={() => pick(g)} />
        ))}
      </View>
      <Text className="text-theme-neutrals-400 text-sm">{t(`liveStudio.fx.games.how.${id}`)}</Text>
      {need ? (
        <>
          <TextField label={t("liveStudio.polls.question")} value={question} max={POLL_QUESTION_MAX} placeholder={t(`liveStudio.fx.games.ask.${id}`)} onChange={setQuestion} />
          {options.map((o, i) => (
            <View key={i} className="flex-row items-end gap-1">
              <View className="flex-1">
                <TextField label={t("liveStudio.polls.option", { n: i + 1 })} value={o} max={POLL_OPTION_MAX} onChange={(v) => setOptions((l) => l.map((x, j) => (j === i ? v : x)))} />
              </View>
              {options.length > need.min ? <RemoveButton label={t("liveStudio.polls.removeOption", { n: i + 1 })} onPress={() => setOptions((l) => l.filter((_, j) => j !== i))} /> : null}
            </View>
          ))}
          {options.length < need.max ? <TextButton onPress={() => setOptions((l) => [...l, ""])}>{t("liveStudio.polls.addOption")}</TextButton> : null}
          <Pick
            label={t("liveStudio.polls.duration")}
            value={String(duration)}
            options={POLL_DURATIONS.map((s) => [String(s), s < 60 ? t("liveStudio.polls.seconds", { count: s }) : t("liveStudio.polls.minutes", { count: s / 60 })] as const)}
            onChange={(v) => setDuration(Number(v))}
          />
          {id === "boss" ? (
            <View>
              <Label>{t("liveStudio.fx.games.hits")}</Label>
              <NumberInput className={FIELD} style={{ height: 44 }} accessibilityLabel={t("liveStudio.fx.games.hits")} min={1} max={1_000_000} value={hits} onValue={setHits} />
            </View>
          ) : null}
        </>
      ) : null}
      <KitButton disabled={!ready || start.isPending} label={t("liveStudio.fx.games.start")} onPress={() => start.mutate()} />
    </View>
  );
}
