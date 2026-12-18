import { useMemo, useState } from "react";
import type { JackpotPerson } from "./jackpot";

// Percentages on the 4:5 winter scene. Scatter the first few ornaments
// across the branches and leave the star, light strands and gifts clear.
export const branches = [
  [50, 44], [26, 56], [74, 56], [50, 21], [18, 74], [82, 74],
  [42, 33], [58, 33], [50, 74], [34, 45], [66, 45], [42, 59],
  [34, 73], [66, 73], [58, 59],
] as const;

type Choice = { page: number; person?: JackpotPerson; winner?: string };

export function treePage(people: JackpotPerson[], me?: string | null, result?: JackpotPerson, choice?: Choice) {
  const winner = result?.address;
  // A new draw takes precedence over browsing. Keep following the selected
  // address when a refreshed participant list changes its position.
  const current = choice?.winner === winner ? choice : undefined;
  const target = current ? current.person?.address : winner ?? me;
  const key = target?.toLowerCase();
  const found = key ? people.findIndex(p => p.address.toLowerCase() === key) : -1;
  // Search, recent joins and the confirmed result can include someone
  // outside the first 2,000 records. Keep that portrait available locally.
  const extra = current ? current.person : result;
  const append = found < 0 ? extra : undefined;
  const index = append ? people.length : found;
  const count = Math.max(1, Math.ceil((people.length + (append ? 1 : 0)) / branches.length));
  const page = index < 0 ? Math.min(current?.page ?? 0, count - 1) : Math.floor(index / branches.length);
  const start = page * branches.length;
  const visible = people.slice(start, start + branches.length);
  if (append) visible.push(append);
  return { page, count, visible, selected: append ?? people[index] };
}

export function useJackpotTree(people: JackpotPerson[], me?: string | null, result?: JackpotPerson) {
  const [choice, setChoice] = useState<Choice>();
  const state = useMemo(() => treePage(people, me, result, choice), [people, me, result, choice]);
  const { page, count } = state;
  const winner = result?.address;
  const go = (step: number) => setChoice({ page: (page + step + count) % count, winner });
  const select = (person: JackpotPerson) => setChoice({ page, person, winner });
  return { ...state, go, select };
}
