import { growingPage } from '../../libs/pageLead';

/** Which rows of the whole list each of the first pages brings. */
const rows = (size: number, pages: number) => Array.from({ length: pages }, (_, page) => {
  const ask = growingPage(page, size);
  return [ask.page * ask.limit, (ask.page + 1) * ask.limit];
});

describe('growingPage', () => {
  it('opens small, then asks for more at a time', () => {
    expect(rows(10, 6)).toEqual([[0, 10], [10, 20], [20, 40], [40, 80], [80, 120], [120, 160]]);
    expect(rows(20, 5)).toEqual([[0, 20], [20, 40], [40, 80], [80, 120], [120, 160]]);
    expect(rows(30, 4)).toEqual([[0, 30], [30, 60], [60, 120], [120, 180]]);
  });

  it.each([10, 12, 15, 20, 24, 30, 50])('leaves no row out and repeats none, from a first page of %i', (size) => {
    let next = 0;
    for (const [from, to] of rows(size, 40)) {
      expect(from).toBe(next);
      next = to;
    }
  });

  it('never asks for more than the server hands out', () => {
    for (let size = 5; size <= 60; size++) {
      for (let page = 0; page < 10; page++) expect(growingPage(page, size).limit).toBeLessThanOrEqual(60);
    }
  });
});
