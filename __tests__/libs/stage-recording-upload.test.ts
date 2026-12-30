// A stage recording leaves the phone a day after it was stored and linked to
// its stage, and at no other time.

const mockFiles: Record<string, number> = {};
const mockUploads: { url: string; path: string; headers: Record<string, string> }[] = [];
let mockUploadStatus = 200;
let mockLinkedRows: { id: string }[] = [];
let mockStage: Record<string, unknown> | null = null;

jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///docs/',
  cacheDirectory: 'file:///cache/',
  FileSystemUploadType: { BINARY_CONTENT: 0 },
  makeDirectoryAsync: jest.fn(async () => {}),
  getInfoAsync: jest.fn(async (path: string) => (
    path in mockFiles ? { exists: true, size: mockFiles[path] } : { exists: false }
  )),
  readDirectoryAsync: jest.fn(async (dir: string) => (
    Object.keys(mockFiles).filter((path) => path.startsWith(dir)).map((path) => path.slice(dir.length))
  )),
  moveAsync: jest.fn(async ({ from, to }: { from: string; to: string }) => {
    mockFiles[to] = mockFiles[from];
    delete mockFiles[from];
  }),
  deleteAsync: jest.fn(async (path: string) => { delete mockFiles[path]; }),
  uploadAsync: jest.fn(async (url: string, path: string, options: { headers: Record<string, string> }) => {
    mockUploads.push({ url, path, headers: options.headers });
    return { status: mockUploadStatus, body: '' };
  }),
}));
jest.mock('../../config/env', () => ({ __esModule: true, default: { SUPABASE_URL: 'https://sb.test', SUPABASE_PUBLISHABLE_KEY: 'key' } }));
jest.mock('../../libs/logger', () => ({ createLogger: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }) }));
jest.mock('../../libs/storage-upload', () => ({ storageWalletHeaders: async () => ({}) }));
jest.mock('../../services/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mockStage, error: null }) }) }),
      update: () => ({ eq: () => ({ select: async () => ({ data: mockLinkedRows, error: null }) }) }),
    }),
    storage: { from: () => ({ list: async () => ({ data: [], error: null }) }) },
    functions: { invoke: jest.fn(async () => ({ data: null, error: null })) },
  },
}));

import { clearSentRecordings, resendStageRecordings, sendStageRecording } from '../../libs/stage-recording-upload';

const HOST = '0xAbc';
const ID = '615d0a70-5578-4a7a-804b-30a77c6daf15';
const HOUR = 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
const file = (at: number, dir = 'file:///docs/stage-recordings/') => `${dir}stage_${ID}_${at}.aac`;
const openApp = async () => {
  await clearSentRecordings();
  await resendStageRecordings(HOST, () => false);
};

let clock: jest.SpyInstance;
beforeEach(() => {
  for (const path of Object.keys(mockFiles)) delete mockFiles[path];
  mockUploads.length = 0;
  mockUploadStatus = 200;
  mockLinkedRows = [{ id: ID }];
  mockStage = { id: ID, status: 'ended', recording_url: null, host_wallet_address: HOST };
  clock = jest.spyOn(Date, 'now').mockReturnValue(NOW);
});
afterEach(() => clock.mockRestore());

it('uploads under a type the recordings bucket accepts', async () => {
  mockFiles[file(NOW)] = 5000;
  expect(await sendStageRecording(file(NOW), ID, HOST)).toBe(true);
  expect(mockUploads).toHaveLength(1);
  expect(mockUploads[0].url).toBe(`https://sb.test/storage/v1/object/stage-recordings/${ID}/recording.aac`);
  expect(mockUploads[0].headers['Content-Type']).toBe('audio/mp4');
});

it('keeps the file when the upload is refused', async () => {
  mockFiles[file(NOW)] = 5000;
  mockUploadStatus = 415;
  expect(await sendStageRecording(file(NOW), ID, HOST)).toBe(false);
  expect(mockFiles).toEqual({ [file(NOW)]: 5000 });
});

it('keeps the file when the stage was not pointed at it, and tries again', async () => {
  mockFiles[file(NOW)] = 5000;
  mockLinkedRows = [];
  expect(await sendStageRecording(file(NOW), ID, HOST)).toBe(false);
  expect(mockFiles).toEqual({ [file(NOW)]: 5000 });
  await openApp();
  expect(mockUploads).toHaveLength(2);
});

it('keeps every sent part for a day, and uploads each once', async () => {
  mockFiles[file(NOW - HOUR, 'file:///cache/')] = 3000;
  mockFiles[file(NOW)] = 5000;
  expect(await sendStageRecording(file(NOW), ID, HOST)).toBe(true);
  expect(mockUploads.map(({ url }) => url.split('/').pop())).toEqual(['recording.part1.aac', 'recording.aac']);

  clock.mockReturnValue(NOW + 23 * HOUR);
  await openApp();
  expect(Object.values(mockFiles).sort()).toEqual([3000, 5000]);
  expect(mockUploads).toHaveLength(2);

  clock.mockReturnValue(NOW + 25 * HOUR);
  await openApp();
  expect(mockFiles).toEqual({});
  expect(mockUploads).toHaveLength(2);
});

it('never deletes an unsent recording for being old', async () => {
  const old = file(NOW - 90 * 24 * HOUR);
  mockFiles[old] = 5000;
  mockUploadStatus = 500;
  await openApp();
  expect(mockFiles).toEqual({ [old]: 5000 });
  // Another account's recording waits for them just the same.
  mockStage = { ...mockStage, host_wallet_address: '0xother' };
  await openApp();
  expect(mockFiles).toEqual({ [old]: 5000 });
});

it('sends what an earlier version left in the cache', async () => {
  mockFiles[file(NOW - HOUR, 'file:///cache/')] = 5000;
  await openApp();
  expect(mockUploads).toHaveLength(1);
});

it('keeps the recording of a deleted stage for a day', async () => {
  mockFiles[file(NOW - HOUR)] = 5000;
  mockStage = null;
  await openApp();
  clock.mockReturnValue(NOW + 23 * HOUR);
  await openApp();
  expect(Object.values(mockFiles)).toEqual([5000]);
  clock.mockReturnValue(NOW + 25 * HOUR);
  await openApp();
  expect(mockFiles).toEqual({});
  expect(mockUploads).toHaveLength(0);
});
