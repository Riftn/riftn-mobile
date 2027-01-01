import React from 'react';
import { act, create } from 'react-test-renderer';
import LiveLoadingPoster from '../../components/LiveViewer/LiveLoadingPoster';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {}, absoluteFillObject: {} },
  View: 'View',
  useWindowDimensions: () => ({ width: 390, height: 844 }),
}));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('../../hooks/usePlaybackWait', () => ({ usePlaybackWait: () => false }));
jest.mock('../../components/LiveViewer/LiveBufferRing', () => 'LiveBufferRing');
jest.mock('../../components/Home/TappedPicture', () => 'TappedPicture');

const card = { picture: 'cover.webp', aspect: 16 / 9, width: 320, height: 180 } as any;

it('says it is on screen as soon as the picture of the tapped card is', () => {
  const onShown = jest.fn();
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<LiveLoadingPoster uri="cover.webp" card={card} still fit="contain" onShown={onShown} />); });
  expect(onShown).not.toHaveBeenCalled();
  act(() => { tree.root.findByType('TappedPicture' as any).props.onShown(); });
  expect(onShown).toHaveBeenCalledTimes(1);
  act(() => { tree.unmount(); });
});

it('waits for the cover itself when the card showed another picture', () => {
  const onShown = jest.fn();
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<LiveLoadingPoster uri="newer.webp" card={card} still fit="contain" onShown={onShown} />); });
  expect(tree.root.findAllByType('TappedPicture' as any)).toHaveLength(0);
  act(() => { tree.root.findByType('Image' as any).props.onDisplay(); });
  expect(onShown).toHaveBeenCalledTimes(1);
  act(() => { tree.unmount(); });
});
