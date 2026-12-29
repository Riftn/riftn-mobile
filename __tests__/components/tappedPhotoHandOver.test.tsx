import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('react-native-css-interop/jsx-runtime', () => require('react/jsx-runtime'));
jest.mock('dehub-jsx/jsx-runtime', () => require('react/jsx-runtime'));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator', Pressable: 'Pressable', Text: 'Text', View: 'View',
  Platform: { OS: 'android' }, useWindowDimensions: () => ({ width: 390, height: 844 }), Dimensions: { get: () => ({ width: 390, height: 844 }), addEventListener: () => ({ remove() {} }) },
}));
jest.mock('expo-image', () => ({ Image: {} }));
jest.mock('../../libs/perfTrace', () => ({ usePerfProbe: () => {} }));
jest.mock('../../libs/cdnImage', () => ({ cdnImageSource: (uri: string) => uri.replace(/\.w\d+\.webp$/, '') }));
jest.mock('../../components/common/SmartImage', () => ({ __esModule: true, default: 'SmartImage' }));
jest.mock('../../components/Home/AltTextBadge', () => ({ __esModule: true, default: () => null }));
jest.mock('../../components/Home/feedBleed', () => ({ useFeedBleed: () => null }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ isMinimal: false }) }));
jest.mock('../../hooks/useSettledAutoplay', () => ({ useSettledAutoplay: () => false }));
jest.mock('../../hooks/useFeedFrameAspect', () => ({ useFeedFrameAspect: (_k: string, ratio: number) => ratio }));
jest.mock('../../hooks/useImageAspect', () => ({
  rememberImageAspect: () => {}, useImageAspect: () => ({ ratio: 1, measured: 1, onLoad: () => {} }),
}));

import ContainedFeedImage from '../../components/Home/ContainedFeedImage';
import { PhotoShownContext, rememberPhoto } from '../../libs/photos-on-hand';

it('a card tells the page that opened it once the tapped photo is on screen', () => {
  rememberPhoto('https://cdn/a.jpg.w400.webp');
  const shown = jest.fn();
  let tree!: TestRenderer.ReactTestRenderer;
  act(() => {
    tree = TestRenderer.create(
      <PhotoShownContext.Provider value={shown}><ContainedFeedImage uri="https://cdn/a.jpg" fallbackWidth={360} /></PhotoShownContext.Provider>,
    );
  });
  const [copy, full] = tree.root.findAllByType('SmartImage' as never);
  expect(copy.props.source).toBe('https://cdn/a.jpg.w400.webp');
  expect(shown).not.toHaveBeenCalled();
  act(() => copy.props.onDisplay());
  expect(shown).toHaveBeenCalledTimes(1);
  expect(full.props.onDisplay).toBe(shown);
});
