import { Animated, FlatList, ScrollView, SectionList, View } from 'react-native';

const { scrollProps } = require('../../libs/jsx/scroll');

it('hides both indicators without changing gestures or scroll callbacks', () => {
  const props = Object.freeze({ horizontal: true, scrollEnabled: true, onScroll: jest.fn() });
  for (const type of [ScrollView, FlatList, SectionList, Animated.ScrollView]) {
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
