import React from 'react';
import { render } from '@testing-library/react-native';
import { ShortsHeartPair } from '../../components/Shorts/ShortsHeartPair';
import { HeartIcon } from '../../components/ui/HeartIcon';

jest.mock('react-native', () => ({ View: 'View', StyleSheet: { flatten: (style: unknown) => style } }));
jest.mock('dehub-jsx/jsx-runtime', () => require('react/jsx-runtime'));
jest.mock('../../components/ui/HeartIcon', () => ({ HeartIcon: () => null }));

it('draws exactly two decorative Shorts hearts with opposite tilts', () => {
  const view = render(<ShortsHeartPair tilt={30} />);
  const hearts = view.UNSAFE_getAllByType(HeartIcon);
  expect(hearts).toHaveLength(2);
  expect(hearts.map(heart => heart.props.liked)).toEqual([true, true]);
  expect(hearts.map(heart => heart.parent?.props.style.transform[0].rotate))
    .toEqual(['30deg', '-30deg']);
  expect(view.root.props.pointerEvents).toBe('none');
});
