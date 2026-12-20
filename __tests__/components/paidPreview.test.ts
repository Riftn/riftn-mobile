import { createElement } from 'react';
import renderer, { act } from 'react-test-renderer';
import FeedGatePreview from '../../components/Home/FeedGatePreview';

jest.mock('react-native-css-interop', () => ({ createInteropElement: jest.requireActual('react').createElement }));
jest.mock('dehub-jsx/jsx-runtime', () => require('react/jsx-runtime'));
jest.mock('react-native', () => ({ View: 'View', Text: 'Text' }));
jest.mock('../../libs/cdnImage', () => ({ isImageTransformUrl: () => true }));
jest.mock('../../components/common/SmartImage', () => 'Original');
jest.mock('../../components/common/BlurSafeImage', () => 'Poster');

it('keeps the small poster obscured and drops the previous image when recycled', () => {
  const poster = (id: string) => createElement(FeedGatePreview, {
    uri: `https://example.test/cdn-cgi/image/width=32/${id}`, priority: 'normal',
  });
  let tree!: renderer.ReactTestRenderer;
  act(() => { tree = renderer.create(poster('first')); });
  const image = () => tree.root.find(node => node.props.blurRadius === 20);
  expect(image().props.recyclingKey).toContain('first');
  act(() => tree.update(poster('next')));
  expect(image().props.recyclingKey).toContain('next');
  act(() => image().props.onError());
  expect(tree.root.findAll(node => node.props.source)).toHaveLength(0);
  act(() => tree.unmount());
});
