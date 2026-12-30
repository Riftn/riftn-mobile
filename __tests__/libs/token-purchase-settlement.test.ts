let mockKeys = 0;
jest.mock("../../services/app-tokens.service", () => ({
  newAppTokenKey: () => `key-${++mockKeys}`,
}));

import { buyWithTokens } from "../../libs/token-purchase";

const now = async () => {};
const answer = (status: number) => Object.assign(new Error("no"), { status });

describe("buying from the Tokens balance", () => {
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
});
