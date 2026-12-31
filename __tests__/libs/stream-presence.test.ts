import { acquireStreamViewer } from '../../libs/stream-presence';
import { greetedArrivals } from '../../libs/whale';

it('shares one viewer between a feed preview and the full player', () => {
  const emit = jest.fn();
  const preview = acquireStreamViewer(emit, () => true, 1, 'live');
  const post = acquireStreamViewer(emit, () => true, 1, 'live');
  expect(emit.mock.calls).toEqual([['stream.join', { streamId: 'live' }]]);
  preview();
  expect(emit).toHaveBeenCalledTimes(1);
  post(); post();
  expect(emit.mock.calls[1]).toEqual(['stream.left', { streamId: 'live' }]);
  expect(emit).toHaveBeenCalledTimes(2);
});

it('rejoins after reconnect without letting the old player leave the new connection', () => {
  const emit = jest.fn();
  const old = acquireStreamViewer(emit, () => true, 1, 'live');
  const current = acquireStreamViewer(emit, () => true, 2, 'live');
  old();
  expect(emit.mock.calls.map(call => call[0])).toEqual(['stream.join', 'stream.join']);
  current();
  expect(emit.mock.calls[2][0]).toBe('stream.left');
});

it('does not queue a leave while disconnected', () => {
  const emit = jest.fn();
  const leave = acquireStreamViewer(emit, () => false, 1, 'live');
  leave();
  expect(emit).toHaveBeenCalledTimes(1);
});

it('tells the room when a live playing in the feed is opened, once', () => {
  const emit = jest.fn();
  acquireStreamViewer(emit, () => true, 1, 'live');
  acquireStreamViewer(emit, () => true, 1, 'live', true);
  acquireStreamViewer(emit, () => true, 1, 'live', true);
  expect(emit.mock.calls).toEqual([
    ['stream.join', { streamId: 'live' }],
    ['stream.join', { streamId: 'live', opened: true }],
  ]);
});

it('greets a whale on their newest opening, not on what was recorded before', () => {
  const recorded = { status: 'JOINED', address: '0xA' };
  const opened = { status: 'JOINED', address: '0xa', meta: { arrival: true } };
  const other = { status: 'JOINED', address: '0xB' };
  const greeted = greetedArrivals([recorded, opened, other]);
  expect(greeted.get('0xa')).toBe(opened);
  expect(greeted.size).toBe(1);
});
