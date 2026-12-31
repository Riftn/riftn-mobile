import { QueryClient } from '@tanstack/react-query';
import { showRsvp } from '../../libs/rsvp-cache';

const answers = ['my-rsvps', 'viewer'];
const key = ['events', 'next'];
const guests = ['event-rsvps', 'one'];
const remove = { eventId: 'one', wallet: 'Viewer', status: 'remove' } as const;

it('keeps a clamped zero and newer answers when removal fails', async () => {
  const client = new QueryClient();
  const list = ['community-events', 'group'];
  const row = { id: 'one', going_count: 0, interested_count: 0 };
  client.setQueryData(answers, { one: 'going' });
  client.setQueryData(key, [row]);
  client.setQueryData(list, [{ ...row, going_count: 8 }]);
  const undo = await showRsvp(client, remove);
  expect(client.getQueryData(list)).toEqual([{ ...row, going_count: 7 }]);
  client.setQueryData(answers, { one: 'interested' });
  client.setQueryData(list, [{ ...row, going_count: 12 }]);
  undo();
  expect(client.getQueryData(answers)).toEqual({ one: 'interested' });
  expect(client.getQueryData(key)).toEqual([row]);
  expect(client.getQueryData(list)).toEqual([{ ...row, going_count: 12 }]);
  client.clear();
});

it('does not repopulate another session after a late failure', async () => {
  const client = new QueryClient();
  client.setQueryData(answers, { one: 'going' });
  client.setQueryData(guests, [{ wallet_address: 'viewer', status: 'going' }]);
  const undo = await showRsvp(client, remove);
  client.clear();
  client.setQueryData(answers, {});
  client.setQueryData(guests, []);
  undo();
  expect(client.getQueryData(answers)).toEqual({});
  expect(client.getQueryData(guests)).toEqual([]);
  client.clear();
});
