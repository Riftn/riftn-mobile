import { duoChoices } from '../libs/live-duo';
import type { LiveStreamEntity } from '../services/live.service';

const id = (n: number) => String(n).padStart(24, 'a');
const live = (n: number, more: Record<string, unknown> = {}) => ({
  _id: id(n), tokenId: n, status: 'LIVE', isActive: true, playbackId: `play${n}`, address: `0x${n}`, title: `Live ${n}`, ...more,
}) as unknown as LiveStreamEntity;
const ids = (rows: LiveStreamEntity[]) => rows.map((row) => row.tokenId);

describe('duoChoices', () => {
  it('offers the other open lives on air, never this one or your own', () => {
    const rows = [live(1), live(2), live(3, { address: '0xME' }), live(4)];
    expect(ids(duoChoices(rows, () => false, { streamId: id(1), viewer: '0xme' })).sort()).toEqual([2, 4]);
  });

  it('leaves out ended, private, paid and blocked ones', () => {
    const rows = [live(2, { status: 'ENDED', isActive: false }), live(3, { isPrivate: true }), live(4, { isPPV: true }), live(5), live(6)];
    expect(ids(duoChoices(rows, (address) => address === '0x5', { streamId: id(1) }))).toEqual([6]);
  });
});
