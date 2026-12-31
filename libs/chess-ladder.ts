import { supabase } from "../services/supabase";

/** One rung of the `chess_ladder()` Elo ladder, the same read web's board makes. */
export interface ChessLadderRow {
  wallet: string;
  rating: number;
  played: number;
  wins: number;
  losses: number;
  draws: number;
}

export async function fetchChessLadder(limit: number): Promise<ChessLadderRow[]> {
  // Not in the generated types (managed by migration), hence the loose handle.
  const { data, error } = await (
    supabase as unknown as {
      rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
    }
  ).rpc("chess_ladder", { p_limit: limit });
  if (error) throw error;
  return Array.isArray(data) ? (data as ChessLadderRow[]) : [];
}
