import type { StageDubBill } from "../../libs/stage-dub";

const mockInvoke = jest.fn();
const mockPost = jest.fn();
const mockChannels: Record<string, any> = {};
const mockPlayer = { add: jest.fn(), stop: jest.fn() };

jest.mock("../../services/supabase", () => ({
  supabase: {
    functions: { invoke: (name: string, options: any) => mockInvoke(name, options) },
    removeChannel: jest.fn(),
    channel: (name: string) => {
      const channel: any = {
        handlers: {} as Record<string, (message: any) => void>,
        on(_type: string, { event }: any, handler: any) { channel.handlers[event] = handler; return channel; },
        subscribe(ready?: (status: string) => void) { ready?.("SUBSCRIBED"); return channel; },
        track: jest.fn(async () => undefined),
        untrack: jest.fn(async () => undefined),
        send: jest.fn(async () => undefined),
        presenceState: () => ({}),
      };
      mockChannels[name] = channel;
      return channel;
    },
  },
}));
jest.mock("../../libs/auth.utils", () => ({ getAuthToken: async () => "token" }));
jest.mock("../../libs/toast", () => ({ toastError: jest.fn(), toastInfo: jest.fn(), toastSuccess: jest.fn(), toastWithAction: jest.fn() }));
jest.mock("../../libs/stage-dub-player", () => ({ createDubPlayer: () => mockPlayer }));
jest.mock("../../libs/api.client", () => ({
  apiClient: { get: async () => ({ enabled: true, payRiftn: true, balance: "5000" }), fetch: async () => ({ enabled: true, payRiftn: true }), post: (url: string, body: any) => mockPost(url, body) },
}));

import { dismissStageDubBill, enterStageDubRoom, getStageDub, leaveStageDubRoom, payStageDubBill, startStageDub, stopStageDub } from "../../libs/stage-dub";
import { storage } from "../../libs/storage";
import { toastInfo } from "../../libs/toast";

const SPACE = "stage-1";
const WALLET = "0xAbC0000000000000000000000000000000000001";
let tabs: Record<string, { minutes: number; settled: boolean }>;
let refuseStart: any;
let settleOk: boolean;
const asked = (action: string) => mockInvoke.mock.calls.filter(([, o]) => o.body.action === action);
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const line = (lang = "tr") => mockChannels[`stage-captions:${SPACE}`].handlers["caption-translation"]({ payload: { id: "l", translations: { [lang]: "Merhaba" } } });
const clip = (lang = "tr") => mockChannels[`stage-captions:${SPACE}:audio`].handlers["caption-audio"]({ payload: { id: "l", lang, audio: "AAAA" } });
const minute = async () => { jest.advanceTimersByTime(60_000); await flush(); };

beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  storage.clearAll();
  tabs = {};
  refuseStart = null;
  settleOk = true;
  mockPost.mockImplementation(async (_url: string, body: any) => ({ receipt: `0x${body.key}` }));
  mockInvoke.mockImplementation(async (_name: string, { body }: any) => {
    const tab = tabs[body.spaceId];
    if (body.action === "bill") return { data: { minutes: tab?.settled ? 0 : tab?.minutes ?? 0, owedDhb: tab?.settled ? 0 : (tab?.minutes ?? 0) * 111, tokensReady: true, settled: !!tab?.settled } };
    if (body.action === "start") {
      if (refuseStart) return { data: null, error: { context: { json: async () => refuseStart } } };
      tabs[body.spaceId] = { minutes: 0, settled: false };
      return { data: { token: "pass-0", minutes: 0, pricePerMinuteDhb: 111 } };
    }
    if (body.action === "tick") { tab.minutes += 1; return { data: { token: `pass-${tab.minutes}`, minutes: tab.minutes } }; }
    if (body.action === "settle") { if (!settleOk) return { data: null, error: {} }; tab.settled = true; return { data: { ok: true } }; }
    return { data: null };
  });
  enterStageDubRoom({ spaceId: SPACE, wallet: WALLET, getEngine: () => ({}) as any });
  await flush();
});

afterEach(async () => {
  leaveStageDubRoom();
  await flush();
  dismissStageDubBill();
  jest.useRealTimers();
});

describe("hearing a stage in your language", () => {
  it("hands speakers the pass with its language, and renews it each minute", async () => {
    expect(await startStageDub("tr")).toBe(true);
    const { track } = mockChannels[`stage-captions:${SPACE}`];
    expect(track).toHaveBeenLastCalledWith({ lang: "tr", dub: "pass-0" });
    line(); clip(); clip("es");
    expect(mockPlayer.add).toHaveBeenCalledTimes(1);
    await minute();
    expect(track).toHaveBeenLastCalledWith({ lang: "tr", dub: "pass-1" });
    expect(getStageDub()).toMatchObject({ language: "tr", minutes: 1 });
  });

  it("takes nothing while listening, and shows the bill when the room is left", async () => {
    await startStageDub("tr");
    line(); clip();
    await minute();
    await minute();
    expect(mockPost).not.toHaveBeenCalled();
    leaveStageDubRoom();
    await flush();
    expect(mockPlayer.stop).toHaveBeenCalled();
    expect(getStageDub().bill).toMatchObject<Partial<StageDubBill>>({ spaceId: SPACE, minutes: 2, owed: 222 });
  });

  it("owes nothing when stopped inside the first minute", async () => {
    await startStageDub("tr");
    stopStageDub();
    await flush();
    expect(getStageDub()).toMatchObject({ language: null, bill: null });
  });

  it("stops before counting a minute nobody read out", async () => {
    await startStageDub("tr");
    line(); line();
    await minute();
    expect(asked("tick")).toHaveLength(0);
    expect(getStageDub()).toMatchObject({ language: null, bill: null });
    expect(toastInfo).toHaveBeenCalledTimes(1);
  });

  it("shows the unpaid bill of another stage that blocks a start", async () => {
    tabs.other = { minutes: 3, settled: false };
    refuseStart = { code: "UNSETTLED", unsettled: [{ space_id: "other" }] };
    expect(await startStageDub("tr")).toBe(false);
    expect(getStageDub().bill).toMatchObject({ spaceId: "other", owed: 333 });
  });

  it("sends no Tokens for a bill the server can no longer find", async () => {
    await startStageDub("tr");
    line(); clip();
    await minute();
    stopStageDub();
    await flush();
    expect(getStageDub().bill).toMatchObject({ owed: 111 });
    delete tabs[SPACE];
    expect(await payStageDubBill()).toBe(false);
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("pays once, however often the confirmation gets lost", async () => {
    await startStageDub("tr");
    line(); clip();
    await minute();
    stopStageDub();
    await flush();
    settleOk = false;
    expect(await payStageDubBill()).toBe(false);
    expect(getStageDub().bill).not.toBeNull();
    settleOk = true;
    expect(await payStageDubBill()).toBe(true);
    expect(mockPost.mock.calls[0][1]).toMatchObject({ amount: "111", purpose: "dub" });
    expect(new Set(mockPost.mock.calls.map(([, body]) => body.key)).size).toBe(1);
    expect(getStageDub().bill).toBeNull();
  });

  it("asks again when the total grew after it was shown", async () => {
    await startStageDub("tr");
    line(); clip();
    await minute();
    stopStageDub();
    await flush();
    tabs[SPACE].minutes = 2;
    expect(await payStageDubBill()).toBe(false);
    expect(mockPost).not.toHaveBeenCalled();
    expect(getStageDub().bill).toMatchObject({ minutes: 2, owed: 222 });
  });
});
