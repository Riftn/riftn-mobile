import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useBlockedAuthorsVersion } from "../libs/blocked-authors";
import { shownFaces, type PlaceFace } from "./useGameLobbies";
import { useKidsModeLock } from "./useKidsModeLock";

/** `faces` are public accounts only, hosts first. Missing from an older server. */
export type SquareNow = { people: number; halls: { name: string; title: string }[]; faces?: PlaceFace[] };

function useSquare(enabled: boolean) {
  return useQuery({
    queryKey: ["square-now"], refetchInterval: 30_000, enabled,
    queryFn: async (): Promise<SquareNow> => {
      const reply = await fetch("https://api.dehub.io/api/square");
      if (!reply.ok) throw new Error(`square ${reply.status}`);
      return reply.json();
    },
  });
}

/** Who is in the town hall square right now. */
export const useSquareNow = (enabled: boolean) => useSquare(enabled).data;

/** The same for the activity bar: nothing while it is empty or in Kids Mode, and nobody the reader blocked or muted. */
export function useSquareCrowd(enabled: boolean) {
  const open = !useKidsModeLock() && enabled;
  const { data, isLoading, failureCount } = useSquare(open);
  const blocked = useBlockedAuthorsVersion();
  const people = open ? data?.people ?? 0 : 0;
  const square = useMemo((): SquareNow | null =>
    data && people > 0 ? { people, halls: data.halls ?? [], faces: shownFaces(data.faces) } : null,
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `blocked` changes when the block list does
  [data, people, blocked]);
  // One failed try is enough to go on without it.
  return { square, loading: isLoading && !failureCount };
}
