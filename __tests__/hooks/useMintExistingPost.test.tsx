import React from "react";
import { act, create } from "react-test-renderer";
import { useMintExistingPost } from "../../hooks/useMintExistingPost";
import { getNFT, mintExistingPost } from "../../services/nft.service";

jest.mock("react-native-css-interop/jsx-runtime", () => jest.requireActual("react/jsx-runtime"));
jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock("../../services/nft.service", () => ({ getNFT: jest.fn(), mintExistingPost: jest.fn() }));
jest.mock("../../libs/contract.factory", () => ({}));
jest.mock("../../services/auth/authAdapter", () => ({}));
jest.mock("../../services/mint.service", () => ({}));
jest.mock("../../config/constants", () => ({ supportedTokens: [] }));
jest.mock("../../libs/own-gas", () => ({}));
jest.mock("../../libs/auth.utils", () => ({}));
jest.mock("../../libs/toast", () => ({ toastError: jest.fn() }));
jest.mock("../../libs/logger", () => ({ createLogger: () => ({ error: jest.fn() }) }));

let current: ReturnType<typeof useMintExistingPost>;
function Probe() {
  current = useMintExistingPost();
  return null;
}

it.each([1, 56, 8453])("checks a completed mint once without signing again on %i", async chain => {
  jest.clearAllMocks();
  (getNFT as jest.Mock).mockResolvedValue({ result: { status: "minted", chainId: chain } });
  let view: ReturnType<typeof create>;
  await act(async () => { view = create(<Probe />); });
  await act(async () => {
    const first = current.mint(5588, chain);
    expect(await current.mint(5588, chain)).toBe(false);
    expect(await first).toBe(true);
  });
  expect(getNFT).toHaveBeenCalledTimes(1);
  expect(mintExistingPost).not.toHaveBeenCalled();
  await act(async () => { view.unmount(); });
});
