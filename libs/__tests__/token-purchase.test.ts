const mockPay = jest.fn();
const mockConfirm = jest.fn();
let mockKeys = 0;
jest.mock("../../services/app-tokens.service", () => ({
  newAppTokenKey: () => `key-${++mockKeys}`,
  payTokenEntry: (input: unknown) => mockPay(input),
}));
jest.mock("../community-kinds", () => ({ confirmTokenEntry: (...args: unknown[]) => mockConfirm(...args) }));

import { buyWithTokens } from "../token-purchase";
import { enterWithTokens } from "../token-entry";

const now = async () => {};
const answer = (status: number) => Object.assign(new Error("no"), { status });

describe("buying from the Tokens balance", () => {
  it("sends a lost request again with the same key, and stops when it is done", async () => {
    const send = jest.fn()
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockRejectedValueOnce(answer(502))
      .mockResolvedValueOnce({ pending: true })
      .mockResolvedValueOnce({ pending: false, username: "a" });
    await expect(buyWithTokens("one", send, now)).resolves.toMatchObject({ username: "a" });
    expect(new Set(send.mock.calls.map(([key]) => key)).size).toBe(1);
  });

  it("keeps one key until an explicit settlement across incomplete replies and timeouts", async () => {
    const send = jest.fn().mockResolvedValueOnce({}).mockRejectedValueOnce(answer(408))
      .mockRejectedValueOnce(answer(425)).mockResolvedValueOnce({ pending: false });
    await expect(buyWithTokens("uncertain", send, now)).resolves.toEqual({ pending: false });
    expect(send).toHaveBeenCalledTimes(4);
    expect(new Set(send.mock.calls.map(([key]) => key)).size).toBe(1);
  });

  it("stops at a rate limit and retains the original payment key", async () => {
    const send = jest.fn().mockRejectedValueOnce(answer(429)).mockResolvedValue({ pending: false });
    await expect(buyWithTokens("limited", send, now)).rejects.toThrow("no");
    expect(send).toHaveBeenCalledTimes(1);
    await buyWithTokens("limited", send, now);
    expect(send.mock.calls[0][0]).toBe(send.mock.calls[1][0]);
  });

  it("a clear no is final, and the next try is a new purchase", async () => {
    const send = jest.fn().mockRejectedValue(answer(402));
    await expect(buyWithTokens("two", send, now)).rejects.toThrow("no");
    await expect(buyWithTokens("two", send, now)).rejects.toThrow("no");
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][0]).not.toBe(send.mock.calls[1][0]);
  });

  it("keeps the key when it gives up waiting, so trying again cannot buy twice", async () => {
    const send = jest.fn().mockResolvedValue({ pending: true });
    await expect(buyWithTokens("three", send, now)).rejects.toThrow();
    send.mockResolvedValue({ pending: false });
    await buyWithTokens("three", send, now);
    expect(new Set(send.mock.calls.map(([key]) => key)).size).toBe(1);
  });
});

describe("paying to get in", () => {
  const input = { kind: "event" as const, id: "e1", price: 250, wallet: "0xabc" };
  beforeEach(() => { mockPay.mockReset().mockResolvedValue({ ok: true }); mockConfirm.mockReset(); });

  it("pays the shown price once and waits until the database has seen it", async () => {
    mockConfirm.mockResolvedValueOnce({ status: "pending" }).mockRejectedValueOnce(new Error("blip")).mockResolvedValue({ status: "paid" });
    await enterWithTokens(input, now);
    expect(mockPay).toHaveBeenCalledTimes(1);
    expect(mockPay).toHaveBeenCalledWith({ kind: "event", id: "e1", expected: "250" });
    expect(mockConfirm).toHaveBeenCalledTimes(3);
  });

  it("never asks the database when the payment was refused", async () => {
    mockPay.mockRejectedValue(answer(402));
    await expect(enterWithTokens(input, now)).rejects.toThrow("no");
    expect(mockConfirm).not.toHaveBeenCalled();
  });
});
