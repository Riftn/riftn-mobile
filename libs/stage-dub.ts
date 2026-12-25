/**
 * Hearing a live stage in your own language (app half)
 * ====================================================
 * Same service, price and rules as web's use-stage-dubbing.ts. Starting takes
 * no Tokens: the server counts full minutes, and when the listener stops or
 * leaves they see the total and pay it once.
 *
 * Kept outside React because it outlives the room's screen: it goes on while
 * the room is minimised, and the bill is shown after the room has closed.
 */
import { useSyncExternalStore } from "react";
import type { IRtcEngine } from "react-native-agora";
import i18n from "i18next";
import { supabase } from "../services/supabase";
import { getAuthToken } from "./auth.utils";
import { createLogger } from "./logger";
import { forgetRiftnPayment, payRiftn, toastTokensShort } from "./riftn-pay";
import { joinCaptionChannel, joinSpokenLines } from "./stage-caption-channel";
import { createDubPlayer } from "./stage-dub-player";
import { toastError, toastInfo, toastSuccess } from "./toast";

const log = createLogger("StageDub");

/** How often the server is asked to count a minute. It also renews the pass, which lasts 75 seconds. */
const MINUTE_MS = 60_000;
/** A translated line this old should have been read out by now. */
const LINE_GRACE_MS = 10_000;

export interface StageDubQuote {
  pricePerMinuteDhb: number;
  minimumDhb: number;
  clonedVoice: boolean;
  tokensReady?: boolean;
}

export interface StageDubBill {
  spaceId: string;
  wallet: string;
  minutes: number;
  owed: number;
  tokensReady: boolean;
}

interface StageDubState {
  /** The language being heard, null when off. */
  language: string | null;
  minutes: number;
  pricePerMinute: number;
  starting: boolean;
  bill: StageDubBill | null;
  paying: boolean;
}

interface Room { spaceId: string; wallet: string; getEngine: () => IRtcEngine }

interface Session {
  room: Room;
  language: string;
  player: ReturnType<typeof createDubPlayer>;
  captions: ReturnType<typeof joinCaptionChannel>;
  spoken: ReturnType<typeof joinSpokenLines>;
  timer: ReturnType<typeof setInterval>;
  /** When each translated line of this minute arrived, and how many were read out. */
  lines: number[];
  heard: number;
}

let state: StageDubState = { language: null, minutes: 0, pricePerMinute: 0, starting: false, bill: null, paying: false };
const subscribers = new Set<() => void>();
const set = (patch: Partial<StageDubState>) => {
  state = { ...state, ...patch };
  subscribers.forEach((cb) => cb());
};
const subscribe = (cb: () => void) => {
  subscribers.add(cb);
  return () => { subscribers.delete(cb); };
};
export const getStageDub = () => state;
export const useStageDub = () => useSyncExternalStore(subscribe, getStageDub, getStageDub);

let room: Room | null = null;
let session: Session | null = null;

interface Answer<T> { data: T | null; failed: boolean; body?: any }

async function ask<T>(body: Record<string, unknown>, wallet: string | null): Promise<Answer<T>> {
  try {
    const headers: Record<string, string> = {};
    if (wallet) {
      const token = await getAuthToken();
      if (!token) return { data: null, failed: true };
      headers["x-dehub-token"] = token;
      headers["x-wallet-address"] = wallet.toLowerCase();
    }
    const { data, error } = await supabase.functions.invoke("dub-session", { body, headers });
    // A refusal carries its reason in the response itself, not in `data`.
    if (error) return { data: null, failed: true, body: await (error as any).context?.json?.().catch(() => null) };
    if (data?.error) return { data: null, failed: true, body: data };
    return { data: data as T, failed: !data };
  } catch (err) {
    log.warn("Dub service did not answer:", err);
    return { data: null, failed: true };
  }
}

/** Price per minute and whose voice it is. Free, and needs no account. */
export async function fetchStageDubQuote(spaceId: string): Promise<StageDubQuote> {
  const { data } = await ask<StageDubQuote>({ action: "quote", spaceId }, null);
  if (!data?.pricePerMinuteDhb) throw new Error("No price");
  return data;
}

type Tab = { minutes: number; owedDhb: number; tokensReady?: boolean; settled: boolean };

/** Put what the server counted in front of the listener. False when nothing is owed; null when it did not answer. */
async function showOpenBill(spaceId: string, wallet: string): Promise<boolean | null> {
  const { data } = await ask<Tab>({ action: "bill", spaceId }, wallet);
  if (!data) return null;
  if (data.settled || data.minutes <= 0 || data.owedDhb <= 0) return false;
  set({ bill: { spaceId, wallet, minutes: data.minutes, owed: data.owedDhb, tokensReady: data.tokensReady === true } });
  return true;
}

/** The phone is in this room. An unpaid bill from an earlier visit is shown again, as on web. */
export function enterStageDubRoom(next: Room) {
  room = next;
  void showOpenBill(next.spaceId, next.wallet);
}

export function leaveStageDubRoom() {
  stopStageDub();
  room = null;
}

