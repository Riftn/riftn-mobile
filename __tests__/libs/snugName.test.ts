import { measureText, nameSteps, snugName } from "../../libs/snugName";

const widthsOf = (steps: string[]) => [...steps.map(step => Array.from(step).length * 10), 8];

it("ends a long name at its dots, inside the room it has", () => {
  const name = "Christopher Wallace";
  const steps = nameSteps(name);
  expect(measureText(steps).split("\n")).toHaveLength(name.length + 1);
  expect(snugName(name, steps, widthsOf(steps), 100)).toBe("Christoph…");
  // No space is left hanging before the dots.
  expect(snugName(name, steps, widthsOf(steps), 130)).toBe("Christopher…");
});

it("leaves a name alone when it fits, or when it was not measured in full", () => {
  const steps = nameSteps("Maya Chen");
  expect(snugName("Maya Chen", steps, widthsOf(steps), 90)).toBe("Maya Chen");
  expect(snugName("Maya Chen", steps, [10, 20], 30)).toBe("Maya Chen");
  expect(snugName("Maya Chen", steps, widthsOf(steps), 0)).toBe("Maya Chen");
});

it("never cuts an emoji, a flag or an accent in half", () => {
  expect(nameSteps("a👩🏽‍🚀🇳🇱e\u0301")).toEqual(["a", "a👩🏽‍🚀", "a👩🏽‍🚀🇳🇱", "a👩🏽‍🚀🇳🇱e\u0301"]);
});
