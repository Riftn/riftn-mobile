import { branches, treePage } from "../../libs/useJackpotTree";

const people = Array.from({ length: 2000 }, (_, i) => ({ address: "player" + i }));

it("covers the full returned list once without shrinking or overlapping ornaments", () => {
  const { count } = treePage(people);
  const pages = Array.from({ length: count }, (_, page) => treePage(people, null, undefined, { page }));
  expect(pages.flatMap(p => p.visible)).toEqual(people);
  for (const [i, [x, y]] of branches.entries()) {
    expect(Math.abs(x - 50)).toBeLessThan(43);
    expect(y).toBeGreaterThan(16);
    expect(y).toBeLessThan(80);
    for (const [a, b] of branches.slice(i + 1)) {
      expect(Math.hypot(x - a, (y - b) * 1.25)).toBeGreaterThan(13);
    }
  }
});

it("finds my portrait across pages and follows a selection after a refresh", () => {
  expect(treePage(people, "PLAYER1999").selected).toBe(people[1999]);
  const choice = { page: 0, person: people[14] };
  const updated = treePage([{ address: "new" }, ...people], null, undefined, choice);
  expect(updated.page).toBe(1);
  expect(updated.visible[0]).toBe(updated.selected);
  expect(updated.selected).toBe(people[14]);
});

it("shows a recent or searched player before the full list catches up", () => {
  const person = { address: "recent" };
  const choice = { page: 0, person };
  const page = treePage(people.slice(0, 15), null, undefined, choice);
  expect(page.count).toBe(2);
  expect(page.visible).toEqual([person]);
  const updated = treePage([person, ...people], null, undefined, choice);
  expect(updated.selected).toBe(person);
  expect(updated.count).toBe(Math.ceil(2001 / branches.length));
});

it("lets the server result take priority over a pre-draw selection", () => {
  expect(treePage([]).visible).toEqual([]);
  const winner = { address: "winner" };
  const page = treePage(people, null, winner, { page: 0, person: people[0] });
  expect(page.selected).toBe(winner);
  expect(page.visible).toContain(winner);
  expect(people).toHaveLength(2000);
  expect(treePage(people, null, winner, { page: 0, winner: winner.address }).page).toBe(0);
});
