import { connectArcadePads, decodePads } from '../lib/arcadePads';
import { xboxBridge } from '../lib/xbox';

jest.mock('../lib/xbox', () => ({ xboxBridge: jest.fn() }));

const frame = { riftnTv: 'ready', controllers: 1 };
const origin = 'https://riftn.com';
const postMessage = jest.fn();
const addEventListener = jest.fn();
const removeEventListener = jest.fn();
const send = jest.fn();
const bridge = { postMessage, addEventListener, removeEventListener };
beforeEach(() => {
  jest.clearAllMocks();
  (xboxBridge as jest.Mock).mockReturnValue(bridge);
});

it('carries simultaneous buttons, sticks, triggers and multiple controllers', () => {
  const list = [[129, -0.5, 0.1, 0.8, -1, 0.25, 1], [6, 0, 0, -0.5, 0, 0, 0]];
  expect(decodePads('controllers:' + JSON.stringify(list))).toEqual(list);
  expect(decodePads('controllers:[]')).toEqual([]);
});

it('rejects malformed controller data without forwarding extra fields', () => {
  for (const data of [
    null, 'pad:up', 'controllers:on', 'controllers:{}', 'controllers:[1]', 'controllers:[[]]',
    'controllers:[[65536,0,0,0,0,0,0]]', 'controllers:[[1,0,0,0,-1.2,0,0]]',
    'controllers:[[0,0,0,0,0,0,-1]]', 'controllers:[[0,0,0,0,0,0,"0"]]',
    'controllers:' + JSON.stringify(Array(5).fill([0, 0, 0, 0, 0, 0, 0])),
    'controllers:' + ' '.repeat(512) + '[]',
  ]) expect(decodePads(data)).toBeNull();
});

it('keeps older games, other sites and other TVs on remote input', () => {
  expect(connectArcadePads(origin, { riftnTv: 'ready' }, send)).toBeUndefined();
  expect(connectArcadePads('https://other.example', frame, send)).toBeUndefined();
  (xboxBridge as jest.Mock).mockReturnValueOnce(undefined);
  expect(connectArcadePads(origin, frame, send)).toBeUndefined();
  expect(postMessage).not.toHaveBeenCalled();
});

it('releases controls on hide and returns to menu input on exit', () => {
  const stop = connectArcadePads(origin, frame, send);
  const read = addEventListener.mock.calls[0][1];
  const sample = 'controllers:[[5,0,1,0,0,0,0]]';
  for (const data of [sample, 'hide', sample, 'show', sample, 'pad:down']) read({ data });
  expect(send.mock.calls).toEqual([[[[5, 0, 1, 0, 0, 0, 0]]], [[]], [[[5, 0, 1, 0, 0, 0, 0]]]]);
  stop?.();
  expect(removeEventListener).toHaveBeenCalledWith('message', read);
  expect(postMessage.mock.calls).toEqual([['controllers:on'], ['controllers:off']]);
});
