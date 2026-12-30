const mockFiles = new Map<string, string>();
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache/' },
  File: class {
    uri: string;
    constructor(dir: string, name: string) { this.uri = dir + name; }
    get exists() { return mockFiles.has(this.uri); }
    get size() { return mockFiles.get(this.uri)?.length ?? 0; }
  },
}));
jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/', EncodingType: { Base64: 'base64' },
  writeAsStringAsync: async (to: string, text: string) => { mockFiles.set(to, text); },
  moveAsync: async ({ from, to }: { from: string; to: string }) => { mockFiles.set(to, mockFiles.get(from)!); mockFiles.delete(from); },
}));

const fresh = () => { jest.resetModules(); return require('../../libs/keptFrost') as typeof import('../../libs/keptFrost'); };

it('has the last picture of a scene after a restart, one per theme and screen', async () => {
  const first = fresh();
  expect(first.readKeptFrost('osaka', 390, 844)).toBeNull();
  await first.keepFrost('osaka', 390, 844, 'data:image/png;base64,AAAA');
  expect([...mockFiles]).toEqual([['file:///cache/backdrop-osaka-390x844.png', 'AAAA']]);
  // The same run takes the one it has in hand: the file's address would show an older copy.
  expect(first.readKeptFrost('osaka', 390, 844)).toBe('data:image/png;base64,AAAA');

  const next = fresh();
  expect(next.readKeptFrost('osaka', 390.2, 844)).toBe('file:///cache/backdrop-osaka-390x844.png');
  expect(next.readKeptFrost('osaka', 844, 390)).toBeNull();
  expect(next.readKeptFrost('jungle', 390, 844)).toBeNull();
  expect(next.readKeptFrost('osaka', 0, 0)).toBeNull();
});
