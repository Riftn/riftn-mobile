import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import ShopLinks from '../../components/Stores/ShopLinks';
import { usePublicShops } from '../../hooks/useStores';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View',
  StyleSheet: { create: (styles: unknown) => styles },
}));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../hooks/useStores', () => ({ usePublicShops: jest.fn() }));
jest.mock('../../libs/cdnImage', () => ({ storageImageSource: (uri: string) => ({ uri }) }));
jest.mock('../../components/page/PageKit', () => ({ KitButton: 'KitButton', useKitColors: () => ({}) }));

it('opens a named shop independently of products and hides unavailable links', () => {
  const shop = { id: 'a', name: 'Blue Door', avatar_url: '/broken.jpg' };
  const data = { pages: [{ shops: [shop] }] };
  const more = jest.fn();
  const onOpen = jest.fn();
  (usePublicShops as jest.Mock).mockReturnValue({ data, hasNextPage: true, fetchNextPage: more });
  let view!: ReactTestRenderer;
  act(() => { view = create(<ShopLinks onOpen={onOpen} />); });
  const link = view.root.findByProps({ accessibilityRole: 'link' });
  expect(link.props.accessibilityLabel).toBe(shop.name);
  act(() => link.props.onPress());
  expect(onOpen).toHaveBeenCalledWith('a');
  act(() => view.root.findByProps({ contentFit: 'cover' }).props.onError());
  expect(link.findByProps({ children: 'BD' })).toBeTruthy();
  act(() => view.root.findByProps({ label: 'explorePage.loadMore' }).props.onPress());
  expect(more).toHaveBeenCalledTimes(1);
  (usePublicShops as jest.Mock).mockReturnValue({ data, isError: true });
  act(() => view.update(<ShopLinks onOpen={onOpen} />));
  expect(view.root.findAllByProps({ accessibilityRole: 'link' })).toHaveLength(0);
  act(() => view.unmount());
});
