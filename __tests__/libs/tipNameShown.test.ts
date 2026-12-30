import { TIP_NAME_VISIBILITY_KEY, tipNameShown } from "../../libs/profile-privacy";

it("names a tipper unless they switched it off", () => {
  expect(tipNameShown(undefined)).toBe(true);
  expect(tipNameShown({})).toBe(true);
  expect(tipNameShown({ [TIP_NAME_VISIBILITY_KEY]: "public" })).toBe(true);
  expect(tipNameShown({ [TIP_NAME_VISIBILITY_KEY]: "hidden" })).toBe(false);
});
