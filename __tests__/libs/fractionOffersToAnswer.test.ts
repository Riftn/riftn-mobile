import { offersToAnswer } from "../../libs/fractionOffersToAnswer";

const me = "0xAA";
const offer = (id: string, over = {}) => ({ id, token_id: "42", chain_id: 8453, buyer_address: "0xbb", quantity: 10, ...over });
const held = [{ tokenId: "42", chainId: 8453, balance: 50 }];

describe("offersToAnswer", () => {
  it("adds the offers made to any holder of a post you can fill", () => {
    const list = offersToAnswer({ received: [offer("mine")], open: [offer("open"), offer("no-chain", { chain_id: null })] }, held, me);
    expect(list.map((o) => o.id)).toEqual(["mine", "open", "no-chain"]);
  });

  it("leaves out your own, bigger ones, and posts you do not hold", () => {
    const open = [
      offer("own", { buyer_address: "0xaa" }),
      offer("big", { quantity: 51 }),
      offer("other", { token_id: "43" }),
      offer("chain", { chain_id: 56 }),
    ];
    expect(offersToAnswer({ received: [], open }, held, me)).toEqual([]);
    expect(offersToAnswer(undefined, held, me)).toEqual([]);
  });
});
