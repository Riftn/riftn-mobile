import { tipKeyColumns, tipKeysAcross } from "../../libs/tipKeyColumns";

const rows = (columns: number[][]) => [columns.map((c) => c[0]), columns.filter((c) => c.length > 1).map((c) => c[1])];

describe("tipKeyColumns", () => {
  const nine = [0, 1, 2, 3, 4, 5, 6, 7, 8];

  it("reads left to right, a screenful at a time", () => {
    expect(rows(tipKeyColumns(nine, 3))).toEqual([
      [0, 1, 2, 6, 7],
      [3, 4, 5, 8],
    ]);
  });

  it("fills both rows when every option fits on one screen", () => {
    expect(rows(tipKeyColumns(nine, 5))).toEqual([
      [0, 1, 2, 3, 4],
      [5, 6, 7, 8],
    ]);
  });

  it("keeps every option once and never makes a column of more than two", () => {
    for (let across = 1; across <= 6; across++) {
      const columns = tipKeyColumns(nine, across);
      expect(columns.every((c) => c.length >= 1 && c.length <= 2)).toBe(true);
      expect(columns.flat().sort((a, b) => a - b)).toEqual(nine);
    }
  });

  it("has nothing to place when there are no options", () => {
    expect(tipKeyColumns([], 3)).toEqual([]);
  });
});

describe("tipKeysAcross", () => {
  it("counts the columns a phone shows, a half-showing one included", () => {
    expect(tipKeysAcross(390, 112, 8, 20)).toBe(3);
    expect(tipKeysAcross(360, 112, 8, 20)).toBe(3);
    expect(tipKeysAcross(412, 112, 8, 20)).toBe(3);
    expect(tipKeysAcross(430, 112, 8, 20)).toBe(3);
    expect(tipKeysAcross(768, 112, 8, 20)).toBe(6);
  });

  it("assumes three before the row has been measured", () => {
    expect(tipKeysAcross(0, 112, 8, 20)).toBe(3);
  });
});
