import React from 'react';
import { LiveCheers } from '../components/LiveCheers';
import { apiClient } from '../lib/api.client';
import { cheersReader } from '../services/live.service';

const { act, create } = require('react-test-renderer');
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
jest.mock('../components/Avatar', () => ({ Avatar: 'Avatar' }));

const heart = (id: string, taps?: number) => ({ _id: id, status: 'REACTION', meta: { taps } });
const tip = (id: string, meta: object = {}) => ({
  _id: id, status: 'TIP',
  meta: { amount: 1500, paidAmount: 1500, tokenAddress: 'app-dhb', paymentStatus: 'confirmed', ...meta },
  account: { username: 'mira', displayName: 'Mira' },
});

describe('what is new in a live', () => {
  it('replays nothing from before, then counts every tap once', () => {
    const read = cheersReader();
    expect(read([heart('a', 5), tip('b')])).toEqual({ hearts: 0, tips: [] });
    expect(read([heart('d', 3), heart('c'), heart('a', 5)]).hearts).toBe(4);
    expect(read([heart('d', 3), heart('c')]).hearts).toBe(0);
  });
  it('shows a tip once it is paid, oldest first, with Tokens only for Tokens', () => {
    const read = cheersReader();
    read([tip('a', { paymentStatus: 'pending' })]);
    const { tips } = read([tip('b', { tokenAddress: '0xusdc', paidAmount: 5 }), tip('a')]);
    expect(tips.map((x) => [x.id, x.name, x.tokens])).toEqual([['a', 'Mira', 1500], ['b', 'Mira', null]]);
  });
});

it('lets hearts fly and names the person who tipped', async () => {
  jest.useFakeTimers();
  let rows: object[] = [];
  jest.spyOn(apiClient, 'get').mockImplementation(async () => rows as never);
  let tree: any;
  await act(async () => { tree = create(<LiveCheers streamId="s" hearts raised={false} />); });
  rows = [tip('t'), heart('h', 2)];
  await act(async () => { jest.advanceTimersByTime(3000); });
  await act(async () => { jest.advanceTimersByTime(1500); });
  expect(JSON.stringify(tree.toJSON())).toContain('sent 1,500 Tokens');
  expect(tree.root.findAll((n: any) => n.type === 'Icon' && n.props.name === 'heart')).toHaveLength(2);
  await act(async () => { jest.advanceTimersByTime(7000); });
  expect(JSON.stringify(tree.toJSON())).not.toContain('Mira');
  act(() => tree.unmount());
  jest.useRealTimers();
});
