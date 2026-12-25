import { collectPlayers, focusPoint, frame, overview, treeLayout, treeRoster, zoomAt } from "../../libs/useJackpotTree";

const people = Array.from({ length: 2000 }, (_, i) => ({ address: "player" + i }));

it("fits everyone on one tree, including a partial final batch", () => {
  for (const n of [0, 1, 9, 15, 16, 17, 26, 80, 121, 500, 2000, 4001]) {
    const { points, diameter } = treeLayout(n);
    expect(points).toHaveLength(n);
    expect(diameter).toBeGreaterThan(0);
    expect(diameter).toBeLessThan(13);
    const clear = points.every(([x, y], i) => {
      if (x < 10 || x > 90 || y < 18 || y > 75) return false;
      for (let j = i - 1; j >= 0; j--) {
        const [u, v] = points[j];
        if (n > 15 && (y - v) * 1.25 > diameter * 1.32) break;
        if (Math.hypot(x - u, (y - v) * 1.25) < diameter) return false;
      }
      return true;
    });
    expect(clear).toBe(true);
  }
  expect(treeLayout(16).diameter).toBeLessThan(treeLayout(15).diameter);
  expect(treeLayout(2000).diameter).toBeLessThan(treeLayout(100).diameter);
  expect(treeRoster(people).visible).toEqual(people);
});

it("follows a selection across refreshes and gives a new draw priority", () => {
  expect(treeRoster(people, "PLAYER1999").selected).toBe(people[1999]);
  const person = { address: "recent" };
  const pending = treeRoster(people, null, undefined, { person });
  expect(pending.selectedIndex).toBe(2000);
  expect(pending.visible[2000]).toBe(person);
  const updated = treeRoster([{ address: "RECENT" }, ...people], null, undefined, { person });
  expect(updated.selectedIndex).toBe(0);
  expect(updated.visible).toHaveLength(2001);
  const winner = { address: "winner" };
  expect(treeRoster(people, null, winner, { person }).selected).toBe(winner);
  expect(treeRoster(people, null, winner, { person, winner: winner.address }).selected).toBe(person);
  expect(people).toHaveLength(2000);
});

it("loads beyond the first 2000 players and stops on a repeated batch", async () => {
  const offsets: number[] = [];
  const all = await collectPlayers(async offset => {
    offsets.push(offset);
    return { total: 2001, people: offset ? [{ address: "last" }] : people };
  });
  expect(offsets).toEqual([0, 2000]);
  expect(all.people).toHaveLength(2001);
  expect(all.people[2000].address).toBe("last");
  const duplicate = await collectPlayers(async () => ({ total: 9999, people }));
  expect(duplicate.people).toHaveLength(2000);
  expect((await collectPlayers(async () => ({ total: 0, people: [] }))).people).toEqual([]);
});

it("anchors pinches and wheel zoom, constrains panning and resets to fit", () => {
  const view = zoomAt(overview, 2, 5, 0.3, 0.7);
  expect(view).toEqual({ x: -0.3, y: -0.7, zoom: 2 });
  const shifted = zoomAt(view, 1.5, 5, 0.3, 0.7, 0.1, -0.15);
  expect(shifted.x + 0.3 * shifted.zoom).toBeCloseTo(0.4);
  expect(shifted.y + 0.7 * shifted.zoom).toBeCloseTo(0.55);
  expect(zoomAt(view, 99, 5).zoom).toBe(5);
  expect(zoomAt(shifted, 0.01, 5)).toEqual(overview);
  expect(frame(3, -9, 10)).toEqual({ zoom: 3, x: -2, y: 0 });
  expect(focusPoint([25, 50], 4)).toEqual({ zoom: 4, x: -0.5, y: -1.5 });
});
