/**
 * What just happened to a stream pet, one thing at a time: a snack, a treat, a
 * meal from a gift, or growing up. A gift that also makes it grow plays the
 * meal first, so the pet keeps its old look until the growing-up moment starts.
 */
import { useCallback, useEffect, useReducer } from "react";
import { PET_STAGES, type PetFeeder, type PetStage, type PetUpdate, type StreamPet } from "../../services/stream-pet.service";

export type PetMoment = { id: number; ms: number } & (
  | { kind: "snack" | "treat" | "meal"; by: PetFeeder }
  | { kind: "grew"; from: PetStage; to: PetStage }
);

export const PET_MOMENT_MS = { snack: 2600, treat: 2600, meal: 3400, grew: 4600 } as const;
/** A busy live keeps the newest few; growing up is never dropped. */
const QUEUE_MAX = 3;

let nextId = 0;

export function queueMoments(queue: PetMoment[], update: Pick<PetUpdate, "fed" | "grew">): PetMoment[] {
  const next = [...queue];
  const { fed, grew } = update;
  if (fed) next.push({ id: ++nextId, ms: PET_MOMENT_MS[fed.kind], kind: fed.kind, by: fed.by });
  if (grew) {
    const durations = [0, 3300, 3950, 4550, 5200, 7200];
    for (let at = PET_STAGES.indexOf(grew.from) + 1; at <= PET_STAGES.indexOf(grew.to); at++) {
      next.push({ id: ++nextId, ms: durations[at] + 1400, kind: "grew", from: PET_STAGES[at - 1], to: PET_STAGES[at] });
    }
  }
  // The first one is already playing, so what gives way is the oldest waiting feed.
  while (next.length > QUEUE_MAX) {
    const i = next.findIndex((m, at) => at > 0 && m.kind !== "grew");
    if (i < 0) break;
    next.splice(i, 1);
  }
  return next;
}

/** The pet as it should look now: growing up shows when its moment plays, not before. */
export function petOnAir(pet: StreamPet, queue: PetMoment[]): StreamPet {
  if (queue[0]?.kind === "grew") return { ...pet, stage: queue[0].to };
  const waiting = queue.find((m, i) => i > 0 && m.kind === "grew");
  if (!waiting || waiting.kind !== "grew") return pet;
  return { ...pet, stage: waiting.from, mood: waiting.from === "egg" ? "egg" : pet.mood };
}

type Action = { push: Pick<PetUpdate, "fed" | "grew"> } | { done: number };

function reduce(queue: PetMoment[], action: Action): PetMoment[] {
  if ("push" in action) return queueMoments(queue, action.push);
  return queue[0]?.id === action.done ? queue.slice(1) : queue;
}

export function usePetMoments() {
  const [queue, dispatch] = useReducer(reduce, []);
  const moment = queue[0] ?? null;
  useEffect(() => {
    if (!moment) return;
    const timer = setTimeout(() => dispatch({ done: moment.id }), moment.ms);
    return () => clearTimeout(timer);
  }, [moment]);
  const push = useCallback((update: Pick<PetUpdate, "fed" | "grew">) => {
    if (update.fed || update.grew) dispatch({ push: update });
  }, []);
  return { queue, moment, push };
}
