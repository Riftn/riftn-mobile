/** One colour per chain, so a mixed grid reads at a glance. */
export const CHAIN_DOT: Record<number, string> = { 56: "#F0B90B", 8453: "#0052FF", 1: "#8A92B2", 4663: "#CCFF00", 137: "#8247E5" };
/** Chains in the order their filter chips show. */
export const CHAIN_ORDER = [8453, 56, 1, 137, 4663] as const;
