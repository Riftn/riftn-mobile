import { Animated, FlatList, ScrollView, SectionList, View } from 'react-native';

// The shared test setup omits native views. Keep each component identity distinct.
jest.mock('react-native', () => ({
  ScrollView: () => null,
  FlatList: () => null,
  SectionList: () => null,
  View: () => null,
  Animated: { ScrollView: () => null, FlatList: () => null, SectionList: () => null },
}));

const { scrollProps } = require('../../libs/jsx/scroll');

it('hides both indicators without changing gestures or scroll callbacks', () => {
  const props = Object.freeze({ horizontal: true, scrollEnabled: true, onScroll: jest.fn() });
  for (const type of [ScrollView, FlatList, SectionList, Animated.ScrollView, Animated.FlatList, Animated.SectionList]) {
    const result = scrollProps(type, props);
    expect(result).toEqual({
      ...props,
      showsVerticalScrollIndicator: false,
      showsHorizontalScrollIndicator: false,
    });
    expect(scrollProps(type, result)).toBe(result);
  }
});

it('keeps disabled scrolling and leaves unrelated views alone', () => {
  const props = { scrollEnabled: false, showsVerticalScrollIndicator: true };
  expect(scrollProps(ScrollView, props)).toMatchObject({
    scrollEnabled: false,
    showsVerticalScrollIndicator: false,
  });
  expect(scrollProps(View, props)).toBe(props);
});
