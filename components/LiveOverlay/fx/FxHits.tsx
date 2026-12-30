/**
 * The parts of a dressed widget a viewer can touch: a poll's answers and the
 * people in a ranking. Real buttons, laid exactly over what the canvas drew.
 */
import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { OverlayWidget } from "../../../libs/live-overlay/types";
import type { PictureRect } from "../../../libs/live-overlay/layout";
import { newWidget } from "../../../libs/live-overlay/registry";
import { POLL_ID } from "../../../libs/live-overlay/fx/stage";
import type { RoomUser } from "../../../libs/live-overlay/fx/feed";
import { personName } from "../../../libs/person-name";
import type { PollState } from "../poll";
import type { FxState } from "./FxLayer";

interface Props {
  state: FxState;
  widgets: OverlayWidget[];
  place: (w: OverlayWidget) => PictureRect;
  /** The overlay is this app's to draw. With it burned in, only the poll is touched here. */
  inApp: boolean;
  polls: Omit<PollState, "interactive">;
  onPerson?: (user: RoomUser) => void;
}

const MIN_TAP = 44;

export function FxHits({ state, widgets, place, inApp, polls, onPerson }: Props) {
  const { t } = useTranslation();
  const { stage } = state;
  // Rankings move as gifts land, so the boxes are taken again every second.
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);
  const poll = stage.livePoll;
  const all = widgets.filter((w) => w.enabled);
  if (poll && !all.some((w) => w.kind === "poll")) all.push({ ...newWidget("poll", []), id: POLL_ID });
  const open = !!poll && !poll.closed && Date.parse(poll.endsAt) > Date.now();
  const canVote = open && polls.myVote == null && !!polls.vote && !polls.voting && polls.problem !== "deviceUsed";

  return (
    <>
      {all.map((w) => {
        if (w.kind !== "poll" && (!inApp || !onPerson)) return null;
        const at = place(w);
        const hits = stage.hits(w, { x: 0, y: 0, w: at.width, h: at.height });
        if (!hits.length) return null;
        return (
          <View key={w.id} pointerEvents="box-none" style={{ position: "absolute", left: at.left, top: at.top, width: at.width, height: at.height }}>
            {hits.map((hit, i) => {
              const box = { position: "absolute" as const, left: hit.box.x, top: hit.box.y, width: hit.box.w, height: hit.box.h };
              // A short row is still a full-size target where there is nothing next to it to steal from.
              const grow = hits.length === 1 ? Math.max(0, (MIN_TAP - hit.box.h) / 2) : 0;
              if (hit.vote !== undefined && poll) {
                const mine = polls.myVote === hit.vote;
                return (
                  <Pressable
                    key={i}
                    style={box}
                    disabled={!canVote}
                    accessibilityRole="button"
                    accessibilityState={{ selected: mine, disabled: !canVote }}
                    accessibilityLabel={t("liveOverlay.poll.voteFor", { option: poll.options[hit.vote]?.text ?? "" })}
                    onPress={() => polls.vote?.(hit.vote!)}
                  />
                );
              }
              return hit.user && onPerson ? (
                <Pressable key={i} style={box} hitSlop={{ top: grow, bottom: grow }} accessibilityRole="button" accessibilityLabel={personName(hit.user)} onPress={() => onPerson(hit.user!)} />
              ) : null;
            })}
            {w.kind === "poll" && polls.problem ? (
              <Text accessibilityLiveRegion="polite" style={{ position: "absolute", left: 0, right: 0, top: "100%", marginTop: 6, textAlign: "center", color: "#fff", fontSize: 12, fontWeight: "600", textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 4 }}>
                {t(`liveOverlay.poll.${polls.problem}`)}
              </Text>
            ) : null}
          </View>
        );
      })}
    </>
  );
}
