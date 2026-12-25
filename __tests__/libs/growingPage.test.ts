import { growingPage, MOST_TILES, pagesHolding, plainPagesIn } from '../../libs/pageLead';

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

  it('goes up to a bigger page for small tiles', () => {
    let next = 0;
    const limits = Array.from({ length: 6 }, (_, page) => {
      const ask = growingPage(page, 20, MOST_TILES);
      expect(ask.page * ask.limit).toBe(next);
      next += ask.limit;
      return ask.limit;
    });
    expect(limits).toEqual([20, 20, 40, 80, 80, 80]);
  });

  it('never asks for more than the server hands out', () => {
    for (let size = 5; size <= 60; size++) {
      for (let page = 0; page < 10; page++) expect(growingPage(page, size).limit).toBeLessThanOrEqual(60);
    }
  });

  it('knows how many pages a list it already has is made of', () => {
    expect([0, 1, 15, 16, 30, 31, 60, 61, 120, 121].map((held) => pagesHolding(held, 15))).toEqual([1, 1, 1, 2, 2, 3, 3, 4, 4, 5]);
    for (const size of [10, 15, 30]) {
      rows(size, 12).forEach(([, to], page) => expect(pagesHolding(to, size)).toBe(page + 1));
    }
  });
});

it('says how many plain pages the growing ones add up to, so another screen can carry on', () => {
  expect([1, 2, 3, 4, 5].map((pages) => plainPagesIn(pages, 20))).toEqual([1, 2, 4, 6, 8]);
  for (let pages = 1; pages < 8; pages += 1) {
    const { page, limit } = growingPage(pages, 20);
    expect(plainPagesIn(pages, 20) * 20).toBe(page * limit);
  }
});
