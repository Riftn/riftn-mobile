jest.mock('react-native-css-interop', () => ({ createInteropElement: jest.requireActual('react').createElement }));
jest.mock("@react-native-community/netinfo", () => ({ fetch: jest.fn(async () => ({ type: "wifi", details: {} })), addEventListener: jest.fn() }));
jest.mock("../../hooks/useDataSaver", () => ({ isLiteMode: () => false }));

import React from 'react';
import { act, create } from 'react-test-renderer';
import { qualitySession, useAutoLight } from '../../libs/useAutoLight';

let mockHot = false;
jest.mock('../../modules/media-bridge', () => ({ isThermallyConstrained: () => mockHot }));

it('ignores duplicate waits and only counts nearby interruptions', () => {
  let time = 0;
  const session = qualitySession(() => time);
  expect(session.stall()).toBe(false);
  time += 500;
  expect(session.stall()).toBe(false);
  time += 31000;
  expect(session.stall()).toBe(false);
  time += 3000;
  expect(session.stall()).toBe(true);
});

it('requires sustained playback and allows only one automatic upgrade', () => {
  const session = qualitySession();
  for (let i = 0; i < 17; i++) expect(session.sample(true)).toBe(false);
  expect(session.sample(false)).toBe(false);
  for (let i = 0; i < 17; i++) expect(session.sample(true)).toBe(false);
  session.stall();
  for (let i = 0; i < 17; i++) expect(session.sample(true)).toBe(false);
  expect(session.sample(true)).toBe(true);
  session.upgraded();
  for (let i = 0; i < 36; i++) expect(session.sample(true)).toBe(false);
});

it('moves a hot phone to the lighter picture and keeps it there until it cools', async () => {
  jest.useFakeTimers();
  mockHot = false;
  let quality: ReturnType<typeof useAutoLight> | undefined;
  const Probe = ({ light }: { light: boolean }) => { quality = useAutoLight('https://x/a-lo/index.m3u8', light, () => true); return null; };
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
