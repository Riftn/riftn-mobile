jest.mock("../hooks/use-web3", () => ({ buildContract: jest.fn() }));
jest.mock("../libs/aa.write", () => ({ writeContractAA: jest.fn() }));
import { ethers } from "ethers";
import { BURN_ADDRESS, burnCall } from "../services/nft-market.service";

const me = "0x1111111111111111111111111111111111111111";
const iface = new ethers.utils.Interface([
  "function transferFrom(address from, address to, uint256 tokenId)",
  "function safeBatchTransferFrom(address from, address to, uint256[] ids, uint256[] amounts, bytes data)",
]);

describe("burnCall", () => {
  it("sends an ERC-721 to the dead address with transferFrom", () => {
    const { name, args } = burnCall("erc721", "3129596", me, 1n);
    const d = iface.parseTransaction({ data: iface.encodeFunctionData(name, args as any[]) });
    expect(d.name).toBe("transferFrom");
    expect(d.args[1]).toBe(BURN_ADDRESS);
    expect(d.args[2].toString()).toBe("3129596");
  });

  it("sends every held ERC-1155 copy in a one-item batch", () => {
    const { name, args } = burnCall("erc1155", "9679", me, 25n);
    const d = iface.parseTransaction({ data: iface.encodeFunctionData(name, args as any[]) });
    expect(d.name).toBe("safeBatchTransferFrom");
    expect(d.args[2].map(String)).toEqual(["9679"]);
    expect(d.args[3].map(String)).toEqual(["25"]);
  });

  it("refuses an empty burn or a missing wallet", () => {
    expect(() => burnCall("erc1155", "1", me, 0n)).toThrow();
    expect(() => burnCall("erc721", "1", "", 1n)).toThrow();
  });
});
