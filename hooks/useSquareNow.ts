import { useQuery } from "@tanstack/react-query";

type SquareNow = { people: number; halls: { name: string; title: string }[] };

/** Who is in the town hall square right now. */
export function useSquareNow(enabled: boolean) {
  return useQuery({
    queryKey: ["square-now"], refetchInterval: 30_000, enabled,
    queryFn: async (): Promise<SquareNow> => {
      const reply = await fetch("https://api.dehub.io/api/square");
      if (!reply.ok) throw new Error(`square ${reply.status}`);
      return reply.json();
    },
  }).data;
}
