import React from 'react';
// @ts-expect-error no types installed
import { act, create } from 'react-test-renderer';
import { TipSheet } from '../components/TipSheet';
import { sendTvTip, tvTipRoom } from '../services/tvTip.service';
import { requestTip } from '../services/tvRequest.service';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../lib/tv', () => ({ TVFocusGuideView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('../components/Focusable', () => ({
  Focusable: ({ children }: { children: (focused: boolean) => React.ReactNode }) => children(false),
}));
jest.mock('../components/Txt', () => ({ Txt: ({ children }: { children: React.ReactNode }) => children ?? null }));
jest.mock('../services/tvTip.service', () => ({
  tvTipRoom: jest.fn(), sendTvTip: jest.fn(), newTipKey: jest.fn(() => `key-${Math.random()}`),
}));
jest.mock('../services/tvRequest.service', () => ({
  requestTip: jest.fn(), pollRequest: jest.fn(), TvRequestError: class extends Error {},
}));

const room = tvTipRoom as jest.Mock;
const straight = sendTvTip as jest.Mock;
const phone = requestTip as jest.Mock;

async function open() {
  let tree!: ReturnType<typeof create>;
  await act(async () => {
    tree = create(<TipSheet tokenId={7} recipient="0xabc" recipientName="Kai" onClose={jest.fn()} />);
  });
  const text = () => JSON.stringify(tree.toJSON());
  const buttons = () => tree.root.findAll((n: any) => typeof n.type === 'function' && typeof n.props.onPress === 'function');
  const press = async (index: number) => act(async () => { buttons()[index].props.onPress(); });
  const named = async (label: string) =>
    act(async () => { buttons().find((n: any) => n.props.label === label)!.props.onPress(); });
  return { tree, text, press, named };
}

beforeEach(() => {
  jest.clearAllMocks();
  room.mockResolvedValue({ direct: true, left: 5000, balance: 9000 });
  straight.mockResolvedValue({ ok: true, balance: 8500 });
  phone.mockResolvedValue({ requestId: 'r1', status: 'pending' });
});

it('asks once more, then sends with no phone', async () => {
  const sheet = await open();
  await sheet.press(0);
  expect(straight).not.toHaveBeenCalled();
  expect(sheet.text()).toContain('Send 500 tokens to Kai?');
  await sheet.named('Send tip');
  expect(straight).toHaveBeenCalledWith(7, 500, expect.any(String));
  expect(phone).not.toHaveBeenCalled();
  expect(sheet.text()).toContain('Tip sent');
  act(() => sheet.tree.unmount());
});

it('asks the phone for more than is left today', async () => {
  const sheet = await open();
  await sheet.press(3);
  expect(phone).toHaveBeenCalledWith(expect.objectContaining({ amount: 10_000 }));
  expect(straight).not.toHaveBeenCalled();
  act(() => sheet.tree.unmount());
});

it('asks the phone when the switch is off, or was turned off meanwhile', async () => {
  room.mockResolvedValueOnce({ direct: false, left: 0, balance: 0 });
  const off = await open();
  await off.press(0);
  expect(phone).toHaveBeenCalledTimes(1);
  act(() => off.tree.unmount());

  straight.mockResolvedValue({ ok: false, askPhone: true });
  const late = await open();
  await late.press(0);
  await late.named('Send tip');
  expect(phone).toHaveBeenCalledTimes(2);
  act(() => late.tree.unmount());
});

it('tries again with the same key when nobody answered', async () => {
  straight.mockResolvedValueOnce({ ok: false, askPhone: false, unsure: true, message: 'Could not reach Riftn.' });
  const sheet = await open();
  await sheet.press(0);
  await sheet.named('Send tip');
  expect(sheet.text()).toContain('Not sent');
  await sheet.named('Try again');
  expect(straight.mock.calls[1][2]).toBe(straight.mock.calls[0][2]);
  expect(sheet.text()).toContain('Tip sent');
  act(() => sheet.tree.unmount());
});

it('goes back to the amounts after a clear no', async () => {
  straight.mockResolvedValueOnce({ ok: false, askPhone: false, unsure: false, message: 'Not enough tokens.' });
  const sheet = await open();
  await sheet.press(1);
  await sheet.named('Send tip');
  await sheet.named('Try again');
  expect(straight).toHaveBeenCalledTimes(1);
  expect(sheet.text()).toContain('go straight from this TV today');
  act(() => sheet.tree.unmount());
});
