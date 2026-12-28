import { readAllRows } from '../../libs/read-all-rows';

const list = (length: number) => Array.from({ length }, (_, id) => ({ id: String(id) }));

it('brings every row of a long list, in order, with pages side by side after the first', async () => {
  const rows = list(83);
  const starts: number[] = [];
  const all = await readAllRows(async (from, to) => {
    starts.push(from);
    return { data: rows.slice(from, to + 1), error: null };
  }, 10);
  expect(all).toEqual(rows);
  expect(starts).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
});

it('keeps a row once when the list moves on while it is read, and says so when a page fails', async () => {
  const pages = [[{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'c' }], [{ id: 'd' }]];
  const rows = await readAllRows(async (from) => ({ data: pages[from / 2] ?? [], error: null }), 2);
  expect(rows.map((row) => row.id)).toEqual(['a', 'b', 'c', 'd']);
  await expect(readAllRows(async (from) => ({ data: from ? null : list(2), error: from ? new Error('no') : null }), 2)).rejects.toThrow('no');
});
