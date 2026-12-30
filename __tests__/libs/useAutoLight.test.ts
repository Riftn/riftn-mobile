jest.mock('react-native-css-interop', () => ({ createInteropElement: jest.requireActual('react').createElement }));
jest.mock("@react-native-community/netinfo", () => ({ fetch: jest.fn(async () => ({ type: "wifi", details: {} })), addEventListener: jest.fn() }));
jest.mock("../../hooks/useDataSaver", () => ({ isLiteMode: () => false }));

import React from 'react';
import NetInfo from '@react-native-community/netinfo';
import { act, create } from 'react-test-renderer';
import { qualitySession, useAutoLight, useLightRetry } from '../../libs/useAutoLight';

let mockHot = false;
let mockFits = true;
jest.mock('../../libs/liveLineTest', () => ({ carriesFullPicture: async () => mockFits }));
jest.mock('../../modules/media-bridge', () => ({ isThermallyConstrained: () => mockHot }));

it('requests light on slow Wi-Fi only in Auto and returns to source after stable recovery', async () => {
  jest.useFakeTimers();
  const fetchState = NetInfo.fetch as jest.Mock;
  const wifi = (rxLinkSpeed: number) => ({ type: 'wifi', isConnected: true, details: { rxLinkSpeed } });
  fetchState.mockResolvedValueOnce(wifi(2)).mockResolvedValueOnce(wifi(40)).mockResolvedValueOnce(wifi(40));
  let quality!: ReturnType<typeof useAutoLight>;
  // The viewer passes no automatic candidate for either manual choice.
  const Probe = ({ url, light }: { url: string | null; light: boolean }) => {
    quality = useAutoLight(url, light, () => true, () => false);
    return null;
  };
  const url = 'https://live.example/a-lo/index.m3u8';
  let tree!: ReturnType<typeof create>;
  try {
    await act(async () => { tree = create(React.createElement(Probe, { url: null, light: false })); });
    expect(quality.wanted).toBe(false);
    await act(async () => { tree.update(React.createElement(Probe, { url, light: false })); });
    expect(quality.wanted).toBe(true);
    await act(async () => { tree.update(React.createElement(Probe, { url, light: true })); });
    await act(async () => { await jest.advanceTimersByTimeAsync(85_000); });
    expect(quality.wanted).toBe(true);
    // Too slow for the full picture: it stays on the light one.
    mockFits = false;
    await act(async () => { await jest.advanceTimersByTimeAsync(5_000); });
    expect(quality.wanted).toBe(true);
    mockFits = true;
    await act(async () => { await jest.advanceTimersByTimeAsync(90_000); });
    expect(quality.wanted).toBe(false);
  } finally {
    act(() => tree?.unmount());
    jest.useRealTimers();
  }
});

it('ignores duplicate waits and only counts nearby interruptions', () => {
  let time = 0;
  const session = qualitySession(() => time);
  expect(session.stall()).toBe(false);
  time += 500;
  expect(session.stall()).toBe(false);
  time += 4 * 60_000;
  expect(session.stall()).toBe(false);
  time += 2 * 60_000;
  expect(session.stall()).toBe(true);
});

it('requires sustained playback and allows only one automatic upgrade', () => {
  let time = 0;
  const session = qualitySession(() => time);
  for (let i = 0; i < 17; i++) expect(session.sample(true)).toBe(false);
  expect(session.sample(false)).toBe(false);
  for (let i = 0; i < 17; i++) expect(session.sample(true)).toBe(false);
  session.stall();
  for (let i = 0; i < 17; i++) expect(session.sample(true)).toBe(false);
  expect(session.sample(true)).toBe(true);
  session.upgraded();
  for (let i = 0; i < 36; i++) expect(session.sample(true)).toBe(false);
  time += 3000;
  expect(session.stall()).toBe(false);
  // One stop on the full picture is enough to go back.
  time += 4 * 60_000;
  expect(session.stall()).toBe(true);
});

it('stops looking after the line was too slow twice', () => {
  const session = qualitySession();
  session.tooSlow();
  for (let i = 0; i < 17; i++) session.sample(true);
  expect(session.sample(true)).toBe(true);
  session.tooSlow();
  for (let i = 0; i < 36; i++) expect(session.sample(true)).toBe(false);
});

it('moves a hot phone to the lighter picture and keeps it there until it cools', async () => {
  jest.useFakeTimers();
  mockHot = false;
  let quality: ReturnType<typeof useAutoLight> | undefined;
  const Probe = ({ light }: { light: boolean }) => { quality = useAutoLight('https://x/a-lo/index.m3u8', light, () => true, () => false); return null; };
  let tree!: ReturnType<typeof create>;
  await act(async () => { tree = create(React.createElement(Probe, { light: false })); });
  expect(quality!.wanted).toBe(false);
  mockHot = true;
  await act(async () => { jest.advanceTimersByTime(15_000); });
  expect(quality!.wanted).toBe(true);
  await act(async () => { tree.update(React.createElement(Probe, { light: true })); });
  await act(async () => { await jest.advanceTimersByTimeAsync(95_000); });
  expect(quality!.wanted).toBe(true);
  mockHot = false;
  await act(async () => { await jest.advanceTimersByTimeAsync(95_000); });
  expect(quality!.wanted).toBe(false);
  act(() => tree.unmount());
  jest.useRealTimers();
});

it('asks for the lighter picture when a live will not start, and right away on the next one', async () => {
  jest.useFakeTimers();
  mockHot = false;
  let quality: ReturnType<typeof useAutoLight> | undefined;
  let picture = false;
  const Probe = ({ id }: { id: string }) => {
    quality = useAutoLight(`https://x/${id}-lo/index.m3u8`, false, () => picture, () => !picture);
    return null;
  };
  let tree!: ReturnType<typeof create>;
  await act(async () => { tree = create(React.createElement(Probe, { id: 'b' })); });
  await act(async () => { jest.advanceTimersByTime(3_000); });
  picture = true;
  await act(async () => { jest.advanceTimersByTime(20_000); });
  expect(quality!.wanted).toBe(false);
  picture = false;
  await act(async () => { tree.update(React.createElement(Probe, { id: 'c' })); });
  await act(async () => { jest.advanceTimersByTime(4_000); });
  expect(quality!.wanted).toBe(true);
  await act(async () => { tree.update(React.createElement(Probe, { id: 'd' })); });
  expect(quality!.wanted).toBe(true);
  act(() => tree.unmount());
  jest.useRealTimers();
});

it('tries a broken light copy again, a little later each time', async () => {
  jest.useFakeTimers();
  let retry!: ReturnType<typeof useLightRetry>;
  const Probe = () => { retry = useLightRetry('https://live.example/b-lo/index.m3u8'); return null; };
  let tree!: ReturnType<typeof create>;
  try {
    await act(async () => { tree = create(React.createElement(Probe)); });
    await act(async () => { retry.failed(); });
    expect(retry.blocked()).toBe(true);
    await act(async () => { jest.advanceTimersByTime(8_000); });
    expect([retry.blocked(), retry.attempt]).toEqual([false, 1]);
    await act(async () => { retry.failed(); });
    await act(async () => { jest.advanceTimersByTime(8_000); });
    expect(retry.blocked()).toBe(true);
    await act(async () => { jest.advanceTimersByTime(7_000); });
    expect(retry.attempt).toBe(2);
    act(() => tree.unmount());
  } finally {
    jest.useRealTimers();
  }
});