export function stopStageDub() {
  const ended = session;
  if (!ended) return;
  session = null;
  clearInterval(ended.timer);
  ended.player.stop();
  ended.captions.hear(null);
  ended.captions.leave();
  ended.spoken.leave();
  const { minutes, pricePerMinute } = state;
  set({ language: null, minutes: 0 });
  const { spaceId, wallet } = ended.room;
  void showOpenBill(spaceId, wallet).then((shown) => {
    // No answer: show this phone's own count. Paying asks the server again first.
    if (shown === null && minutes > 0 && !state.bill) {
      set({ bill: { spaceId, wallet, minutes, owed: minutes * pricePerMinute, tokensReady: true } });
    }
  });
}

async function countMinute(current: Session) {
  if (session !== current) return;
  // Lines were translated but none was read out: a speaker on an old version,
  // or the voice service is down. Stop before this minute is counted.
  const due = current.lines.filter((at) => Date.now() - at > LINE_GRACE_MS).length;
  if (due >= 2 && current.heard === 0) {
    stopStageDub();
    toastInfo(i18n.t("stageDub.noVoice"));
    return;
  }
  current.lines = [];
  current.heard = 0;
  const { data } = await ask<{ token: string; minutes: number }>(
    { action: "tick", spaceId: current.room.spaceId, language: current.language },
    current.room.wallet,
  );
  if (session !== current) return;
  if (!data?.token) {
    stopStageDub();
    toastInfo(i18n.t("stageDub.stopped"));
    return;
  }
  current.captions.hear({ lang: current.language, pass: data.token });
  set({ minutes: data.minutes });
}

/** Start hearing the room in `language`. True once it is on. */
export async function startStageDub(language: string): Promise<boolean> {
  const here = room;
  if (!here || session || state.starting) return false;
  set({ starting: true });
  try {
    // Last time on this stage was not paid yet: that first.
    if (await showOpenBill(here.spaceId, here.wallet)) return false;
    const { data, body } = await ask<{ token: string; minutes?: number; pricePerMinuteDhb: number }>(
      { action: "start", spaceId: here.spaceId, language },
      here.wallet,
    );
    if (!data?.token) {
      // An unpaid bill from another stage or a call blocks a new start. Show that one.
      const unpaid = body?.code === "UNSETTLED" ? body.unsettled?.[0]?.space_id : null;
      if (!unpaid || !(await showOpenBill(unpaid, here.wallet))) toastError(null, i18n.t("stageDub.startFailed"));
      return false;
    }
    // Left the room while it was starting. No minute was counted.
    if (room !== here) return false;

    const player = createDubPlayer(here.getEngine, () => {
      stopStageDub();
      toastInfo(i18n.t("stageDub.stopped"));
    });
    const current: Session = {
      room: here,
      language,
      player,
      lines: [],
      heard: 0,
      captions: joinCaptionChannel(here.spaceId, {
        onTranslation: (payload) => {
          if (payload?.translations?.[language]) session?.lines.push(Date.now());
        },
      }),
      spoken: joinSpokenLines(here.spaceId, (line) => {
        if (line?.lang !== language || typeof line.audio !== "string" || !session) return;
        session.heard += 1;
        session.player.add(line.audio);
      }),
      timer: setInterval(() => { void countMinute(current); }, MINUTE_MS),
    };
    session = current;
    current.captions.hear({ lang: language, pass: data.token });
    set({ language, minutes: data.minutes ?? 0, pricePerMinute: data.pricePerMinuteDhb });
    return true;
  } finally {
    set({ starting: false });
  }
}

/** Close the bill without paying. It stays open on the server and blocks the next start. */
export const dismissStageDubBill = () => { if (!state.paying) set({ bill: null }); };

/** Pay the bill on screen. True once the server has closed it. */
export async function payStageDubBill(): Promise<boolean> {
  const bill = state.bill;
  if (!bill || state.paying) return false;
  set({ paying: true });
  let sent = false;
  try {
    const item = { wallet: bill.wallet, purpose: "dub" as const, item: bill.spaceId, amount: bill.owed };
    const { data: tab } = await ask<Tab>({ action: "bill", spaceId: bill.spaceId }, bill.wallet);
    if (!tab) throw new Error("No answer");
    if (tab.settled) {
      forgetRiftnPayment(item);
      set({ bill: null });
      return true;
    }
    // Never send Tokens for a bill the server can't find: it could not close it.
    if (tab.owedDhb <= 0) throw new Error("No open bill");
    if (tab.owedDhb !== bill.owed) {
      // The last minute landed after the total was shown: they say yes to the new one.
      set({ bill: { ...bill, minutes: tab.minutes, owed: tab.owedDhb } });
      return false;
    }
    const payment = await payRiftn({ ...item, ready: bill.tokensReady });
    sent = true;
    const { data } = await ask<{ ok: boolean }>({ action: "settle", spaceId: bill.spaceId, txHash: payment.txHash }, bill.wallet);
    if (!data?.ok) throw new Error("Not confirmed");
    payment.done();
    set({ bill: null });
    toastSuccess(i18n.t("stageDub.paid"));
    return true;
  } catch (err) {
    // After the Tokens left, paying again sends the same receipt, never a second charge.
    if (sent) toastError(null, i18n.t("stageDub.paidNotConfirmed"));
    else if (!toastTokensShort(err)) toastError(null, i18n.t("stageDub.payFailed"));
    return false;
  } finally {
    set({ paying: false });
  }
}
