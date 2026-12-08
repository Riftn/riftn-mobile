import React from 'react';
import renderer, { act } from 'react-test-renderer';
const mockStatus = jest.fn();
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ View: 'View', Text: 'Text' }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, opts: any) => String(opts.defaultValue).replace(/\{\{(\w+)\}\}/g, (_m: string, k: string) => String(opts[k])),
  }),
}));
jest.mock('../../services/livepeer.service', () => ({ getIngestStatus: (id: string) => mockStatus(id) }));
import SlowKeyframeNotice from '../../components/LiveProducer/SlowKeyframeNotice';

const textOf = (tree: renderer.ReactTestRenderer) =>
  tree.root.findAllByType('Text' as any).map((n) => n.props.children).join(' ');

beforeEach(() => mockStatus.mockReset());

it('tells an OBS streamer the wait and the fix when keyframes are far apart', async () => {
  mockStatus.mockResolvedValue({ isActive: true, keyframeSec: 24.97 });
  let tree!: renderer.ReactTestRenderer;
  await act(async () => { tree = renderer.create(<SlowKeyframeNotice streamId="s1" />); });
  expect(mockStatus).toHaveBeenCalledWith('s1');
  expect(textOf(tree)).toContain('about 25 s');
  expect(textOf(tree)).toContain('Keyframe Interval 2');
  act(() => tree.unmount());
});

it('stays hidden at 2 s, off air, or when the status cannot be read', async () => {
  for (const status of [{ isActive: true, keyframeSec: 2 }, { isActive: false, keyframeSec: 8 }]) {
    mockStatus.mockResolvedValue(status);
    let tree!: renderer.ReactTestRenderer;
    await act(async () => { tree = renderer.create(<SlowKeyframeNotice streamId="s1" />); });
    expect(tree.toJSON()).toBeNull();
    act(() => tree.unmount());
  }
  mockStatus.mockRejectedValue(new Error('offline'));
  let tree!: renderer.ReactTestRenderer;
  await act(async () => { tree = renderer.create(<SlowKeyframeNotice streamId="s1" />); });
  expect(tree.toJSON()).toBeNull();
  act(() => tree.unmount());
});
