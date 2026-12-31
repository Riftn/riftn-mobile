import i18n from "i18next";
import { payTokenEntry, type TokenEntryKind } from "../services/app-tokens.service";
import { confirmTokenEntry } from "./community-kinds";

const TRIES = 20;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Pay to get into a group, channel or event from the Tokens balance, then wait
 * until the database has read that payment back from the server. The server
 * charges once per person and door, so running it twice never charges twice.
 */
export async function enterWithTokens(
  input: { kind: TokenEntryKind; id: string; price: number; wallet: string },
  wait: (ms: number) => Promise<unknown> = sleep,
): Promise<void> {
  await payTokenEntry({ kind: input.kind, id: input.id, expected: String(input.price) });
  for (let attempt = 0; attempt < TRIES; attempt++) {
    if (attempt) await wait(1200);
    const seen = await confirmTokenEntry(input.kind, input.id, input.wallet).catch(() => null);
    if (seen?.status === "paid") return;
  }
  throw new Error(i18n.t("tokenEntry.slow"));
}
