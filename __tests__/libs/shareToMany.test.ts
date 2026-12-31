import { PaidChatError, shareToMany } from '../../libs/share-to-many';

const to = (...names: string[]) => names.map((n) => ({ key: n, to: n }));

it('sends every part to every chat, in order', async () => {
  const got: Record<string, string[]> = {};
  const out = await shareToMany(to('a', 'b', 'c', 'd', 'e'), ['words', 'photo'], new Map(), async (chat, part) => {
    (got[chat] ??= []).push(part);
  });
  expect([...out.values()]).toEqual(Array(5).fill('sent'));
  expect(Object.values(got)).toEqual(Array(5).fill(['words', 'photo']));
});

it('one failure leaves the others alone, and trying again sends only what is missing', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const done = new Map<string, number>();
  let broken = true;
  const send = jest.fn(async (chat: string, part: string) => {
    if (broken && chat === 'b' && part === 'two') throw new Error('offline');
  });
  const first = await shareToMany(to('a', 'b'), ['one', 'two'], done, send);
  expect(Object.fromEntries(first)).toEqual({ a: 'sent', b: 'failed' });
  broken = false;
  send.mockClear();
  const again = await shareToMany(to('b'), ['one', 'two'], done, send);
  expect(again.get('b')).toBe('sent');
  expect(send.mock.calls.map(([chat, part]) => [chat, part])).toEqual([['b', 'two']]);
});

it('says which chats cost tokens instead of calling them failed', async () => {
  const out = await shareToMany(to('a', 'b'), ['x'], new Map(), async (chat) => {
    if (chat === 'a') throw new PaidChatError();
  });
  expect(Object.fromEntries(out)).toEqual({ a: 'paid', b: 'sent' });
});
