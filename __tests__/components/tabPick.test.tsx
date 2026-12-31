import React, { useState } from 'react';
import { act, render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { useTabPick } from '../../components/page/useTabPick';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Text: 'Text',
  StyleSheet: { create: (styles: unknown) => styles, flatten: (styles: unknown) => styles },
}));

type Tab = 'a' | 'b';
let pick: (id: Tab) => void;
const order: string[] = [];

function Bar({ value, onChange }: { value: Tab; onChange: (id: Tab) => void }) {
  const [lit, choose] = useTabPick<Tab>(value, onChange);
  pick = choose;
  order.push(`${lit}/${value}`);
  return <Text>{lit}</Text>;
}

function Page({ refuse = false }: { refuse?: boolean }) {
  const [tab, setTab] = useState<Tab>('a');
  return <Bar value={tab} onChange={(id) => { if (!refuse) setTab(id); }} />;
}

beforeEach(() => { order.length = 0; });

it('lights the tapped tab before the page behind it has changed', async () => {
  const screen = render(<Page />);
  await act(async () => pick('b'));
  expect(order).toContain('b/a');
  expect(order[order.length - 1]).toBe('b/b');
  expect(screen.getByText('b')).toBeTruthy();
});

it('goes back to the open tab when the page does not change', async () => {
  const screen = render(<Page refuse />);
  await act(async () => pick('b'));
  expect(screen.getByText('a')).toBeTruthy();
});
