import { isPhoneTurn } from "../hooks/useUprightWindow";

const phone = { width: 390, height: 844 };

describe("isPhoneTurn", () => {
  it("knows a phone lying on its side", () => {
    expect(isPhoneTurn(phone, { width: 844, height: 390 })).toBe(true);
    // Android takes the system bars off the window's edges.
    expect(isPhoneTurn({ width: 411, height: 867 }, { width: 830, height: 387 })).toBe(true);
  });
  it("lets a real resize through", () => {
    expect(isPhoneTurn(phone, { width: 390, height: 380 })).toBe(false);
    expect(isPhoneTurn({ width: 820, height: 1180 }, { width: 1180, height: 820 })).toBe(false);
    expect(isPhoneTurn({ width: 844, height: 390 }, phone)).toBe(false);
  });
});
