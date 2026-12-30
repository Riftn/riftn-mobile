const pack = { productId: "test-pack", tokens: "100" };
const catalogue = { packs: [pack], appleAccountToken: "buyer", googleAccountId: "buyer" };

describe.each(["ios", "android"])("%s token pack settlement", (platform) => {
  const post = jest.fn();
  const finish = jest.fn();
  let store: typeof import("../../libs/token-store");

  beforeEach(() => {
    jest.resetModules();
    post.mockReset();
    finish.mockReset().mockResolvedValue(true);
    const purchase = { status: "purchased", id: "apple-order", signedTransaction: "receipt",
      purchaseToken: "play-order", originalJson: "buyer", signature: "signature" };
    const buy = jest.fn().mockResolvedValue(purchase);
    const bridge = { buy, buyTokenPack: buy, consume: finish, finishTokenPurchase: finish };
    jest.doMock("react-native", () => ({ Platform: { OS: platform } }));
    jest.doMock("expo-modules-core", () => ({ requireOptionalNativeModule: () => bridge }));
    jest.doMock("../../libs/api.client", () => ({ apiClient: { post } }));
    store = require("../../libs/token-store");
  });

  it("leaves the order open until the server confirms settlement", async () => {
    for (const reply of [
      null, {}, { ok: true, status: "pending", tokens: "0" },
      { ok: false, status: "credited", tokens: "100" },
      { ok: true, status: "credited", tokens: "0" },
      { ok: true, status: "held", tokens: "100" },
      { ok: true, status: "unknown", tokens: "100" },
    ]) {
      post.mockResolvedValueOnce(reply);
      await expect(store.buyTokenPack(pack, catalogue)).resolves.toEqual({ status: "pending" });
    }
    expect(finish).not.toHaveBeenCalled();
    post.mockResolvedValueOnce({ ok: true, status: "credited", tokens: "100" });
    await expect(store.buyTokenPack(pack, catalogue)).resolves.toEqual({ status: "credited", tokens: "100" });
    expect(finish).toHaveBeenCalledTimes(1);
    expect(finish).toHaveBeenCalledWith(platform === "ios" ? "apple-order" : "play-order");
  });

  it.each(["held", "already", "refunded"])("does not report a zero %s result as a credit", async (status) => {
    post.mockResolvedValueOnce({ ok: true, status, tokens: "0" });
    await expect(store.buyTokenPack(pack, catalogue)).resolves.toEqual({ status: status === "held" ? "held" : "error" });
    expect(finish).toHaveBeenCalledTimes(1);
  });
});

export {};
