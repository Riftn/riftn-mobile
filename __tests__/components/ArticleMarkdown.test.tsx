import React from 'react';
import { render } from '@testing-library/react-native';
import { Platform } from 'react-native';
import ArticleMarkdown from '../../components/article/ArticleMarkdown';
import type { ArticleLook } from '../../libs/article';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Platform: { OS: 'ios', select: (options: Record<string, unknown>) => options.ios ?? options.default },
  StyleSheet: { create: (styles: unknown) => styles, flatten: (style: unknown) => style, hairlineWidth: 1 },
  View: 'View', Text: 'Text', ScrollView: 'ScrollView',
}));
jest.mock('../../components/article/ArticleFigure', () => () => null);
jest.mock('../../components/ui/MarkdownText', () => ({ content }: { content: string }) =>
  jest.requireActual('react').createElement('Text', null, content));

const look = { ink: '#fff', ink2: '#aaa', line: '#444', wash: '#222', radius: 5 } as ArticleLook;
const original = Platform.OS;
// The theme wraps native text styles. Later entries win, just as on the device.
const resolvedStyle = (style: unknown) => Object.assign({}, ...[style].flat(Infinity));
afterEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: original });
});

it.each(['android', 'ios'])('renders article data and literal code on %s', os => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
  const chart = '| Act | Time |\n|---|---:|\n| Opener | 8 pm |';
  const content = ['Friday', '', chart, '', '```md', chart, '```', '', 'Aftershow'].join('\n');
  const view = render(<ArticleMarkdown content={content} size={17} look={look} />);
  expect(view.getByText('Friday')).toBeTruthy();
  expect(view.getByText('Time').props.accessibilityRole).toBe('header');
  expect(resolvedStyle(view.getByText('8 pm').props.style).textAlign).toBe('right');
  expect(view.getByText(/\| Opener \|/).props.selectable).toBe(true);
  expect(view.getByText('Aftershow')).toBeTruthy();
  view.rerender(<ArticleMarkdown content={content} size={20} look={look} />);
  expect(resolvedStyle(view.getByText('Opener').props.style).fontSize).toBe(20);
});
