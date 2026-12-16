jest.mock("@react-native-community/netinfo", () => ({ fetch: jest.fn(async () => ({ type: "wifi", details: {} })), addEventListener: jest.fn() }));
jest.mock("../../hooks/useDataSaver", () => ({ isLiteMode: () => false }));

import { qualitySession } from '../../libs/useAutoLight';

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
