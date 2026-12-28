import { contributeToDao, payRiftn, TokensShortError, topUpStudio } from "../../libs/riftn-pay";
import { storage } from "../../libs/storage";

let config: Record<string, unknown>;
let answers: Array<() => unknown>;
const sent: Array<{ url: string; body: any }> = [];

jest.mock("../../libs/api.client", () => ({ apiClient: { get: (url: string) => mockGet(url), fetch: (url: string) => mockGet(url), post: (url: string, body: unknown) => mockPost(url, body) } }));
jest.mock("../../libs/toast", () => ({ toastWithAction: jest.fn() }));

async function mockGet(url: string) { return url.endsWith("/config") ? config : { balance: "12" }; }
async function mockPost(url: string, body: any) {
  sent.push({ url, body });
  return (answers.shift() ?? (() => ({ receipt: `0x${body.key}` })))();
}

const WALLET = "0xAbC0000000000000000000000000000000000001";
const fail = (extra: Record<string, unknown>) => () => { throw Object.assign(new Error("no"), extra); };
const pay = (over = {}) => payRiftn({ wallet: WALLET, purpose: "sms", item: "deposit", amount: 499.2, wait: async () => undefined, ...over });

describe("paying Riftn from Tokens", () => {
  beforeEach(() => {
    storage.clearAll();
    sent.length = 0;
    config = { enabled: true, payRiftn: true };
    answers = [];
  });

  it("sends the same key until the feature took the receipt, then a new one", async () => {
    answers = [fail({}), fail({ status: 502 })];
    const first = await pay();
    expect(sent).toHaveLength(3);
    expect(sent[0].body).toMatchObject({ amount: "500", purpose: "sms" });
    const again = await pay();
    expect(again.txHash).toBe(first.txHash);
    expect(again.chainId).toBe(0);
    again.done();
    expect((await pay()).txHash).not.toBe(first.txHash);
  });

  it("keeps the key when every try got lost", async () => {
    answers = Array.from({ length: 4 }, () => fail({}));
    await expect(pay()).rejects.toThrow("no");
    await pay();
    expect(new Set(sent.map(s => s.body.key)).size).toBe(1);
  });

  it("says how much is missing and starts fresh after a no", async () => {
    answers = [fail({ status: 402 })];
    const err = await pay().catch(e => e);
    expect(err).toBeInstanceOf(TokensShortError);
    expect(err).toMatchObject({ amount: 500, held: 12 });
    await pay();
    expect(new Set(sent.map(s => s.body.key)).size).toBe(2);
  });

  it("charges nothing while the feature or the server cannot take it", async () => {
    await expect(pay({ ready: false })).rejects.toThrow();
    config = { enabled: true };
    await expect(pay()).rejects.toThrow();
    expect(sent).toHaveLength(0);
  });

  it("tops up the Studio once per press", async () => {
    answers = [fail({}), () => ({ ok: true })];
    await topUpStudio(WALLET, 5000, async () => undefined);
    await topUpStudio(WALLET, 5000, async () => undefined);
    expect(sent.map(s => s.url)).toEqual(Array(3).fill("/subscription-credits/from-app-tokens"));
    expect(sent[0].body.key).toBe(sent[1].body.key);
    expect(sent[2].body.key).not.toBe(sent[0].body.key);
  });

  it("gives to the DAO once per try, and takes nothing until votes count it", async () => {
    const give = () => contributeToDao(WALLET, 2000, async () => undefined);
    await expect(give()).rejects.toThrow();
    expect(sent).toHaveLength(0);
    config = { enabled: true, dao: true };
    answers = [fail({})];
    await give();
    await give();
    expect(sent.map(s => s.url)).toEqual(Array(3).fill("/app-tokens/dao"));
    expect(sent[0].body).toMatchObject({ amount: "2000" });
    expect(sent[1].body.key).toBe(sent[0].body.key);
    expect(sent[2].body.key).not.toBe(sent[0].body.key);
  });
});
