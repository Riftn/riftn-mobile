import { immersiveTabOffset } from "../../libs/immersiveTabs";

it("keeps the active tab visible after measuring leading controls", () => {
  expect(immersiveTabOffset(0, 0, 80, 390)).toBe(0);
  expect(immersiveTabOffset(44, 350, 80, 390)).toBe(346);
  expect(immersiveTabOffset(44, 350, 80, 100)).toBe(374);
  expect(immersiveTabOffset(44, 350, 120, 100)).toBe(394);
});
